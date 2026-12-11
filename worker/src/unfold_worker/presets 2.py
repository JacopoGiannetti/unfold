"""Stili pronti: temi scritti a mano, quindi nessuna chiamata al modello per sceglierli."""

from __future__ import annotations

from .spec import Colors, Theme

# id -> (nome, descrizione breve, tema)
PRESETS: dict[str, tuple[str, str, Theme]] = {
    "executive": ("Executive", "Sober and sharp, for leadership and clients", Theme(
        colors=Colors(accent="#1F5EFF", deep="#0B1F45", ink="#161B22", muted="#5A6573", surface="#F1F4F9", bg="#FFFFFF"),
        font_display="geist-sans", font_text="geist-sans", radius=4, motifs=[],
        style_notes="Sober and precise: few words, strong numbers, generous white space, no decoration.")),
    "editorial": ("Editorial", "Serif headlines, magazine tone", Theme(
        colors=Colors(accent="#C8321E", deep="#14110F", ink="#1D1A17", muted="#6B635B", surface="#F2EFEA", bg="#FFFFFF"),
        font_display="fraunces", font_text="instrument-sans", radius=0, motifs=[],
        style_notes="Editorial, like a long read in a quality magazine: statement titles, calm rhythm, sharp corners.")),
    "technical": ("Technical", "Dense and precise, for operations teams", Theme(
        colors=Colors(accent="#0B8F6A", deep="#0A2A24", ink="#15201D", muted="#55655F", surface="#EEF4F1", bg="#FFFFFF"),
        font_display="ibm-plex-sans", font_text="ibm-plex-sans", radius=2, motifs=[],
        style_notes="Technical and exact: precise labels, units always shown, diagrams over adjectives.")),
    "cinematic": ("Cinematic", "Dark and high contrast, made for projecting", Theme(
        colors=Colors(accent="#FFB020", deep="#131B2B", ink="#1F2328", muted="#5F6B76", surface="#EEF1F5", bg="#FFFFFF"),
        font_display="sora", font_text="instrument-sans", radius=12, mode="dark", motifs=["orbit"],
        style_notes="Cinematic, made for a big screen in a dark room: one idea per view, big type, high contrast.")),
    "vivid": ("Vivid", "Warm and friendly, for training and broad audiences", Theme(
        colors=Colors(accent="#F0453A", accent2="#FFB44A", deep="#2B1420", ink="#24181D", muted="#6F5E64", surface="#FBF1EC", bg="#FFFFFF"),
        font_display="plus-jakarta-sans", font_text="plus-jakarta-sans", radius=16, motifs=["quarter"],
        style_notes="Warm and friendly: plain words, rounded shapes, colour used generously.")),
}
DEFAULT = "executive"


def get(preset: str | None) -> Theme:
    return PRESETS.get(preset or "", PRESETS[DEFAULT])[2].model_copy(deep=True)


def catalogue() -> list[dict]:
    return [{"id": k, "name": name, "text": text, "mode": t.mode, "radius": t.radius,
             "font_display": t.font_display, "font_text": t.font_text,
             "colors": {"accent": t.colors.accent, "deep": t.colors.deep, "surface": t.colors.surface}}
            for k, (name, text, t) in PRESETS.items()]
