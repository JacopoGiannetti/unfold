"""Raccolta degli indizi di brand: colori del logo, tema del template, font caricati."""

from __future__ import annotations

import colorsys
import io
import re
from dataclasses import dataclass, field

from PIL import Image

from .extract import Upload, image_block, pptx_theme, preview_images

FONT_EXT = {".ttf", ".otf", ".woff", ".woff2"}


@dataclass
class Brand:
    logo: tuple[bytes, str] | None = None
    logo_colors: list[str] = field(default_factory=list)
    template_colors: dict[str, str] = field(default_factory=dict)
    template_fonts: dict[str, str] = field(default_factory=dict)
    images: list[dict] = field(default_factory=list)       # anteprime di logo/template per Claude
    custom_fonts: dict[str, bytes] = field(default_factory=dict)  # peso -> file

    def summary(self) -> str:
        parts = []
        if self.logo_colors:
            parts.append("Colori dominanti del logo (dal più presente): " + ", ".join(self.logo_colors))
        if self.template_colors:
            parts.append("Colori dichiarati nel tema del template: " + ", ".join(f"{k}={v}" for k, v in self.template_colors.items()))
        if self.template_fonts:
            parts.append("Font del template: " + ", ".join(f"{k}={v}" for k, v in self.template_fonts.items()))
        if self.custom_fonts:
            parts.append("L'utente ha caricato un font del brand: usa font_display/font_text = \"custom\" dove appropriato.")
        return "\n".join(parts) or "Nessun indizio di brand: scegli tu uno stile pulito e professionale."


def _hex(rgb) -> str:
    return "#{:02X}{:02X}{:02X}".format(*rgb[:3])


def dominant_colors(data: bytes, n: int = 5) -> list[str]:
    """Colori dominanti di un'immagine, scartando bianco, nero e grigi neutri."""
    img = Image.open(io.BytesIO(data)).convert("RGBA")
    img.thumbnail((200, 200))
    px = [p for p in img.getdata() if p[3] > 200]
    if not px:
        return []
    rgb = Image.new("RGB", (len(px), 1))
    rgb.putdata([p[:3] for p in px])
    q = rgb.quantize(colors=12, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    counts = sorted(q.getcolors(), reverse=True)
    out = []
    for count, idx in counts:
        r, g, b = pal[idx * 3: idx * 3 + 3]
        h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
        if l > 0.93 or l < 0.07 or s < 0.12:
            continue
        hx = _hex((r, g, b))
        if hx not in out:
            out.append(hx)
        if len(out) >= n:
            break
    return out


def svg_colors(svg: str) -> list[str]:
    found = re.findall(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b", svg)
    out = []
    for h in found:
        h = "#" + (h if len(h) == 6 else "".join(c * 2 for c in h)).upper()
        if h not in ("#FFFFFF", "#000000") and h not in out:
            out.append(h)
    return out[:6]


def collect(logo: Upload | None, template: Upload | None, fonts: list[Upload]) -> Brand:
    b = Brand()
    if logo:
        if logo.ext == ".svg":
            b.logo = (logo.data, "image/svg+xml")
            b.logo_colors = svg_colors(logo.data.decode("utf-8", "ignore"))
        else:
            mime = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}.get(logo.ext, "image/png")
            b.logo = (logo.data, mime)
            b.logo_colors = dominant_colors(logo.data)
            b.images.append(image_block(logo.data, 800))
    if template:
        if template.ext == ".pptx":
            th = pptx_theme(template.data)
            b.template_colors, b.template_fonts = th["colors"], th["fonts"]
        else:
            b.images.extend(preview_images(template))
            if template.ext != ".pdf":
                b.logo_colors = b.logo_colors or dominant_colors(template.data)
    weights = [400, 500, 600, 700]
    for i, f in enumerate(sorted(fonts, key=lambda f: f.name)[:4]):
        if f.ext in FONT_EXT:
            m = re.search(r"(thin|light|regular|book|medium|semibold|demibold|bold|black)", f.name.lower())
            w = {"thin": 300, "light": 300, "regular": 400, "book": 400, "medium": 500, "semibold": 600, "demibold": 600, "bold": 700, "black": 800}.get(m.group(1) if m else "", weights[i])
            b.custom_fonts[str(w)] = f.data
    return b
