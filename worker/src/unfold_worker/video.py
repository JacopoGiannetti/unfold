"""Esportazione MP4 di una scena di Unfold Motion.

La scena non usa l'orologio del browser: qui il tempo avanza di 1/fps a ogni fotogramma, si scatta
la schermata e la si passa a ffmpeg. Il video è fluido anche su una macchina lenta, perché non
dipende da quanto ci mette il browser a disegnare."""

from __future__ import annotations

import subprocess
import tempfile
from collections.abc import Callable
from pathlib import Path

from .browser import BrowserUnavailable, _launch

W, H = 1920, 1080
MAX_SECONDS = 60


class VideoError(RuntimeError):
    pass


def _ffmpeg() -> str:
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as e:
        raise VideoError("ffmpeg is not available. Reinstall the worker dependencies (uv sync).") from e


def render_mp4(html: str, out: Path, fps: int = 30, loops: int = 1,
               on_progress: Callable[[float], None] | None = None) -> dict:
    """Registra un giro completo dell'animazione (H.264, 1920×1080, yuv420p: il formato che PowerPoint apre)."""
    from playwright.sync_api import sync_playwright

    ff = _ffmpeg()
    with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
        src = Path(d) / "motion.html"
        src.write_text(html, encoding="utf-8")
        tmp = Path(d) / "out.mp4"
        browser = _launch(p)
        try:
            page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
            page.goto(f"{src.as_uri()}?export=1")
            try:
                page.wait_for_selector("iframe.scene-frame.on", timeout=30000)
            except Exception as e:
                raise VideoError("The scene does not start, so I cannot record it.") from e
            page.wait_for_timeout(300)
            frame = next((f for f in page.frames if f is not page.main_frame), None)
            if frame is None:
                raise VideoError("The scene was not found on the page.")
            info = frame.evaluate("window.__unfoldExport.info()")
            total = min(MAX_SECONDS, float(info["total"]) * max(1, loops))
            n = max(1, round(total * fps))
            frame.evaluate("window.__unfoldExport.start()")
            has_steps = int(info.get("steps") or 0) > 0
            if has_steps:
                page.evaluate("d => window.__moFrame && window.__moFrame(0, 0, d)", info.get("durs") or [])
            proc = subprocess.Popen(
                [ff, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-i", "-",
                 "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                 "-vf", f"scale={W}:{H}:flags=lanczos", str(tmp)],
                stdin=subprocess.PIPE, stderr=subprocess.PIPE)
            try:
                for k in range(n):
                    st = frame.evaluate("dt => window.__unfoldExport.step(dt)", 1 / fps if k else 0)
                    if has_steps:
                        page.evaluate("s => window.__moFrame && window.__moFrame(s.i, s.u)", st)
                    proc.stdin.write(page.screenshot(type="jpeg", quality=95))
                    if on_progress and k % 15 == 0:
                        on_progress(k / n)
                proc.stdin.close()
                err = proc.stderr.read().decode("utf-8", "ignore")
                if proc.wait(timeout=180) != 0:
                    raise VideoError("Video encoding failed. " + err[-300:])
            except BrokenPipeError as e:
                raise VideoError("Video encoding was interrupted. " + proc.stderr.read().decode("utf-8", "ignore")[-300:]) from e
            finally:
                if proc.poll() is None:
                    proc.kill()
            out.write_bytes(tmp.read_bytes())
        finally:
            browser.close()
    if on_progress:
        on_progress(1.0)
    return {"seconds": round(n / fps, 2), "fps": fps, "frames": n, "width": W, "height": H, "size": out.stat().st_size}


__all__ = ["render_mp4", "VideoError", "BrowserUnavailable"]
