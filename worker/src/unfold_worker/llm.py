"""Chiamate a Claude: tema, storyboard e revisione visiva, con validazione e correzione automatica."""

from __future__ import annotations

import base64
import json
import os
import re
from collections.abc import Callable
from pathlib import Path

import anthropic
from dotenv import load_dotenv
from pydantic import BaseModel, ConfigDict, ValidationError

from . import data, prompts, scene_prompt, usage
from .spec import Choreography, DocEdit, Dressing, FastEdit, FastPlan, LayoutPlan, LayoutZone, MotionDoc, MotionPlan, Options, ReviewPatch, Story, Theme, apply_patch, story_json

FENCE = re.compile(r"```(?:json)?\s*(\{.*\})\s*```", re.S)
ENV_FILE = Path(__file__).resolve().parents[2] / ".env"

_client: anthropic.Anthropic | None = None
_client_key: str | None = None


def model() -> str:
    return os.environ.get("UNFOLD_MODEL") or "claude-opus-5-5"


def fast_model() -> str:
    """Modello per i passi che non decidono la qualità visiva (tema dai file del brand)."""
    return os.environ.get("UNFOLD_MODEL_FAST") or "claude-sonnet-5-5"


def client() -> anthropic.Anthropic:
    """Rilegge il file .env a ogni uso: chiave e modello si possono cambiare senza riavviare."""
    global _client, _client_key
    load_dotenv(ENV_FILE, override=True)
    key = os.environ.get("ANTHROPIC_API_KEY") or None
    if _client is None or key != _client_key:
        # Lettura: se lo stream tace per 3 minuti la connessione è morta (rete caduta, computer in stop) e si riprova,
        # invece di restare appesi per un quarto d'ora a tentativo.
        limits = anthropic.Timeout(900.0, read=180.0, connect=20.0)
        _client = anthropic.Anthropic(api_key=key, max_retries=2, timeout=limits) if key else anthropic.Anthropic(max_retries=2, timeout=limits)
        _client_key = key
    return _client


class ModelError(RuntimeError):
    pass


class Edit(BaseModel):
    """Risposta a una modifica chiesta in chat: nota per l'utente, tema e storia completi."""

    model_config = ConfigDict(extra="ignore")
    note: str
    theme: Theme
    story: Story


def _call(system, messages: list[dict], effort: str, max_tokens: int = 64000, model_id: str | None = None):
    client()  # ricarica il .env prima del controllo
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise ModelError("The Anthropic API key is missing. Set ANTHROPIC_API_KEY in the worker .env file.")
    try:
        return _stream(system, messages, effort, max_tokens, model_id)
    except ModelError:
        raise
    except TypeError as e:
        if "authentication" in str(e).lower() or "api_key" in str(e).lower():
            raise ModelError("The Anthropic API key is missing. Set ANTHROPIC_API_KEY in the worker .env file.") from e
        raise ModelError("The model call did not start. Check UNFOLD_MODEL and the anthropic package version.") from e
    except anthropic.AuthenticationError as e:
        raise ModelError("The Anthropic API key is missing or not valid (ANTHROPIC_API_KEY).") from e
    except anthropic.RateLimitError as e:
        raise ModelError("Rate limit reached. Try again in a few minutes.") from e
    except anthropic.APIConnectionError as e:
        raise ModelError("Could not reach the Anthropic API.") from e
    except anthropic.APIStatusError as e:
        raise ModelError(_api_message(e)) from e


def _api_message(err: anthropic.APIStatusError) -> str:
    status = getattr(err, "status_code", None)
    raw = getattr(err, "message", None) or str(err)
    raw = re.sub(r"sk-ant-[A-Za-z0-9_-]+", "…", raw)
    raw = " ".join(raw.split())[:280]
    if status == 404:
        return f"Model not found ({model()}). Check UNFOLD_MODEL in the worker .env file."
    if status == 400 and raw:
        return raw
    if raw and status:
        return f"The Anthropic API returned {status}. {raw}"
    return "The Anthropic API returned an error."


