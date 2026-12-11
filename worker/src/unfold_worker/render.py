"""Trasforma tema + storia in un unico file HTML autocontenuto."""

from __future__ import annotations

import base64
import html
import json
import os
import re
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape
from markupsafe import Markup

from .icons import icon
from .spec import Story, Theme

HERE = Path(__file__).resolve().parent
ENGINE = Path(os.environ.get("UNFOLD_ENGINE_DIR", HERE.parents[2] / "engine"))
FONTS = HERE / "assets" / "fonts"
FONT_STACK = {
    "fraunces": '"Fraunces", Georgia, serif',
    "playfair-display": '"Playfair Display", Georgia, serif',
    "custom": '"BrandFont", system-ui, sans-serif',
}
FONT_LABEL = {
    "geist-sans": "Geist", "inter": "Inter", "manrope": "Manrope", "dm-sans": "DM Sans",
    "plus-jakarta-sans": "Plus Jakarta Sans", "space-grotesk": "Space Grotesk", "ibm-plex-sans": "IBM Plex Sans",
    "outfit": "Outfit", "sora": "Sora", "work-sans": "Work Sans", "instrument-sans": "Instrument Sans",
    "fraunces": "Fraunces", "playfair-display": "Playfair Display",
}
LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"
LATIN_EXT = "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF"


# ---------------------------------------------------------------- colori
def _rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def mix(a: str, b: str, t: float) -> str:
    A, B = _rgb(a), _rgb(b)
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(A, B))


def css_vars(theme: Theme) -> str:
    c = theme.colors
    accent2 = c.accent2 or mix(c.accent, c.deep, 0.45)
    bg, surface, ink, muted, deep = c.bg, c.surface, c.ink, c.muted, c.deep
    if theme.mode == "dark":
        bg, surface = mix(c.deep, "#000000", 0.55), mix(c.deep, "#000000", 0.35)
        ink, muted, deep = "#F2F5F8", mix("#FFFFFF", c.deep, 0.35), "#FFFFFF"
    v = {
        "accent": c.accent, "accent-50": mix(c.accent, "#ffffff", 0.9), "accent-100": mix(c.accent, "#ffffff", 0.7),
        "accent-300": mix(c.accent, "#ffffff", 0.35), "accent-600": mix(c.accent, "#000000", 0.08),
        "accent-700": mix(c.accent, "#000000", 0.28), "deep": deep, "deep-2": accent2, "ink": ink, "muted": muted,
        "muted-2": mix(muted, bg, 0.3), "surface": surface, "bg": bg, "line": mix(surface, muted, 0.12),
        "line-2": mix(surface, muted, 0.28), "ok": c.ok, "warn": c.warn, "bad": c.bad,
        "radius": f"{theme.radius}px",
        "font-display": FONT_STACK.get(theme.font_display, f'"{FONT_LABEL.get(theme.font_display, "Geist")}", system-ui, sans-serif'),
        "font-text": FONT_STACK.get(theme.font_text, f'"{FONT_LABEL.get(theme.font_text, "Geist")}", system-ui, sans-serif'),
        "ease-p": "cubic-bezier(0,.55,.45,1)", "ease-e": "cubic-bezier(.25,1,.5,1)",
    }
    return ":root{" + ";".join(f"--{k}:{val}" for k, val in v.items()) + "}"


def scene_colors(theme: Theme) -> dict:
    c = theme.colors.model_dump()
    if theme.mode == "dark":
        c["surface"] = mix(theme.colors.deep, "#000000", 0.35)
    return {"colors": c, "mode": theme.mode}


# ---------------------------------------------------------------- font
def font_faces(theme: Theme, custom_fonts: dict[str, bytes] | None = None) -> str:
    out = []
    for fam in {theme.font_display, theme.font_text}:
        if fam == "custom":
            continue
        name = FONT_LABEL.get(fam, fam)
        for f in sorted((FONTS / fam).glob("*.woff2")):
            sub, weight = f.stem.rsplit("-", 1)
            data = base64.b64encode(f.read_bytes()).decode()
            rng = LATIN if sub == "latin" else LATIN_EXT
            out.append(
                f'@font-face{{font-family:"{name}";font-style:normal;font-display:swap;font-weight:{weight};'
                f'src:url(data:font/woff2;base64,{data}) format("woff2");unicode-range:{rng}}}'
            )
    for weight, data in (custom_fonts or {}).items():
        fmt, mime = {b"wOF2": ("woff2", "font/woff2"), b"wOFF": ("woff", "font/woff"), b"OTTO": ("opentype", "font/otf")}.get(data[:4], ("truetype", "font/ttf"))
        b64 = base64.b64encode(data).decode()
        out.append(f'@font-face{{font-family:"BrandFont";font-display:swap;font-weight:{weight};src:url(data:{mime};base64,{b64}) format("{fmt}")}}')
    return "\n".join(out)


# ---------------------------------------------------------------- testo
_MD = [
    (re.compile(r"\*\*(.+?)\*\*"), r"<b>\1</b>"),
    (re.compile(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])"), r"<em>\1</em>"),
    (re.compile(r"`([^`]+)`"), r"<code>\1</code>"),
]


