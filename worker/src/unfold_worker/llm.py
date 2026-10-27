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
from pydantic import BaseModel, ValidationError

from . import prompts, usage
from .spec import Options, Story, Theme

FENCE = re.compile(r"```(?:json)?\s*(\{.*\})\s*```", re.S)
ENV_FILE = Path(__file__).resolve().parents[2] / ".env"

_client: anthropic.Anthropic | None = None
_client_key: str | None = None


def model() -> str:
    return os.environ.get("UNFOLD_MODEL") or "claude-opus-5-5"


def client() -> anthropic.Anthropic:
    """Rilegge il file .env a ogni uso: chiave e modello si possono cambiare senza riavviare."""
    global _client, _client_key
    load_dotenv(ENV_FILE, override=True)
    key = os.environ.get("ANTHROPIC_API_KEY") or None
    if _client is None or key != _client_key:
        _client = anthropic.Anthropic(api_key=key, max_retries=4, timeout=900) if key else anthropic.Anthropic(max_retries=4, timeout=900)
        _client_key = key
    return _client


class ModelError(RuntimeError):
    pass


def _call(system, messages: list[dict], effort: str, max_tokens: int = 64000):
    try:
        return _stream(system, messages, effort, max_tokens)
    except TypeError as e:  # nessuna credenziale configurata
        if "authentication" not in str(e):
            raise
        raise ModelError("Chiave API di Anthropic mancante: imposta ANTHROPIC_API_KEY nel file .env del worker.") from e
    except anthropic.AuthenticationError as e:
        raise ModelError("Chiave API di Anthropic mancante o non valida (ANTHROPIC_API_KEY).") from e
    except anthropic.RateLimitError as e:
        raise ModelError("Limite di richieste raggiunto: riprova tra qualche minuto.") from e
    except anthropic.APIConnectionError as e:
        raise ModelError("Impossibile contattare l'API di Anthropic.") from e


def _stream(system, messages: list[dict], effort: str, max_tokens: int):
    c = client()
    with c.beta.messages.stream(
        model=model(),
        max_tokens=max_tokens,
        system=system,
        messages=messages,
        thinking={"type": "adaptive"},
        output_config={"effort": effort},
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
    ) as stream:
        msg = stream.get_final_message()
    meter = usage.current.get()
    if meter:
        meter.record(msg)   # conteggiato anche se la risposta viene poi scartata
    if msg.stop_reason == "refusal":
        raise ModelError("Il modello ha rifiutato la richiesta per questo contenuto.")
    if msg.stop_reason == "max_tokens":
        raise ModelError("Risposta troncata: il documento è troppo lungo per una sola dashboard.")
    return msg


def _text(msg) -> str:
    return "".join(b.text for b in msg.content if b.type == "text").strip()


def _parse(text: str) -> dict:
    m = FENCE.search(text)
    raw = m.group(1) if m else text[text.find("{"): text.rfind("}") + 1]
    return json.loads(raw)


def _ask_json(system, messages: list[dict], model: type[BaseModel], effort: str,
              on_retry: Callable[[str], None] | None = None, attempts: int = 3) -> tuple[BaseModel, list[dict]]:
    """Chiede un JSON conforme a `model`; se non valida, rimanda gli errori (conversazione solo in append)."""
    msgs = list(messages)
    last = ""
    for i in range(attempts):
        msg = _call(system, msgs, effort)
        text = _text(msg)
        try:
            return model.model_validate(_parse(text)), msgs + [{"role": "assistant", "content": msg.content}]
        except (json.JSONDecodeError, ValidationError, ValueError) as e:
            last = str(e)[:4000]
            if on_retry:
                on_retry(f"Correzione automatica dello storyboard ({i + 1}/{attempts - 1})")
            msgs = msgs + [
                {"role": "assistant", "content": msg.content},
                {"role": "user", "content": "The JSON is not valid against the schema. Fix these errors and reply with the complete corrected JSON only:\n" + last},
            ]
    raise ModelError("Impossibile ottenere uno storyboard valido: " + last[:300])


def design_theme(brand_summary: str, brand_images: list[dict], ref_images: list[tuple[str, dict]], options: Options) -> Theme:
    content: list[dict] = [{"type": "text", "text": "Brand hints:\n" + brand_summary}]
    for img in brand_images:
        content += [{"type": "text", "text": "Brand asset (logo or template page):"}, img]
    for label, img in ref_images:
        content += [{"type": "text", "text": f"Style reference: {label}"}, img]
    req = f"Audience: {options.audience}. Requested mode: {options.mode}."
    if options.instructions:
        req += f"\nUser notes: {options.instructions}"
    content.append({"type": "text", "text": req + "\nReturn the Theme JSON."})
    theme, _ = _ask_json(prompts.DESIGN_SYSTEM, [{"role": "user", "content": content}], Theme, effort="medium")
    if options.mode in ("light", "dark"):
        theme.mode = options.mode
    return theme


def storyboard(content_blocks: list[dict], theme: Theme, options: Options,
               on_retry: Callable[[str], None] | None = None) -> tuple[Story, list[dict]]:
    brief = [
        f"Audience: {options.audience}",
        f"Length: {options.length}",
        f"Language: {'same as the source' if options.language == 'auto' else options.language}",
        f"Illustrations: {'use scenes' if options.illustrations == 'isometric' else 'do NOT use scene or scene_pair blocks, and no hero scene'}",
        f"Include sources: {'yes' if options.sources else 'no'}",
        f"Brand name: {theme.brand_name or 'unknown'}",
        f"Visual mood: {theme.style_notes or 'clean, premium'}",
    ]
    if options.instructions:
        brief.append(f"User instructions (follow them): {options.instructions}")
    user = [{"type": "text", "text": "Source material to turn into a dashboard:"}, *content_blocks,
            {"type": "text", "text": "Brief:\n- " + "\n- ".join(brief) + "\n\nWrite the Story JSON."}]
    return _ask_json(prompts.story_system(), [{"role": "user", "content": user}], Story, effort="high", on_retry=on_retry)


def review(story: Story, shots: list[tuple[str, bytes]]) -> Story | None:
    """Revisione visiva sugli screenshot. Restituisce None se va già bene."""
    content: list[dict] = [{"type": "text", "text": "Current storyboard:\n```json\n" + story.model_dump_json(by_alias=True, exclude_none=True) + "\n```"}]
    for sid, jpg in shots:
        content += [{"type": "text", "text": f"Screenshot of section '{sid}':"},
                    {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.standard_b64encode(jpg).decode()}}]
    content.append({"type": "text", "text": "Review the rendered page and reply with OK or the corrected JSON."})
    msgs = [{"role": "user", "content": content}]
    msg = _call(prompts.REVIEW_SYSTEM, msgs, effort="high")
    text = _text(msg)
    if text.strip().upper().startswith("OK") and "{" not in text:
        return None
    try:
        return Story.model_validate(_parse(text))
    except (json.JSONDecodeError, ValidationError, ValueError):
        fixed, _ = _ask_json(prompts.REVIEW_SYSTEM, msgs + [{"role": "assistant", "content": msg.content},
                             {"role": "user", "content": "That JSON was not valid. Reply with the complete corrected Story JSON only."}], Story, effort="medium")
        return fixed