def _stream(system, messages: list[dict], effort: str, max_tokens: int, model_id: str | None = None):
    c = client()
    kwargs = {
        "model": model_id or model(),
        "max_tokens": max_tokens,
        "system": system,
        "messages": messages,
        "thinking": {"type": "adaptive"},
        "output_config": {"effort": effort},
        "betas": ["server-side-fallback-2026-07-01"],
        "fallbacks": "default",
    }
    # parametri recenti: se questa versione del client non li accetta, li togliamo e riproviamo
    while True:
        try:
            stream_cm = c.beta.messages.stream(**kwargs)
            break
        except TypeError as e:
            dropped = next((k for k in ("fallbacks", "betas", "output_config", "thinking") if k in kwargs and k in str(e)), None)
            if dropped is None:
                raise
            kwargs.pop(dropped)
    with stream_cm as stream:
        msg = stream.get_final_message()
    meter = usage.current.get()
    if meter:
        meter.record(msg)   # conteggiato anche se la risposta viene poi scartata
    if msg.stop_reason == "refusal":
        raise ModelError("The model declined the request for this content.")
    if msg.stop_reason == "max_tokens":
        raise ModelError("The response was cut off. The document is too long to fit in one go.")
    return msg


def _text(msg) -> str:
    return "".join(b.text for b in msg.content if b.type == "text").strip()


def _parse(text: str) -> dict:
    m = FENCE.search(text)
    raw = m.group(1) if m else text[text.find("{"): text.rfind("}") + 1]
    return json.loads(raw)


def _ask_json(system, messages: list[dict], model: type[BaseModel], effort: str,
              on_retry: Callable[[str], None] | None = None, attempts: int = 3,
              prepare: Callable[[dict], dict] | None = None, model_id: str | None = None) -> tuple[BaseModel, list[dict]]:
    """Chiede un JSON conforme a `model`; se non valida, rimanda gli errori (conversazione solo in append).

    `prepare` trasforma il JSON prima della validazione (es. sostituisce i riferimenti alle celle):
    un suo ValueError torna al modello come errore da correggere."""
    msgs = list(messages)
    last = ""
    for i in range(attempts):
        msg = _call(system, msgs, effort, model_id=model_id)
        text = _text(msg)
        try:
            raw = _parse(text)
            return model.model_validate(prepare(raw) if prepare else raw), msgs + [{"role": "assistant", "content": msg.content}]
        except (json.JSONDecodeError, ValidationError, ValueError) as e:
            last = str(e)[:4000]
            if on_retry:
                on_retry(f"Fixing the storyboard automatically ({i + 1}/{attempts - 1})")
            msgs = msgs + [
                {"role": "assistant", "content": msg.content},
                {"role": "user", "content": "The JSON is not valid against the schema. Fix these errors and reply with the complete corrected JSON only:\n" + last},
            ]
    raise ModelError("Could not get a valid storyboard: " + last[:300])


def design_theme(brand_summary: str, brand_images: list[dict], ref_images: list[tuple[str, dict]], options: Options,
                 fast: bool = False) -> Theme:
    content: list[dict] = [{"type": "text", "text": "Brand hints:\n" + brand_summary}]
    for img in brand_images:
        content += [{"type": "text", "text": "Brand asset (logo or template page):"}, img]
    for label, img in ref_images:
        content += [{"type": "text", "text": f"Style reference: {label}"}, img]
    req = f"Audience: {options.audience}. Requested mode: {options.mode}."
    if options.instructions:
        req += f"\nUser notes: {options.instructions}"
    content.append({"type": "text", "text": req + "\nReturn the Theme JSON."})
    theme, _ = _ask_json(prompts.DESIGN_SYSTEM, [{"role": "user", "content": content}], Theme,
                         effort="low" if fast else "medium", model_id=fast_model() if fast else None)
    if options.mode in ("light", "dark"):
        theme.mode = options.mode
    return theme


