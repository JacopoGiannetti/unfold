"""Screenshot con Chromium headless: siti di riferimento e controllo visivo delle dashboard."""

from __future__ import annotations

import io
import tempfile
from pathlib import Path

from PIL import Image


class BrowserUnavailable(RuntimeError):
    pass


def _launch(p):
    try:
        return p.chromium.launch()
    except Exception as e:
        raise BrowserUnavailable(
            "Chromium non si avvia. Su Linux installa le dipendenze con: "
            "sudo .venv/bin/playwright install-deps chromium"
        ) from e


def screenshot_urls(urls: list[str], width: int = 1440, max_height: int = 2600) -> list[tuple[str, bytes]]:
    """Screenshot (parte alta della pagina) di ogni sito di riferimento. Gli errori vengono saltati."""
    from playwright.sync_api import sync_playwright

    out = []
    with sync_playwright() as p:
        b = _launch(p)
        page = b.new_page(viewport={"width": width, "height": 900}, device_scale_factor=1)
        for url in urls[:4]:
            try:
                page.goto(url, wait_until="networkidle", timeout=25000)
                page.wait_for_timeout(1200)
                h = min(max_height, page.evaluate("document.documentElement.scrollHeight"))
                out.append((url, page.screenshot(clip={"x": 0, "y": 0, "width": width, "height": h})))
            except Exception:
                continue
        b.close()
    return out


def section_shots(html: str, section_ids: list[str], width: int = 1440, seconds: float = 3.0) -> list[tuple[str, bytes]]:
    """Una schermata per sezione (modalità ?shot=<id>), con le animazioni già avviate."""
    from playwright.sync_api import sync_playwright

    out = []
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "page.html"
        f.write_text(html, encoding="utf-8")
        with sync_playwright() as p:
            b = _launch(p)
            page = b.new_page(viewport={"width": width, "height": 900}, device_scale_factor=1)
            for sid in section_ids:
                page.goto(f"{f.as_uri()}?shot={sid}")
                page.wait_for_timeout(int(seconds * 1000))
                png = page.screenshot(full_page=True)
                out.append((sid, png))
            b.close()
    return out


def shrink(png: bytes, width: int = 1000, max_height: int = 7800) -> bytes:
    img = Image.open(io.BytesIO(png)).convert("RGB")
    s = width / img.width
    img = img.resize((width, round(img.height * s)), Image.LANCZOS)
    if img.height > max_height:
        img = img.crop((0, 0, width, max_height))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=80)
    return buf.getvalue()
