"""Scene animate su misura: Claude scrive il codice di ogni scena, il browser la prova, Claude la corregge guardandola.

Le scene girano in iframe isolati; qui il controllo statico è solo una seconda difesa e una guida per il modello.
"""

from __future__ import annotations

import contextvars
import os
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from collections.abc import Callable

from . import browser, llm
from .render import render_scenes
from .spec import Scene, Story, Theme

PARALLEL = int(os.environ.get("UNFOLD_SCENE_PARALLEL", "5"))
REFINE_ROUNDS = int(os.environ.get("UNFOLD_SCENE_REFINE", "1"))
MAX_SCENES = int(os.environ.get("UNFOLD_MAX_SCENES", "4"))

FORBIDDEN = re.compile(
    r"\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|eval|setTimeout|setInterval|requestAnimationFrame"
    r"|localStorage|sessionStorage|indexedDB|navigator|postMessage|Worker|opener)\b"
    r"|\bFunction\s*\(|\bimport\s*\(|\b(?:window|document|parent|top|self|globalThis|location)\s*[.\[]"
)


@dataclass
class Target:
    key: str
    scene: Scene
    context: str
    hero: bool = False
    convo: list[dict] = field(default_factory=list)
    good: str | None = None     # ultima versione senza errori
    report: dict | None = None


def lint(code: str) -> str | None:
    m = FORBIDDEN.search(code)
    if m:
        return f"Forbidden API: `{m.group(0)}`. Use only the U kit and plain JavaScript."
    if len(code) > 80000:
        return "The code is too long: keep it under ~450 lines."
    return None


MOTION_CONTEXT = ("This scene is the whole deliverable: it is exported as a 16:9 video and shown in a presentation, "
                  "on a projector. Compose it to fill a wide 16:9 frame, keep one protagonist the eye can follow through "
                  "every step, and make labels large enough to read from the back of a room (5-8 labels in total).\n")


def targets(story: Story, extra: str = "") -> list[Target]:
    out: list[Target] = []
    head = f"Dashboard: {story.title}\nLanguage of all labels: {story.lang}\n" + extra
    if story.hero.scene and not story.hero.scene.code:
        ctx = head + f"Placement: HERO (top of the page, next to the title). Keep it compact, about 4:3.\nHero title: {story.hero.title}\nLead: {story.hero.lead or ''}"
        out.append(Target("sc-hero", story.hero.scene, ctx, hero=True))
    for sec in story.sections:
        for i, b in enumerate(sec.blocks, 1):
            if b.type != "scene" or b.scene.code:
                continue
            cap = b.caption
            ctx = head + (f"Placement: section '{sec.title}' — {sec.lead or ''}\n"
                          f"Caption above the scene: {(cap.kicker or '') + ' · ' if cap and cap.kicker else ''}{cap.title if cap and cap.title else ''} {cap.text if cap and cap.text else ''}\n"
                          "Wide format, about 16:9.")
            out.append(Target(f"sc-{sec.id}-{i}", b.scene, ctx))
    drawn = sum(1 for s in all_scenes(story) if s.code)
    return out[:max(0, MAX_SCENES - drawn)]


def _brief(t: Target) -> str:
    s = t.scene
    steps = "\n".join(f"  {i + 1}. {st.title}" + (f" — {st.text}" if st.text else "") for i, st in enumerate(s.steps))
    return (
        f"{t.context}\n\n# Brief\n{s.brief}\n\nAlt text: {s.alt}\n"
        + (f"\nSteps ({len(s.steps)}, shown as cards under the scene, call U.steps with exactly {len(s.steps)} durations in this order):\n{steps}\n" if s.steps else "\nNo step cards: a single looping scene (you may still use U.steps for the choreography).\n")
        + "\nWrite the scene."
    )


def _report(t: Target, res: dict | None, lint_msg: str | None) -> tuple[str, bool]:
    """Testo per il modello e flag 'senza errori'."""
    lines, ok = [], True
    if lint_msg:
        lines.append(lint_msg); ok = False
    if res is None:
        lines.append("The scene could not be tested."); return "\n".join(lines), False
    errs = res.get("errors") or []
    if errs:
        ok = False
        lines.append("Runtime errors:\n" + "\n".join(f"- {e[:500]}" for e in errs[:4]))
    if not res.get("ready"):
        ok = False
        lines.append("The scene never became ready (it crashed while building or drew nothing).")
    rep = res.get("report") or {}
    n = len(t.scene.steps)
    if n:
        seen = rep.get("steps") or []
        if rep.get("stepsTotal") != n:
            ok = False
            lines.append(f"U.steps must have exactly {n} durations (found {rep.get('stepsTotal', 0)}).")
        elif len(seen) < n:
            lines.append(f"Only steps {seen} were reached in 40 s of simulation.")
    if rep:
        lines.append(f"Entities: {rep.get('ents')}, SVG nodes: {rep.get('nodes')}.")
    if not errs and res.get("ready"):
        lines.append("No runtime errors.")
    return "\n".join(lines), ok


def _layout(res: dict | None) -> list[str]:
    """Problemi di impaginazione misurati nel browser: se non ce ne sono la rifinitura si salta."""
    rep = (res or {}).get("report") or {}
    out = [f"Labels overlapping (around {o['t']} s): '{o['labels'][0]}' and '{o['labels'][1]}'." for o in rep.get("overlaps") or []]
    out += [f"Label running off the stage (around {o['t']} s): '{o['label']}'." for o in rep.get("offstage") or []]
    return out