def _binder(workbook: data.Workbook | None, lang_of: Callable[[dict], str], keep: dict, key: str | None = None):
    """Per i report: tiene da parte lo storyboard con i riferimenti e restituisce quello con i valori."""
    def prepare(raw: dict) -> dict:
        story = raw[key] if key else raw
        if not workbook or not data.has_refs(story):
            keep["template"] = None
            return raw
        keep["template"] = story
        solved = data.resolve(story, workbook, lang_of(story))
        return {**raw, key: solved} if key else solved
    return prepare


DENSITY = {
    "minimal": "minimal — one idea per section, very few words, only the numbers that matter",
    "balanced": "balanced",
    "detailed": "detailed — more breakdowns, tables and secondary numbers where the source has them",
}


def storyboard(content_blocks: list[dict], theme: Theme, options: Options,
               on_retry: Callable[[str], None] | None = None,
               workbook: data.Workbook | None = None) -> tuple[Story, dict | None]:
    """Scrive lo storyboard. Per un report con fogli dati restituisce anche lo storyboard con i riferimenti."""
    report = options.product == "report"
    brief = [
        f"Audience: {options.audience}",
        f"Length: {options.length}",
        f"Density: {DENSITY[options.density]}",
        f"Language: {'same as the source' if options.language == 'auto' else options.language}",
        "Scenes and charts: " + {
            "none": "do NOT use scene, visual or visual_pair blocks, and no hero scene or visual",
            "charts": "no scene blocks and no hero scene; charts and diagrams chosen from the content",
        }.get(options.illustrations, "animated scenes and charts chosen from the content, as the guide says (at least 2 scenes, the hero usually a scene)"),
        f"Include sources: {'yes' if options.sources else 'no'}",
        f"Brand name: {theme.brand_name or 'unknown'}",
        f"Visual mood: {theme.style_notes or 'clean, premium'}",
    ]
    if options.instructions:
        brief.append(f"User instructions (follow them): {options.instructions}")
    user = [{"type": "text", "text": "Source material to turn into a dashboard:"}, *content_blocks]
    if workbook:
        user.append({"type": "text", "text": "Data tables (write references to these cells instead of numbers):\n\n" + data.describe(workbook)})
    user.append({"type": "text", "text": "Brief:\n- " + "\n- ".join(brief) + "\n\nWrite the Story JSON."})
    keep: dict = {}
    system = prompts.story_system() + ([{"type": "text", "text": prompts.report_guide(bool(workbook))}] if report else [])
    story, _ = _ask_json(system, [{"role": "user", "content": user}], Story, effort="high", on_retry=on_retry,
                         prepare=_binder(workbook, lambda s: str(s.get("lang") or "it"), keep))
    return story, keep.get("template")


def motion_plan(content_blocks: list[dict], theme: Theme, options: Options) -> MotionPlan:
    """Unfold Motion: dal testo del processo al brief di una sola scena, con i suoi passi."""
    brief = [
        f"Language: {'same as the source' if options.language == 'auto' else options.language}",
        f"Audience: {options.audience}",
        f"Visual mood: {theme.style_notes or 'clean, premium'}",
    ]
    if options.instructions:
        brief.append(f"User instructions (follow them): {options.instructions}")
    user = [{"type": "text", "text": "The process to explain:"}, *content_blocks,
            {"type": "text", "text": "Brief:\n- " + "\n- ".join(brief) + "\n\nWrite the MotionPlan JSON."}]
    plan, _ = _ask_json(prompts.motion_system(), [{"role": "user", "content": user}], MotionPlan, effort="medium")
    return plan


def motion_model() -> str:
    """Modello del percorso veloce di Motion: compila una specifica breve, non scrive codice."""
    return os.environ.get("UNFOLD_MODEL_MOTION") or fast_model()


