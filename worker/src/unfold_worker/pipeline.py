"""Pipeline completa di un job: contenuti → stile → storyboard → impaginazione → controllo visivo."""

from __future__ import annotations

import json
import os
import time
import traceback
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from . import browser, llm, store, usage
from .brand import collect
from .extract import Upload, extract, image_block
from .render import render
from .spec import Options, Story, Theme

DATA = Path(os.environ.get("UNFOLD_DATA", Path(__file__).resolve().parents[2] / "data" / "jobs"))
REVIEW_ROUNDS = int(os.environ.get("UNFOLD_REVIEW_ROUNDS", "2"))

STAGES = [
    ("extract", "Leggo i contenuti"),
    ("design", "Definisco lo stile"),
    ("story", "Scrivo la storia e scelgo le animazioni"),
    ("render", "Impagino la dashboard"),
    ("review", "Controllo il risultato a schermo"),
    ("done", "Pronta"),
]


@dataclass
class JobInput:
    files: list[Upload]
    logo: Upload | None = None
    template: Upload | None = None
    fonts: list[Upload] = field(default_factory=list)
    refs: list[Upload] = field(default_factory=list)
    ref_urls: list[str] = field(default_factory=list)
    options: Options = field(default_factory=Options)
    colors: dict[str, str] = field(default_factory=dict)   # colori forzati dall'utente


class Job:
    def __init__(self, job_id: str | None = None):
        self.id = job_id or uuid.uuid4().hex[:12]
        self.dir = DATA / self.id
        self.dir.mkdir(parents=True, exist_ok=True)

    # stato leggibile dall'API
    def status(self) -> dict:
        p = self.dir / "status.json"
        return json.loads(p.read_text()) if p.exists() else {"id": self.id, "stage": "queued", "progress": 0}

    def set(self, stage: str, message: str | None = None, **extra) -> None:
        idx = [s for s, _ in STAGES].index(stage) if stage in dict(STAGES) else 0
        st = self.status()
        st.update({"id": self.id, "stage": stage, "progress": round(idx / (len(STAGES) - 1), 2),
                   "message": message or dict(STAGES).get(stage, stage), "updated": time.time(), **extra})
        (self.dir / "status.json").write_text(json.dumps(st, ensure_ascii=False))

    def note(self, text: str) -> None:
        st = self.status()
        st.setdefault("notes", []).append(text)
        (self.dir / "status.json").write_text(json.dumps(st, ensure_ascii=False))

    def set_usage(self, data: dict) -> None:
        st = self.status()
        st["usage"] = data
        (self.dir / "status.json").write_text(json.dumps(st, ensure_ascii=False))
        (self.dir / "usage.json").write_text(json.dumps(data, indent=2))

    @property
    def result(self) -> Path:
        return self.dir / "dashboard.html"


def run(job: Job, inp: JobInput) -> None:
    usage.current.set(usage.Meter(on_change=job.set_usage))
    try:
        _run(job, inp)
    except llm.ModelError as e:
        job.set(job.status().get("stage", "extract"), str(e), error=str(e))
    except Exception as e:  # errore inatteso: lo registriamo per il debug
        (job.dir / "error.log").write_text(traceback.format_exc())
        job.set(job.status().get("stage", "extract"), "Errore imprevisto durante la generazione.", error=e.__class__.__name__)


def _run(job: Job, inp: JobInput) -> None:
    opt = inp.options
    job.set("extract")
    content = extract(inp.files)
    for n in content.notes:
        job.note(n)
    if not content.blocks:
        raise llm.ModelError("Non ho trovato contenuti leggibili nei file caricati.")
    brand = collect(inp.logo, inp.template, inp.fonts)

    job.set("design")
    refs = [(f.name, image_block(f.data, 1200)) for f in inp.refs[:6]]
    if inp.ref_urls:
        try:
            refs += [(url, image_block(png, 1200)) for url, png in browser.screenshot_urls(inp.ref_urls)]
        except browser.BrowserUnavailable as e:
            job.note(f"Siti di riferimento non acquisiti: {e}")
    theme = llm.design_theme(brand.summary(), brand.images, refs, opt)
    if inp.colors:
        theme.colors = theme.colors.model_copy(update={k: v for k, v in inp.colors.items() if v})
    if brand.custom_fonts:
        theme.font_display = theme.font_text = "custom"
    (job.dir / "theme.json").write_text(theme.model_dump_json(indent=2))

    job.set("story")
    story, _ = llm.storyboard(content.blocks, theme, opt, on_retry=lambda m: job.set("story", m))
    _save(job, story, 0)

    job.set("render")
    html = _render(story, theme, opt, brand)

    for rnd in range(1, REVIEW_ROUNDS + 1):
        job.set("review", f"Controllo il risultato a schermo (giro {rnd})")
        try:
            ids = ["top"] + [s.id for s in story.sections] + ["fine"]
            shots = [(sid, browser.shrink(png)) for sid, png in browser.section_shots(html, ids)]
        except browser.BrowserUnavailable as e:
            job.note(f"Controllo visivo saltato: {e}")
            break
        fixed = llm.review(story, shots)
        if fixed is None:
            break
        story = fixed
        _save(job, story, rnd)
        html = _render(story, theme, opt, brand)

    job.result.write_text(html, encoding="utf-8")
    store.set_title(job.id, story.title)
    job.set("done", size=job.result.stat().st_size, title=story.title)


def _render(story: Story, theme: Theme, opt: Options, brand) -> str:
    return render(story, theme, motion=opt.motion, nav=opt.nav, logo=brand.logo, custom_fonts=brand.custom_fonts)


def _save(job: Job, story: Story, version: int) -> None:
    (job.dir / f"story.v{version}.json").write_text(story.model_dump_json(by_alias=True, exclude_none=True, indent=2))
