"""Screenshot con Chromium headless: siti di riferimento e controllo visivo delle dashboard."""

from __future__ import annotations

import io
import json
import os
import tempfile
from pathlib import Path

from PIL import Image


class BrowserUnavailable(RuntimeError):
    pass


def _launch(p):
    try:
        # In un container (Cloud Run) Chromium non ha il sandbox né uno /dev/shm grande.
        # Le pagine in secondo piano non devono rallentare: le scene vengono provate in parallelo.
        args = ["--no-sandbox", "--disable-dev-shm-usage", "--disable-background-timer-throttling",
                "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]
        channel = os.environ.get("UNFOLD_BROWSER_CHANNEL") or None
        return p.chromium.launch(args=args, channel=channel)
    except Exception as e:
        raise BrowserUnavailable(
            "Chromium does not start. On Linux, install the dependencies with: "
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


def check_scenes(pages: dict[str, str], frames: tuple[float, ...] = (3.5, 3.0, 3.0), simulate: int = 40) -> dict[str, dict]:
    """Prova ogni scena in una pagina sua: errori, passi emessi e tre fotogrammi a distanza di qualche secondo.

    `pages` mappa l'id della scena all'HTML di prova (render.render_scenes con una sola scena)."""
    from playwright.sync_api import sync_playwright

    out: dict[str, dict] = {}
    with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
        b = _launch(p)
        open_pages = {}
        for sid, html in pages.items():
            f = Path(d) / f"{sid}.html"
            f.write_text(html, encoding="utf-8")
            page = b.new_page(viewport={"width": 1160, "height": 1000}, device_scale_factor=1)
            errs: list[str] = []
            page.on("pageerror", lambda e, errs=errs: errs.append(str(e)[:600]))
            page.goto(f.as_uri())
            open_pages[sid] = (page, errs)
            out[sid] = {"errors": errs, "shots": [], "ready": False}
        waited = 0.0
        for k, wait in enumerate(frames):
            next(iter(open_pages.values()))[0].wait_for_timeout(int(wait * 1000))
            waited += wait
            for sid, (page, _) in open_pages.items():
                try:
                    out[sid]["shots"].append(page.locator(".probe").first.screenshot(timeout=5000))
                except Exception:
                    pass
        for sid, (page, errs) in open_pages.items():
            try:
                page.evaluate(f"UnfoldFrames.post({json.dumps(sid)}, {{check: {simulate}}})")
                get = f"(window.__sceneReports || {{}})[{json.dumps(sid)}] || null"
                rep = None
                for _ in range(40):
                    page.wait_for_timeout(250)
                    rep = page.evaluate(get)
                    if rep:
                        break
                scene_errs = page.evaluate("(window.__sceneErrors || []).map(e => e.msg)")
                ready = page.evaluate("document.querySelector('iframe.scene-frame.on') !== null")
            except Exception as e:
                rep, scene_errs, ready = None, [f"check failed: {e}"], False
            out[sid].update({"report": rep, "errors": errs + list(dict.fromkeys(scene_errs)), "ready": ready})
            page.close()
        b.close()
    for sid, r in out.items():
        r["image"] = _stack(r.pop("shots"))
    return out


def _stack(pngs: list[bytes], width: int = 900) -> bytes | None:
    if not pngs:
        return None
    imgs = [Image.open(io.BytesIO(p)).convert("RGB") for p in pngs]
    imgs = [im.resize((width, round(im.height * width / im.width)), Image.LANCZOS) for im in imgs]
    gap = 10
    canvas = Image.new("RGB", (width, sum(im.height for im in imgs) + gap * (len(imgs) - 1)), (120, 120, 120))
    y = 0
    for im in imgs:
        canvas.paste(im, (0, y))
        y += im.height + gap
    if canvas.height > 7800:
        canvas = canvas.crop((0, 0, width, 7800))
    buf = io.BytesIO()
    canvas.save(buf, "JPEG", quality=82)
    return buf.getvalue()


def shrink(png: bytes, width: int = 1000, max_height: int = 7800) -> bytes:
    img = Image.open(io.BytesIO(png)).convert("RGB")
    s = width / img.width
    img = img.resize((width, round(img.height * s)), Image.LANCZOS)
    if img.height > max_height:
        img = img.crop((0, 0, width, max_height))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=80)
    return buf.getvalue()