def motion_fast(content_blocks: list[dict], theme: Theme, options: Options) -> FastPlan:
    """Unfold Motion veloce: dal testo del processo alla specifica di una scena parametrica. Una chiamata."""
    brief = [
        f"Language: {'same as the source' if options.language == 'auto' else options.language}",
        f"Audience: {options.audience}",
    ]
    if options.instructions:
        brief.append(f"User instructions (follow them): {options.instructions}")
    user = [{"type": "text", "text": "The process to explain:"}, *content_blocks,
            {"type": "text", "text": "Brief:\n- " + "\n- ".join(brief) + "\n\nWrite the FastPlan JSON."}]
    plan, _ = _ask_json(prompts.motion_fast_system(FastPlan), [{"role": "user", "content": user}], FastPlan,
                        effort=os.environ.get("UNFOLD_MOTION_FAST_EFFORT", "low"), model_id=motion_model())
    return plan


def motion_fast_edit(plan: FastPlan, instruction: str) -> FastEdit:
    """Modifica chiesta in chat a un'animazione veloce: cambia la specifica, non riscrive codice."""
    user = [{"type": "text", "text": "The current plan of the animation:\n```json\n" + plan.model_dump_json(exclude_none=True) + "\n```\n\n"
             "The user asks for this change:\n" + instruction + "\n\nApply it, keep everything else as it is, and write the FastEdit JSON."}]
    edit, _ = _ask_json(prompts.motion_fast_system(FastEdit), [{"role": "user", "content": user}], FastEdit,
                        effort=os.environ.get("UNFOLD_MOTION_FAST_EFFORT", "low"), model_id=motion_model())
    return edit


def _fast_effort() -> str:
    return os.environ.get("UNFOLD_MOTION_FAST_EFFORT", "low")


def motion_layout(content_blocks: list[dict], options: Options) -> LayoutPlan:
    """Motion composto, passo 1: struttura del racconto e pianta della scena."""
    brief = [f"Language: {'same as the source' if options.language == 'auto' else options.language}", f"Audience: {options.audience}"]
    if options.instructions:
        brief.append(f"User instructions (follow them): {options.instructions}")
    user = [{"type": "text", "text": "The process to explain:"}, *content_blocks,
            {"type": "text", "text": "Brief:\n- " + "\n- ".join(brief) + "\n\nWrite the LayoutPlan JSON."}]
    plan, _ = _ask_json(prompts.compose_system(prompts.LAYOUT_GUIDE, LayoutPlan), [{"role": "user", "content": user}], LayoutPlan,
                        effort=os.environ.get("UNFOLD_MOTION_LAYOUT_EFFORT", "low"), model_id=motion_model())
    return plan


def _layout_brief(layout: LayoutPlan) -> str:
    zones = "\n".join(f"- {z.id} ({z.kind}, {z.w}x{z.h} cells at {z.x},{z.y}{', hidden at first' if z.hidden else ''}) '{z.label}': {z.brief}" for z in layout.zones)
    links = "\n".join(f"- {l.from_} -> {l.to} ({l.kind})" for l in layout.links) or "- none"
    movers = "\n".join(f"- {m.id}: {m.kind} '{m.label}', starts in {m.at}{', hidden at first' if m.hidden else ''}" for m in layout.movers)
    beats = "\n".join(f"{i + 1}. {s.title} — {b}" for i, (s, b) in enumerate(zip(layout.steps, layout.beats)))
    return f"Animation: {layout.title} (labels in '{layout.lang}')\n\nZones:\n{zones}\n\nLinks:\n{links}\n\nMovers:\n{movers}\n\nBeats:\n{beats}"


def motion_dress(layout: LayoutPlan, zone: LayoutZone) -> Dressing:
    """Motion composto, passo 2: oggetti e persone di una zona."""
    user = [{"type": "text", "text": _layout_brief(layout) + f"\n\nFurnish the zone '{zone.id}' ({zone.kind}, {zone.w} cells wide, {zone.h} cells deep): {zone.brief}\n\nWrite the Dressing JSON."}]
    out, _ = _ask_json(prompts.compose_system(prompts.DRESS_GUIDE, Dressing, cache=False), [{"role": "user", "content": user}], Dressing,
                       effort=_fast_effort(), model_id=motion_model(), attempts=2)
    return out