def md(s: str | None) -> Markup:
    if not s:
        return Markup("")
    out = html.escape(s, quote=False).replace("\n", "<br>")
    for rx, rep in _MD:
        out = rx.sub(rep, out)
    return Markup(out)


def initials(name: str) -> str:
    parts = [p for p in re.split(r"\s+", name.strip()) if p]
    return (parts[0][0] + (parts[-1][0] if len(parts) > 1 else "")).upper() if parts else "?"


# ---------------------------------------------------------------- render
def _env() -> Environment:
    env = Environment(loader=FileSystemLoader(HERE / "templates"), autoescape=select_autoescape(["html", "j2"]))
    env.filters["md"] = md
    env.filters["initials"] = initials
    env.globals["icon"] = lambda n: Markup(icon(n))
    env.filters["spec_json"] = lambda s: Markup(
        json.dumps(s.model_dump(by_alias=True, exclude_none=True), ensure_ascii=False).replace("</", "<\\/")
    )
    env.filters["json_safe"] = lambda v: Markup(_json_safe(v))
    return env


def _json_safe(v) -> str:
    """JSON da mettere dentro <script>: niente sequenze che chiudono il tag o aprono commenti."""
    return json.dumps(v, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")


def iso_kit() -> str:
    return _json_safe({"js": (ENGINE / "iso.js").read_text(encoding="utf-8"), "css": (ENGINE / "iso.css").read_text(encoding="utf-8")})


def has_scenes(story: Story) -> bool:
    if story.hero.scene and story.hero.scene.code:
        return True
    return any(b.type == "scene" and b.scene.code for s in story.sections for b in s.blocks)


def logo_markup(logo: tuple[bytes, str] | None) -> Markup | None:
    if not logo:
        return None
    data, mime = logo
    if mime == "image/svg+xml":
        svg = data.decode("utf-8", "ignore")
        svg = re.sub(r"<\?xml.*?\?>", "", svg, flags=re.S)
        return Markup(svg)
    return Markup(f'<img alt="" src="data:{mime};base64,{base64.b64encode(data).decode()}">')


def render(story: Story, theme: Theme, *, motion: str = "full", nav: bool = True,
           logo: tuple[bytes, str] | None = None, custom_fonts: dict[str, bytes] | None = None) -> str:
    env = _env()
    tpl = env.get_template("page.html.j2")
    return tpl.render(
        story=story, theme=theme, motion=motion, nav=nav,
        css=Markup((ENGINE / "page.css").read_text(encoding="utf-8")),
        vars=Markup(css_vars(theme)), fonts=Markup(font_faces(theme, custom_fonts)),
        theme_json=Markup(json.dumps(scene_colors(theme))),
        js_visuals=Markup((ENGINE / "visuals.js").read_text(encoding="utf-8")),
        js_page=Markup((ENGINE / "page.js").read_text(encoding="utf-8")),
        has_scenes=has_scenes(story), iso_kit=Markup(iso_kit()),
        js_frames=Markup((ENGINE / "frames.js").read_text(encoding="utf-8")),
        logo=logo_markup(logo),
    )


def render_scenes(items: list[tuple[str, str, str]], theme: Theme) -> str:
    """Pagina di prova con sole scene (id, codice, alt), usata per il controllo automatico."""
    env = _env()
    tpl = env.get_template("scenes.html.j2")
    return tpl.render(
        theme=theme, items=items,
        css=Markup((ENGINE / "page.css").read_text(encoding="utf-8")),
        vars=Markup(css_vars(theme)), fonts=Markup(font_faces(theme)),
        theme_json=Markup(json.dumps(scene_colors(theme))),
        iso_kit=Markup(iso_kit()), js_frames=Markup((ENGINE / "frames.js").read_text(encoding="utf-8")),
    )


def first_scene(story: Story):
    if story.hero.scene:
        return story.hero.scene
    return next((b.scene for s in story.sections for b in s.blocks if b.type == "scene"), None)


def render_motion(story: Story, theme: Theme, *, motion: str = "full",
                  logo: tuple[bytes, str] | None = None, custom_fonts: dict[str, bytes] | None = None) -> str:
    """Pagina di Unfold Motion: una sola scena con i suoi passi. Con ?export diventa il fotogramma 16:9 del video."""
    scene = first_scene(story)
    if scene is None:
        raise ValueError("La storia non contiene una scena")
    plain = lambda t: re.sub(r"[*`]", "", t or "")
    steps = [{"title": plain(s.title), "text": plain(s.text)} for s in scene.steps]
    return _env().get_template("motion.html.j2").render(
        story=story, theme=theme, scene=scene, motion=motion,
        css=Markup((ENGINE / "page.css").read_text(encoding="utf-8")),
        vars=Markup(css_vars(theme)), fonts=Markup(font_faces(theme, custom_fonts)),
        theme_json=Markup(json.dumps(scene_colors(theme))),
        iso_kit=Markup(iso_kit()), js_frames=Markup((ENGINE / "frames.js").read_text(encoding="utf-8")),
        steps_json=Markup(_json_safe(steps)), logo=logo_markup(logo),
    )
