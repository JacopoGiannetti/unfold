"""Pulizia degli SVG disegnati dal modello: solo forme, testo e classi di animazione note.

La dashboard è servita sullo stesso dominio dell'app, quindi niente script, eventi, link,
riferimenti esterni o CSS libero. I colori a token ("accent", "deep", ...) diventano
variabili del tema, così il disegno segue brand e modalità scura.
"""

from __future__ import annotations

import hashlib
import re
import xml.etree.ElementTree as ET

TAGS = {
    "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan",
    "defs", "linearGradient", "radialGradient", "stop", "marker", "clipPath", "title", "desc",
}
ATTRS = {
    "viewBox", "preserveAspectRatio", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy",
    "width", "height", "d", "points", "transform", "fill", "stroke", "stroke-width", "stroke-dasharray",
    "stroke-dashoffset", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "opacity", "fill-opacity",
    "stroke-opacity", "fill-rule", "clip-rule", "font-size", "font-weight", "font-style", "text-anchor",
    "dominant-baseline", "letter-spacing", "dx", "dy", "offset", "stop-color", "stop-opacity", "id", "class",
    "data-step", "marker-start", "marker-mid", "marker-end", "refX", "refY", "markerWidth", "markerHeight",
    "markerUnits", "orient", "gradientUnits", "gradientTransform", "spreadMethod", "clip-path", "pathLength",
    "style",
}
PAINT = {"fill", "stroke", "stop-color"}
TOKENS = {
    "accent", "accent-50", "accent-100", "accent-300", "accent-600", "accent-700", "deep", "deep-2", "ink",
    "muted", "muted-2", "surface", "bg", "line", "line-2", "ok", "warn", "bad",
}
CLASSES = {"u-draw", "u-flow", "u-pulse", "u-float", "u-spin", "u-blink", "u-hl"}
COLOR = re.compile(r"^(#[0-9a-fA-F]{3,8}|none|currentColor|transparent|white|black|rgba?\(\s*[\d.\s,%]+\))$")
REF = re.compile(r"^url\(#([A-Za-z][\w-]{0,60})\)$")
VALUE = re.compile(r"^[\w\s.,#%+\-()]{0,4000}$")
ID = re.compile(r"^[A-Za-z][\w-]{0,60}$")
STYLE = re.compile(r"^\s*(fill|stroke|stop-color)\s*:\s*var\(--([a-z0-9-]+)\)\s*$")
MAX_NODES = 900


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def _paint(v: str) -> str | None:
    """Restituisce il token del tema (es. 'accent') o None se è un colore letterale valido."""
    v = v.strip()
    m = re.match(r"^var\(--([a-z0-9-]+)\)$", v)
    tok = m.group(1) if m else v
    if tok in TOKENS:
        return tok
    if COLOR.match(v):
        return None
    raise ValueError(f"svg: color '{v[:30]}' is not allowed; use a hex color or a theme token")


def clean_svg(src: str) -> str:
    src = (src or "").strip()
    if not src:
        raise ValueError("svg: empty")
    if re.search(r"<!DOCTYPE|<!ENTITY|<\?xml-stylesheet", src, re.I):
        raise ValueError("svg: DOCTYPE and entities are not allowed")
    src = re.sub(r"^<\?xml[^>]*\?>", "", src).strip()
    try:
        root = ET.fromstring(src)
    except ET.ParseError as e:
        raise ValueError(f"svg: not well-formed XML ({e})") from None
    if _local(root.tag) != "svg":
        raise ValueError("svg: the root element must be <svg>")
    if "viewBox" not in root.attrib:
        raise ValueError("svg: the root needs a viewBox")
    already = re.match(r"^(u[0-9a-f]{6})-", next((e.get("id", "") for e in root.iter() if e.get("id")), ""))
    prefix = already.group(1) if already else "u" + hashlib.sha1(src.encode()).hexdigest()[:6]
    count = [0]

    def ref_id(i: str) -> str:
        return i if i.startswith(prefix + "-") else f"{prefix}-{i}"

    def copy(node: ET.Element) -> ET.Element | None:
        tag = _local(node.tag)
        if tag not in TAGS:
            return None
        count[0] += 1
        if count[0] > MAX_NODES:
            raise ValueError(f"svg: too many elements (max {MAX_NODES})")
        out = ET.Element(tag)
        style: dict[str, str] = {}
        for k, v in node.attrib.items():
            if "}" in k or k.lower().startswith("on") or k not in ATTRS:
                continue
            v = str(v).strip()
            if k == "style":
                for part in filter(None, (p.strip() for p in v.split(";"))):
                    m = STYLE.match(part)
                    if m and m.group(2) in TOKENS:
                        style[m.group(1)] = m.group(2)
                continue
            if k in PAINT:
                ref = REF.match(v)
                if ref:
                    out.set(k, f"url(#{ref_id(ref.group(1))})")
                    continue
                tok = _paint(v)
                if tok:
                    style[k] = tok
                else:
                    out.set(k, v)
                continue
            if k in ("clip-path", "marker-start", "marker-mid", "marker-end"):
                ref = REF.match(v)
                if ref:
                    out.set(k, f"url(#{ref_id(ref.group(1))})")
                continue
            if k == "id":
                if ID.match(v):
                    out.set(k, ref_id(v))
                continue
            if k == "class":
                keep = [c for c in v.split() if c in CLASSES]
                if keep:
                    out.set(k, " ".join(keep))
                continue
            if k == "data-step":
                if v.isdigit() and 1 <= int(v) <= 12:
                    out.set(k, v)
                continue
            if VALUE.match(v):
                out.set(k, v)
        if style:
            out.set("style", ";".join(f"{p}:var(--{t})" for p, t in style.items()))
        if node.text and tag in ("text", "tspan", "title", "desc"):
            out.text = node.text
        for child in node:
            c = copy(child)
            if c is not None:
                c.tail = child.tail if child.tail and child.tail.strip() and tag in ("text", "tspan") else None
                out.append(c)
        return out

    clean = copy(root)
    for k in ("width", "height"):
        clean.attrib.pop(k, None)
    return ET.tostring(clean, encoding="unicode")