def motion_choreo(content_blocks: list[dict], layout: LayoutPlan) -> Choreography:
    """Motion composto, passo 3: azioni di ogni passo e inquadratura."""
    n = len(layout.steps)

    def check(raw: dict) -> dict:
        if len(raw.get("steps") or []) != n:
            raise ValueError(f"there must be exactly {n} steps, one per beat")
        return raw
    user = [{"type": "text", "text": "The process (source):"}, *content_blocks,
            {"type": "text", "text": _layout_brief(layout) + f"\n\nWrite the Choreography JSON with exactly {n} steps."}]
    out, _ = _ask_json(prompts.compose_system(prompts.CHOREO_GUIDE, Choreography), [{"role": "user", "content": user}], Choreography,
                       effort=_fast_effort(), model_id=motion_model(), prepare=check)
    return out


def motion_doc_edit(doc: MotionDoc, instruction: str) -> DocEdit:
    """Modifica chiesta in chat a un'animazione composta: cambia la descrizione, non scrive codice."""
    user = [{"type": "text", "text": "The current animation:\n```json\n" + doc.model_dump_json(exclude_none=True, by_alias=True) + "\n```\n\n"
             "The user asks for this change:\n" + instruction + "\n\nWrite the DocEdit JSON."}]
    edit, _ = _ask_json(prompts.compose_system(prompts.EDIT_GUIDE, DocEdit), [{"role": "user", "content": user}], DocEdit,
                        effort=_fast_effort(), model_id=motion_model())
    return edit


def apply_edit(story: Story, theme: Theme, instruction: str, template: dict | None = None,
               workbook: data.Workbook | None = None) -> tuple[Edit, dict | None]:
    """Modifica tema e storia secondo una richiesta scritta in chat.

    Se la storia ha riferimenti ai fogli il modello lavora su quella versione, così restano legati."""
    bound = bool(template and workbook)
    current = json.dumps(template, ensure_ascii=False) if bound else story_json(story)
    text = (
        "Current theme:\n```json\n" + theme.model_dump_json() + "\n```\n\n"
        "Current storyboard:\n```json\n" + current + "\n```\n\n"
    )
    if bound:
        text += "Data tables (numbers are written as references to these cells: keep them as references):\n\n" + data.describe(workbook) + "\n\n"
    text += "User instruction:\n" + instruction.strip() + "\n\nReturn the Edit JSON."
    keep: dict = {}
    system = prompts.edit_system() + ([{"type": "text", "text": prompts.report_guide(True)}] if bound else [])
    edit, _ = _ask_json(system, [{"role": "user", "content": [{"type": "text", "text": text}]}], Edit, effort="medium",
                        prepare=_binder(workbook if bound else None, lambda s: str(s.get("lang") or story.lang), keep, key="story"))
    edit.note = edit.note.strip()[:500] or "I've made the change."
    return edit, keep.get("template")


CODE_FENCE = re.compile(r"```(?:js|javascript)?\s*\n(.*?)```", re.S)


def _code(text: str) -> str | None:
    blocks = CODE_FENCE.findall(text)
    if blocks:
        return max(blocks, key=len).strip()
    return None


def scene_code(brief: str, effort: str | None = None) -> tuple[str, list[dict]]:
    """Il designer delle scene scrive il codice di una scena. Restituisce codice e conversazione."""
    msgs = [{"role": "user", "content": [{"type": "text", "text": brief}]}]
    msg = _call(scene_prompt.scene_system(), msgs, effort=effort or os.environ.get("UNFOLD_SCENE_EFFORT", "high"), max_tokens=48000)
    code = _code(_text(msg))
    if not code:
        msgs = msgs + [{"role": "assistant", "content": msg.content},
                       {"role": "user", "content": "Reply with the scene code inside one ```js fenced block."}]
        msg = _call(scene_prompt.scene_system(), msgs, effort="medium", max_tokens=48000)
        code = _code(_text(msg))
        if not code:
            raise ModelError("The scene designer did not return any code.")
    return code, msgs + [{"role": "assistant", "content": [{"type": "text", "text": "```js\n" + code + "\n```"}]}]


