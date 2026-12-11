"""Lingua del contenuto caricato, per suggerirla prima della generazione (nessuna chiamata al modello)."""

from __future__ import annotations

import re

from . import data
from .extract import Upload, extract

NAMES = {"en": "English", "it": "Italiano", "es": "Español", "fr": "Français", "de": "Deutsch"}
# parole frequenti e poco ambigue tra le cinque lingue
WORDS = {
    "en": "the and of to is in that for with are this was from have not it be on as by which will their has but they you our can".split(),
    "it": "il di che la per non con una del sono della gli le nel alla più dei anche come questo delle è ha viene dal loro".split(),
    "es": "el de que la los para con una del las por más como pero sus este esta también entre cuando muy sin sobre ser hay".split(),
    "fr": "le de la les des et un une du pour dans que qui sur pas avec est sont plus par aux cette ses nous vous leur".split(),
    "de": "der die und das den von mit für ist nicht ein eine auf dem des sich auch als wird sind bei oder wir werden nach".split(),
}
_SETS = {k: set(v) for k, v in WORDS.items()}


def detect(text: str) -> dict | None:
    """Lingua più probabile tra le cinque offerte, o None se il testo è troppo poco per dirlo."""
    words = re.findall(r"[a-zà-ÿ']+", text.lower())[:6000]
    if len(words) < 8:
        return None
    score = {k: sum(1 for w in words if w in s) for k, s in _SETS.items()}
    best, second = sorted(score, key=score.get, reverse=True)[:2]
    if score[best] < 3 or score[best] < score[second] * 1.25:
        return None
    return {"lang": best, "name": NAMES[best]}


def of_files(files: list[Upload], text: str = "") -> dict | None:
    parts = [text]
    docs = [f for f in files if f.ext not in data.SHEET_EXT]
    for b in extract(docs).blocks:
        if b.get("type") == "text":
            parts.append(b["text"][:60000])
    sheets = [f for f in files if f.ext in data.SHEET_EXT]
    if sheets:
        wb, _ = data.load(sheets)
        parts.append(data.describe(wb)[:20000])
    return detect("\n".join(parts))
