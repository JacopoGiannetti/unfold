"""Raccolta degli indizi di brand: colori del logo, tema del template, font caricati."""

from __future__ import annotations

import colorsys
import io
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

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
            parts.append("Dominant logo colours (most used first): " + ", ".join(self.logo_colors))
        if self.template_colors:
            parts.append("Colours declared in the template theme: " + ", ".join(f"{k}={v}" for k, v in self.template_colors.items()))
        if self.template_fonts:
            parts.append("Template fonts: " + ", ".join(f"{k}={v}" for k, v in self.template_fonts.items()))
        if self.custom_fonts:
            parts.append("The user uploaded a brand font: use font_display/font_text = \"custom\" where appropriate.")
        return "\n".join(parts) or "No brand hints: choose a clean, professional style yourself."

    def save(self, directory: Path) -> None:
        directory.mkdir(parents=True, exist_ok=True)
        meta: dict = {"fonts": {}}
        if self.logo:
            (directory / "logo.bin").write_bytes(self.logo[0])
            meta["logo_mime"] = self.logo[1]
        for weight, data in self.custom_fonts.items():
            name = f"font-{weight}.bin"
            (directory / name).write_bytes(data)
            meta["fonts"][str(weight)] = name
        (directory / "brand.json").write_text(json.dumps(meta))

    @classmethod
    def load(cls, directory: Path) -> Brand:
        b = cls()
        meta_path = directory / "brand.json"
        if not meta_path.exists():
            return b
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        logo = directory / "logo.bin"
        if logo.exists() and meta.get("logo_mime"):
            b.logo = (logo.read_bytes(), meta["logo_mime"])
        for weight, name in (meta.get("fonts") or {}).items():
            if not isinstance(name, str) or "/" in name or "\\" in name or name.startswith("."):
                continue
            font = directory / name
            if font.exists() and font.is_file():
                b.custom_fonts[str(weight)] = font.read_bytes()
        return b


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
