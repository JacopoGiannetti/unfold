"""Estrazione dei contenuti caricati dall'utente in blocchi pronti per l'API di Claude."""

from __future__ import annotations

import base64
import io
import re
import zipfile
from dataclasses import dataclass, field

from PIL import Image

# Sopra questa soglia il PDF non entra nella richiesta al modello (base64, e il limite reale è circa 8 MB).
INLINE_PDF = 4 * 1024 * 1024
TEXT_CAP = 500_000
MAX_IMAGE_EDGE = 1568
TEXT_EXT = {".txt", ".md", ".markdown", ".csv", ".json", ".yaml", ".yml", ".rtf"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif"}


@dataclass
class Upload:
    name: str
    data: bytes
    mime: str = ""

    @property
    def ext(self) -> str:
        return "." + self.name.rsplit(".", 1)[-1].lower() if "." in self.name else ""


@dataclass
class Content:
    """Contenuto da spiegare: testo estratto + blocchi (PDF, immagini) per Claude."""

    blocks: list[dict] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def add_text(self, title: str, text: str) -> None:
        text = text.strip()
        if text:
            self.blocks.append({"type": "text", "text": f"<file name=\"{title}\">\n{text}\n</file>"})


def image_block(data: bytes, max_edge: int = MAX_IMAGE_EDGE) -> dict:
    """Ridimensiona e converte in PNG/JPEG un'immagine per l'input vision."""
    img = Image.open(io.BytesIO(data))
    img.load()
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA")
    scale = max_edge / max(img.size)
    if scale < 1:
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    buf = io.BytesIO()
    if img.mode == "RGBA":
        img.save(buf, "PNG", optimize=True)
        mime = "image/png"
    else:
        img.save(buf, "JPEG", quality=88)
        mime = "image/jpeg"
    return {"type": "image", "source": {"type": "base64", "media_type": mime, "data": base64.standard_b64encode(buf.getvalue()).decode()}}


def _pptx_text(data: bytes) -> str:
    from pptx import Presentation

    prs = Presentation(io.BytesIO(data))
    out = []
    for i, slide in enumerate(prs.slides, 1):
        lines = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                for p in shape.text_frame.paragraphs:
                    t = "".join(r.text for r in p.runs).strip()
                    if t:
                        lines.append(("  " * p.level) + t)
            if getattr(shape, "has_table", False) and shape.has_table:
                for row in shape.table.rows:
                    lines.append(" | ".join(c.text.strip() for c in row.cells))
        notes = ""
        if slide.has_notes_slide:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if re.fullmatch(r"\d*", notes):
                notes = ""
        out.append(f"--- Slide {i} ---\n" + "\n".join(lines) + (f"\n[Note del relatore] {notes}" if notes else ""))
    return "\n\n".join(out)


def _docx_text(data: bytes) -> str:
    import docx

    d = docx.Document(io.BytesIO(data))
    lines = []
    for p in d.paragraphs:
        t = p.text.strip()
        if t:
            style = (p.style.name or "").lower()
            lines.append(("# " if style.startswith("heading") or style.startswith("titolo") else "") + t)
    for table in d.tables:
        for row in table.rows:
            lines.append(" | ".join(c.text.strip() for c in row.cells))
    return "\n".join(lines)


def _html_text(data: bytes) -> str:
    s = data.decode("utf-8", "ignore")
    s = re.sub(r"(?is)<(script|style).*?</\1>", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s)


def _pdf_text(data: bytes) -> str:
    import pymupdf

    doc = pymupdf.open(stream=data, filetype="pdf")
    text = "\n".join(p.get_text() for p in doc)
    if len(text) > TEXT_CAP:
        text = text[:TEXT_CAP] + "\n[…testo troncato…]"
    return text


def extract(files: list[Upload]) -> Content:
    c = Content()
    budget = INLINE_PDF
    for f in files:
        try:
            if f.ext == ".pdf":
                if len(f.data) <= budget:
                    c.blocks.append({"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": base64.standard_b64encode(f.data).decode()}, "title": f.name})
                    budget -= len(f.data)
                else:
                    c.add_text(f.name, _pdf_text(f.data))
                    c.blocks.extend(preview_images(f, pages=4))
                    c.notes.append(f"{f.name}: it is large, so I send the model the full text and a few pages. The original stays saved.")
            elif f.ext == ".pptx":
                c.add_text(f.name, _pptx_text(f.data))
            elif f.ext == ".docx":
                c.add_text(f.name, _docx_text(f.data))
            elif f.ext in (".html", ".htm"):
                c.add_text(f.name, _html_text(f.data))
            elif f.ext in IMAGE_EXT:
                c.blocks.append(image_block(f.data))
            elif f.ext in TEXT_EXT or f.mime.startswith("text/"):
                c.add_text(f.name, f.data.decode("utf-8", "ignore"))
            else:
                c.notes.append(f"{f.name}: unsupported format, skipped.")
        except Exception as e:  # un file rovinato non deve bloccare gli altri
            c.notes.append(f"{f.name}: could not read it ({e.__class__.__name__}).")
    return c


def pptx_theme(data: bytes) -> dict:
    """Colori e font dichiarati nel tema di un template PowerPoint."""
    out: dict = {"colors": {}, "fonts": {}}
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = sorted(n for n in z.namelist() if re.match(r"ppt/theme/theme\d+\.xml$", n))
            if not names:
                return out
            xml = z.read(names[0]).decode("utf-8", "ignore")
    except zipfile.BadZipFile:
        return out
    for tag in ("dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6"):
        m = re.search(rf"<a:{tag}>.*?(?:srgbClr val=\"([0-9A-Fa-f]{{6}})\"|lastClr=\"([0-9A-Fa-f]{{6}})\")", xml, re.S)
        if m:
            out["colors"][tag] = "#" + (m.group(1) or m.group(2)).upper()
    for kind in ("majorFont", "minorFont"):
        m = re.search(rf"<a:{kind}>\s*<a:latin typeface=\"([^\"]+)\"", xml)
        if m:
            out["fonts"][kind] = m.group(1)
    return out


def preview_images(f: Upload, pages: int = 2) -> list[dict]:
    """Prime pagine di un PDF (o l'immagine stessa) come blocchi immagine, per capire lo stile."""
    if f.ext in IMAGE_EXT:
        return [image_block(f.data, 1200)]
    if f.ext == ".pdf":
        import pymupdf

        doc = pymupdf.open(stream=f.data, filetype="pdf")
        return [image_block(doc[i].get_pixmap(dpi=80).tobytes("png"), 1200) for i in range(min(pages, len(doc)))]
    return []