def scene_refine(convo: list[dict], report: str, image: bytes | None) -> str | None:
    """Mostra al designer la scena renderizzata; restituisce il codice migliorato o None se va bene."""
    content: list[dict] = []
    if image:
        content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.standard_b64encode(image).decode()}})
    content.append({"type": "text", "text": scene_prompt.REFINE.format(report=report)})
    msg = _call(scene_prompt.scene_system(), convo + [{"role": "user", "content": content}], effort="medium", max_tokens=48000)
    text = _text(msg)
    code = _code(text)
    if code is None and text.strip().upper().startswith("OK"):
        return None
    return code


def _patch_raw(tpl: dict, patch: dict) -> dict:
    """Come spec.apply_patch, ma sul JSON con i riferimenti alle celle."""
    out = dict(tpl)
    if patch.get("hero"):
        out["hero"] = patch["hero"]
    fixed = {s["id"]: s for s in patch.get("sections") or [] if isinstance(s, dict) and s.get("id")}
    gone = set(patch.get("remove") or []) - set(fixed)
    secs = [fixed.get(s["id"], s) for s in tpl["sections"] if s["id"] not in gone]
    out["sections"] = secs or tpl["sections"]
    if patch.get("closing"):
        out["closing"] = patch["closing"]
    return out


def review(story: Story, shots: list[tuple[str, bytes]], template: dict | None = None,
           workbook: data.Workbook | None = None) -> tuple[Story, dict | None] | None:
    """Revisione visiva sugli screenshot. Restituisce None se va già bene, altrimenti storia e (se c'è) versione con i riferimenti."""
    bound = bool(template and workbook)
    current = json.dumps(template, ensure_ascii=False) if bound else story_json(story)
    content: list[dict] = [{"type": "text", "text": "Current storyboard:\n```json\n" + current + "\n```"}]
    if bound:
        content.append({"type": "text", "text": "Numbers written as \"=Sheet!A1\" or {=Sheet!A1} are references to the user's data tables: the screenshots show their real values. Keep them as references in anything you return, exactly as written."})
    for sid, jpg in shots:
        content += [{"type": "text", "text": f"Screenshot of section '{sid}':"},
                    {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.standard_b64encode(jpg).decode()}}]
    content.append({"type": "text", "text": "Review the rendered page and reply with OK or the patch JSON."})
    msgs = [{"role": "user", "content": content}]
    msg = _call(prompts.REVIEW_SYSTEM, msgs, effort="medium")
    text = _text(msg)
    if text.strip().upper().startswith("OK") and "{" not in text:
        return None
    if bound:
        try:
            new_tpl = _patch_raw(template, _parse(text))
            return Story.model_validate(data.resolve(new_tpl, workbook, story.lang)), new_tpl
        except (json.JSONDecodeError, ValidationError, ValueError, KeyError, TypeError):
            return None        # una correzione non valida non deve rompere una dashboard già buona
    try:
        patch = ReviewPatch.model_validate(_parse(text))
        return apply_patch(story, patch), None
    except (json.JSONDecodeError, ValidationError, ValueError) as e:
        patch, _ = _ask_json(prompts.REVIEW_SYSTEM, msgs + [{"role": "assistant", "content": msg.content},
                             {"role": "user", "content": "That patch was not valid. Fix these errors and reply with the corrected patch JSON only:\n" + str(e)[:4000]}],
                             ReviewPatch, effort="medium")
        try:
            return apply_patch(story, patch), None
        except ValidationError:
            return None
