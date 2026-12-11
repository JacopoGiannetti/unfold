"""Brand kit: lo stile di un'azienda letto una volta sola da logo, template e font, poi riusato.

Colori e font di un PPTX stanno già scritti nel file e si leggono senza modello. Il modello serve
una volta, alla creazione, per interpretare logo e immagini; a ogni generazione il kit costa zero.
"""

from __future__ import annotations

import colorsys
import json
import re
import secrets
import shutil
import time
from pathlib import Path

from . import store
from .brand import Brand, collect
from .extract import Upload
from .spec import FONT_FAMILIES, Colors, Theme

ROOT = store.ROOT / "kits"
ID = re.compile(r"^[0-9a-f]{12}$")
MAX_PER_USER = 20


def _dir(user_id: int, kit_id: str) -> Path:
    if not ID.match(kit_id):
        raise KeyError(kit_id)
    return ROOT / str(user_id) / kit_id


def _hls(hx: str) -> tuple[float, float, float]:
    h = hx.lstrip("#")
    return colorsys.rgb_to_hls(int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255)


def _hex(h: float, l: float, s: float) -> str:
    r, g, b = colorsys.hls_to_rgb(h, max(0, min(1, l)), max(0, min(1, s)))
    return "#{:02X}{:02X}{:02X}".format(round(r * 255), round(g * 255), round(b * 255))


def _font(name: str | None) -> str | None:
    """Il font del template, se è uno di quelli disponibili (confronto senza spazi né maiuscole)."""
    key = re.sub(r"[^a-z]", "", (name or "").lower())
    if not key:
        return None
    for fam in FONT_FAMILIES:
        if key in (fam.replace("-", ""), fam.replace("-sans", "").replace("-", "")):
            return fam
    return None


def plain_theme(brand: Brand, colors: dict[str, str] | None = None, name: str | None = None) -> Theme:
    """Tema ricavato solo dai dati scritti nei file: nessuna chiamata al modello."""
    tc = brand.template_colors
    pool = [tc[k] for k in ("accent1", "accent2", "accent3", "accent4") if k in tc] + brand.logo_colors
    vivid = [c for c in pool if _hls(c)[2] > 0.25 and 0.2 < _hls(c)[1] < 0.8]
    accent = (vivid or pool or [Colors().accent])[0]
    h, l, s = _hls(accent)
    if l > 0.62:                      # troppo chiaro per testo e numeri su bianco
        accent = _hex(h, 0.5, max(s, 0.6))
    dark = [c for c in (tc.get("dk2"), tc.get("dk1"), *pool) if c and 0.04 < _hls(c)[1] < 0.28]
    deep = dark[0] if dark else _hex(h, 0.16, min(s, 0.55))
    accent2 = next((c for c in vivid[1:] if abs(_hls(c)[0] - h) > 0.06), None)
    col = Colors(accent=accent, accent2=accent2, deep=deep, surface=_hex(h, 0.96, min(s, 0.25)))
    if colors:
        col = col.model_copy(update={k: v for k, v in colors.items() if v})
    theme = Theme(brand_name=name, colors=col, motifs=[])
    major, minor = _font(brand.template_fonts.get("majorFont")), _font(brand.template_fonts.get("minorFont"))
    if brand.custom_fonts:
        theme.font_display = theme.font_text = "custom"
    else:
        theme.font_display = major or minor or theme.font_display
        theme.font_text = minor or major or theme.font_text
    return theme


def create(user_id: int, name: str, logo: Upload | None, template: Upload | None, fonts: list[Upload],
           colors: dict[str, str] | None = None, refine: bool = True) -> dict:
    """Legge i file, ricava il tema e salva il kit. Con refine il modello lo rifinisce una volta."""
    if len(listing(user_id)) >= MAX_PER_USER:
        raise ValueError(f"You already have {MAX_PER_USER} brand kits. Delete one before creating another.")
    brand = collect(logo, template, fonts)
    name = " ".join(name.split())[:60] or "Brand kit"
    theme, source = plain_theme(brand, colors, name), "file"
    if refine and (brand.images or brand.logo_colors or brand.template_colors):
        try:
            from . import llm
            from .spec import Options
            refined = llm.design_theme(brand.summary(), brand.images, [], Options(), fast=True)
            refined.brand_name = name
            if colors:
                refined.colors = refined.colors.model_copy(update={k: v for k, v in colors.items() if v})
            if brand.custom_fonts:
                refined.font_display = refined.font_text = "custom"
            theme, source = refined, "model"
        except Exception:
            pass                       # senza chiave o con un errore resta il tema letto dai file
    kit_id = secrets.token_hex(6)
    d = _dir(user_id, kit_id)
    d.mkdir(parents=True, exist_ok=True)
    brand.save(d / "brand")
    meta = {"id": kit_id, "name": name, "created": time.time(), "source": source,
            "has_logo": bool(brand.logo), "has_fonts": bool(brand.custom_fonts),
            "theme": json.loads(theme.model_dump_json())}
    (d / "kit.json").write_text(json.dumps(meta, ensure_ascii=False))
    return meta


def listing(user_id: int) -> list[dict]:
    base = ROOT / str(user_id)
    out = []
    for f in base.glob("*/kit.json") if base.exists() else []:
        try:
            out.append(json.loads(f.read_text(encoding="utf-8")))
        except ValueError:
            continue
    return sorted(out, key=lambda k: k.get("created", 0), reverse=True)


def load(user_id: int, kit_id: str) -> tuple[Theme, Brand] | None:
    try:
        d = _dir(user_id, kit_id)
        meta = json.loads((d / "kit.json").read_text(encoding="utf-8"))
    except (KeyError, OSError, ValueError):
        return None
    return Theme.model_validate(meta["theme"]), Brand.load(d / "brand")


def update(user_id: int, kit_id: str, patch: dict) -> dict | None:
    """Correzioni a mano dopo l'estrazione: nome, colori, raggio, modo."""
    try:
        f = _dir(user_id, kit_id) / "kit.json"
        meta = json.loads(f.read_text(encoding="utf-8"))
    except (KeyError, OSError, ValueError):
        return None
    theme = Theme.model_validate(meta["theme"])
    if patch.get("name"):
        meta["name"] = " ".join(str(patch["name"]).split())[:60]
        theme.brand_name = meta["name"]
    cols = {k: v for k, v in (patch.get("colors") or {}).items() if k in ("accent", "deep", "surface") and re.fullmatch(r"#[0-9a-fA-F]{6}", str(v))}
    if cols:
        theme.colors = theme.colors.model_copy(update=cols)
    if patch.get("mode") in ("light", "dark"):
        theme.mode = patch["mode"]
    if isinstance(patch.get("radius"), int) and 0 <= patch["radius"] <= 24:
        theme.radius = patch["radius"]
    meta["theme"] = json.loads(theme.model_dump_json())
    f.write_text(json.dumps(meta, ensure_ascii=False))
    return meta


def delete(user_id: int, kit_id: str) -> bool:
    try:
        d = _dir(user_id, kit_id)
    except KeyError:
        return False
    if not d.exists():
        return False
    shutil.rmtree(d, ignore_errors=True)
    return True