def _check(items: list[Target], codes: dict[str, str], theme: Theme) -> dict[str, dict]:
    pages = {t.key: render_scenes([(t.key, codes[t.key], t.scene.alt)], theme) for t in items if codes.get(t.key)}
    if not pages:
        return {}
    try:
        return browser.check_scenes(pages)
    except browser.BrowserUnavailable:
        return {k: {"errors": [], "ready": True, "report": None, "image": None, "untested": True} for k in pages}


def _pmap(fn, items):
    with ThreadPoolExecutor(max_workers=max(1, min(PARALLEL, len(items)))) as pool:
        futs = [pool.submit(contextvars.copy_context().run, fn, it) for it in items]
        return [f.result() if not f.exception() else f.exception() for f in futs]


def build(story: Story, theme: Theme, on_status: Callable[[str], None] | None = None, extra: str = "",
          always_refine: bool = False, effort: str | None = None) -> list[str]:
    """Scrive, prova e rifinisce il codice di tutte le scene che ne sono prive. Restituisce note per l'utente.

    Con always_refine il designer riguarda comunque i fotogrammi una volta (Motion: la scena è tutto il lavoro)."""
    items = targets(story, extra)
    notes: list[str] = []
    if not items:
        return notes
    say = on_status or (lambda m: None)
    say("Drawing the animation" if len(items) == 1 else f"Drawing {len(items)} animated scenes")

    def write(t: Target):
        code, convo = llm.scene_code(_brief(t), effort)
        t.convo = convo
        return code

    codes: dict[str, str] = {}
    for t, res in zip(items, _pmap(write, items)):
        if isinstance(res, Exception):
            notes.append(f"One scene could not be drawn ({t.key}).")
            continue
        codes[t.key] = res

    def refine(t: Target):
        return llm.scene_refine(t.convo, t.report["text"], t.report["image"])

    for rnd in range(REFINE_ROUNDS):
        live = [t for t in items if codes.get(t.key)]
        if not live:
            break
        say("Testing the scenes in the browser" if rnd == 0 else "Testing the fixed scenes again")
        results = _check(live, codes, theme)
        if any((r or {}).get("untested") for r in results.values()):
            break
        todo = []
        for t in live:
            res = results.get(t.key)
            text, ok = _report(t, res, lint(codes[t.key]))
            layout = _layout(res)
            if layout:
                text += "\nLayout problems measured in the browser:\n" + "\n".join(f"- {x}" for x in layout)
            t.report = {"text": text, "image": (res or {}).get("image")}
            if ok:
                t.good = codes[t.key]
            seen = ((res or {}).get("report") or {}).get("steps") or []
            if not ok or layout or len(seen) < len(t.scene.steps) or (always_refine and rnd == 0):
                todo.append(t)
        if not todo:
            break
        say("Polishing the animation on screen" if len(todo) == 1 else f"Polishing {len(todo)} scenes on screen")
        for t, res in zip(todo, _pmap(refine, todo)):
            if isinstance(res, Exception) or res is None:
                continue        # "OK" o errore: resta la versione appena provata
            t.convo = t.convo + [
                {"role": "user", "content": [{"type": "text", "text": "(rendered frames and check report)"}]},
                {"role": "assistant", "content": [{"type": "text", "text": "```js\n" + res + "\n```"}]},
            ]
            codes[t.key] = res
    # controllo finale: chi non passa torna all'ultima versione buona, o viene tolto
    pending = [t for t in items if codes.get(t.key) and codes[t.key] != t.good]
    if pending:
        say("Final check of the scenes")
        results = _check(pending, codes, theme)
        for t in pending:
            res = results.get(t.key) or {}
            _, ok = _report(t, res, lint(codes[t.key]))
            if ok or res.get("untested") and not lint(codes[t.key]):
                t.good = codes[t.key]
            codes[t.key] = t.good or ""
    dropped = 0
    for t in items:
        t.scene.code = codes.get(t.key) or None
        if not t.scene.code:
            dropped += 1
    if dropped:
        notes.append(f"{dropped} scene(s) did not pass the check and were removed.")
    return notes


def carry_code(old: Story, new: Story, keep_place: bool = False) -> None:
    """Riporta il codice sulle scene il cui brief non è cambiato.

    Con keep_place (revisione automatica) anche una scena con brief riscritto che resta nello
    stesso punto riprende la scena già disegnata, con brief e passi originali: ridisegnarla costa
    quanto la prima volta."""
    known = {}
    for s in all_scenes(old):
        if s.code:
            known[s.brief.strip()] = s.code
    placed = {k: s for k, s in _placed(old).items() if s.code}
    for key, s in _placed(new).items():
        if s.code:
            continue
        s.code = known.get(s.brief.strip())
        if not s.code and keep_place and key in placed:
            src = placed[key]
            s.brief, s.steps, s.code = src.brief, src.steps, src.code


def _placed(story: Story) -> dict[str, Scene]:
    out = {"sc-hero": story.hero.scene} if story.hero.scene else {}
    for sec in story.sections:
        for i, b in enumerate(sec.blocks, 1):
            if b.type == "scene":
                out[f"sc-{sec.id}-{i}"] = b.scene
    return out


def all_scenes(story: Story) -> list[Scene]:
    out = [story.hero.scene] if story.hero.scene else []
    out += [b.scene for sec in story.sections for b in sec.blocks if b.type == "scene"]
    return out
