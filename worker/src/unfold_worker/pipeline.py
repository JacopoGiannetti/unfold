"""Pipeline completa di un job: contenuti → stile → storyboard → impaginazione → controllo visivo."""

from __future__ import annotations

import json
import os
import threading
import time
import traceback
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from . import blobs, browser, data, kits, llm, presets, scenes, staging, store, templates_scene, usage, video
from .brand import Brand, collect
from .extract import Upload, extract, image_block
from .render import render, render_motion, render_scenes
from .spec import FastPlan, Hero, MotionDoc, Options, Scene, SceneBlock, Section, Story, Theme

DATA = Path(os.environ.get("UNFOLD_DATA", Path(__file__).resolve().parents[2] / "data" / "jobs"))
REVIEW_ROUNDS = int(os.environ.get("UNFOLD_REVIEW_ROUNDS", "1"))
BUDGET = float(os.environ.get("UNFOLD_BUDGET_USD", "5"))
_io = threading.RLock()

STAGES = [
    ("extract", "Reading your content"),
    ("design", "Setting the style"),
    ("story", "Writing the story and choosing the animations"),
    ("scenes", "Drawing the animated scenes"),
    ("render", "Laying out the report"),
    ("review", "Checking the result on screen"),
    ("done", "Ready"),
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
    user_id: int | None = None                              # per caricare il brand kit scelto


class Job:
    def __init__(self, job_id: str | None = None):
        self.id = job_id or uuid.uuid4().hex[:12]
        self.dir = DATA / self.id
        self.dir.mkdir(parents=True, exist_ok=True)

    # stato leggibile dall'API
    def status(self) -> dict:
        p = self.dir / "status.json"
        with _io:
            return json.loads(p.read_text()) if p.exists() else {"id": self.id, "stage": "queued", "progress": 0}

    def _write(self, st: dict) -> None:
        (self.dir / "status.json").write_text(json.dumps(st, ensure_ascii=False))

    def set(self, stage: str, message: str | None = None, **extra) -> None:
        idx = [s for s, _ in STAGES].index(stage) if stage in dict(STAGES) else 0
        with _io:
            st = self.status()
            st.pop("error", None)
            now = time.time()
            if st.get("stage") and st.get("stage") != stage and st.get("stage_at"):   # tempo passato in ogni fase
                t = st.setdefault("timings", {})
                t[st["stage"]] = round(t.get(st["stage"], 0) + now - st["stage_at"], 1)
            if st.get("stage") != stage:
                st["stage_at"] = now
            st.update({"id": self.id, "stage": stage, "progress": round(idx / (len(STAGES) - 1), 2),
                       "message": message or dict(STAGES).get(stage, stage), "updated": time.time(), **extra})
            self._write(st)
        print(f"[job {self.id}] {stage}: {st['message']} · {st.get('usage', {}).get('cost_usd', 0)} $", flush=True)

    def note(self, text: str) -> None:
        with _io:
            st = self.status()
            st.setdefault("notes", []).append(text)
            self._write(st)

    def set_usage(self, data: dict) -> None:
        with _io:
            st = self.status()
            st["usage"] = data
            self._write(st)
            (self.dir / "usage.json").write_text(json.dumps(data, indent=2))

    def messages(self) -> list[dict]:
        p = self.dir / "chat.json"
        with _io:
            return json.loads(p.read_text()) if p.exists() else []

    def say(self, role: str, text: str) -> None:
        text = " ".join(text.split())
        if not text:
            return
        with _io:
            msgs = self.messages()
            msgs.append({"role": role, "text": text[:2000], "at": time.time()})
            (self.dir / "chat.json").write_text(json.dumps(msgs, ensure_ascii=False))

    @property
    def result(self) -> Path:
        return self.dir / "dashboard.html"


def _meter(job: Job) -> usage.Meter:
    """Il costo delle modifiche si somma a quello già speso per la dashboard."""
    base = job.status().get("usage")

    def publish(snap: dict) -> None:
        job.set_usage(_combine_usage(base, snap))

    return usage.Meter(on_change=publish)


def run(job: Job, inp: JobInput) -> None:
    usage.current.set(_meter(job))
    try:
        _run(job, inp)
    except llm.ModelError as e:
        job.say("assistant", str(e))
        job.set(job.status().get("stage", "extract"), str(e), error=str(e))
    except Exception:
        (job.dir / "error.log").write_text(traceback.format_exc())
        msg = "It stopped before finishing. Try again in a moment."
        job.say("assistant", msg)
        job.set(job.status().get("stage", "extract"), msg, error=msg)


def MOTION_BUILD() -> dict:
    """In Motion la scena è tutto il lavoro: il designer la riguarda sempre una volta a schermo.
    (Prova dell'11 dic 2026, stesso processo: scrittura a sforzo alto senza revisione 231 s e 0,54 $;
    sforzo medio con revisione a schermo 297 s e 0,63 $, con etichette e bivio più leggibili.)"""
    return {"extra": scenes.MOTION_CONTEXT,
            "always_refine": os.environ.get("UNFOLD_MOTION_REFINE", "1") == "1",
            "effort": os.environ.get("UNFOLD_MOTION_EFFORT", "medium")}


def _style(job: Job, inp: JobInput) -> tuple[Theme, Brand]:
    """Lo stile, dal più economico al più costoso: brand kit salvato, stile pronto, lettura dei file caricati."""
    opt = inp.options
    brand = collect(inp.logo, inp.template, inp.fonts)
    theme: Theme | None = None
    if opt.kit and inp.user_id is not None:
        kit = kits.load(inp.user_id, opt.kit)
        if kit:
            theme, kit_brand = kit
            brand = Brand(logo=brand.logo or kit_brand.logo, custom_fonts=brand.custom_fonts or kit_brand.custom_fonts)
        else:
            job.note("The brand kit you picked no longer exists. Using the default style.")
    has_refs = bool(inp.refs or inp.ref_urls)
    has_brand = bool(brand.logo_colors or brand.template_colors or brand.images)
    if theme is None and (has_refs or (has_brand and not opt.preset)):
        refs = [(f.name, image_block(f.data, 1200)) for f in inp.refs[:6]]
        if inp.ref_urls:
            try:
                refs += [(url, image_block(png, 1200)) for url, png in browser.screenshot_urls(inp.ref_urls)]
            except browser.BrowserUnavailable as e:
                job.note(f"Could not capture the reference sites: {e}")
        try:
            theme = llm.design_theme(brand.summary(), brand.images, refs, opt, fast=not refs)
        except llm.ModelError:
            theme = kits.plain_theme(brand)
            job.note("Style taken from the logo and template only. The model did not respond.")
    if theme is None:
        theme = presets.get(opt.preset)
        if has_brand:                       # stile pronto, ma con i colori del brand caricato
            own = kits.plain_theme(brand).colors
            theme.colors = theme.colors.model_copy(update={"accent": own.accent, "deep": own.deep, "accent2": own.accent2})
    if inp.colors:
        theme.colors = theme.colors.model_copy(update={k: v for k, v in inp.colors.items() if v})
    if opt.mode in ("light", "dark"):
        theme.mode = opt.mode
    if brand.custom_fonts:
        theme.font_display = theme.font_text = "custom"
    return theme, brand


def _data_dir(job: Job) -> Path:
    return job.dir / "data"


def _save_data(job: Job, files: list[Upload]) -> None:
    d = _data_dir(job)
    if d.exists():
        for f in d.iterdir():
            f.unlink()
    d.mkdir(parents=True, exist_ok=True)
    for i, f in enumerate(files):
        (d / f"{i:02d}{f.ext}").write_bytes(f.data)
    (d / "names.json").write_text(json.dumps([f.name for f in files], ensure_ascii=False))


def _load_data(job: Job) -> data.Workbook | None:
    d = _data_dir(job)
    if not (d / "names.json").exists():
        return None
    names = json.loads((d / "names.json").read_text(encoding="utf-8"))
    files = [Upload(n, (d / f"{i:02d}{Path(n).suffix.lower()}").read_bytes()) for i, n in enumerate(names)
             if (d / f"{i:02d}{Path(n).suffix.lower()}").exists()]
    wb, _ = data.load(files)
    return wb or None


def _template(job: Job) -> dict | None:
    p = job.dir / "story.template.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def _set_template(job: Job, template: dict | None) -> None:
    p = job.dir / "story.template.json"
    if template:
        p.write_text(json.dumps(template, ensure_ascii=False, indent=2), encoding="utf-8")
    else:
        p.unlink(missing_ok=True)


def _run(job: Job, inp: JobInput) -> None:
    opt = inp.options
    (job.dir / "options.json").write_text(opt.model_dump_json())
    originals = [f for f in (*inp.files, inp.logo, inp.template, *inp.fonts, *inp.refs) if f]
    try:
        saved = blobs.store_files(job.id, originals)
        if saved:
            (job.dir / "originals.json").write_text(json.dumps(saved))
    except Exception:
        job.note("I could not back up the original files. Generation continues.")
    job.set("extract")
    sheets = [f for f in inp.files if f.ext in data.SHEET_EXT]
    content = extract([f for f in inp.files if f.ext not in data.SHEET_EXT])
    workbook, notes = data.load(sheets) if opt.product == "report" else (data.Workbook(), [])
    if opt.product != "report":            # in Motion un CSV è solo testo che descrive il processo
        content.blocks += extract([Upload(f.name.rsplit(".", 1)[0] + ".txt", f.data) for f in sheets if f.ext in (".csv", ".tsv")]).blocks
    for n in (*content.notes, *notes):
        job.note(n)
    if not content.blocks and not workbook:
        raise llm.ModelError("I could not find any readable content in the files you uploaded.")
    if workbook:
        _save_data(job, sheets)

    job.set("design")
    theme, brand = _style(job, inp)
    brand.save(job.dir / "brand")
    (job.dir / "theme.json").write_text(theme.model_dump_json(indent=2))

    if opt.product == "motion":
        _run_motion(job, content.blocks, theme, opt, brand)
    else:
        _run_report(job, content.blocks, workbook or None, theme, opt, brand)


def _publish(job: Job, story: Story, theme: Theme, opt: Options, brand: Brand) -> str:
    html = _render(story, theme, opt, brand)
    job.result.write_text(html, encoding="utf-8")
    (job.dir / "video.json").unlink(missing_ok=True)      # il video registrato prima non vale più
    (job.dir / "motion.mp4").unlink(missing_ok=True)
    store.set_title(job.id, story.title)
    return html


def _fast_story(plan: FastPlan) -> Story:
    """La storia di un'animazione veloce: la scena porta la specifica e il codice composto da quella."""
    st = plan.spec.stations
    brief = (f"Parametric journey scene ({plan.spec.shape}). The {plan.spec.hero.kind} '{plan.spec.hero.label}' travels through "
             + ", ".join(x.label for x in st) + ". " + " ".join(f"{i + 1}. {x.title}." for i, x in enumerate(plan.steps)))
    scene = Scene(brief=brief.ljust(80, " "), alt=plan.alt, steps=plan.steps, spec=plan.spec, code=templates_scene.compose(plan.spec))
    return Story(lang=plan.lang, title=plan.title, hero=Hero(title=plan.title, lead=plan.lead),
                 sections=[Section(id="scena", nav="Scena", title=plan.title, blocks=[SceneBlock(type="scene", scene=scene)])])


def _fast_plan(story: Story) -> FastPlan | None:
    sc = next(iter(scenes.all_scenes(story)), None)
    if not sc or not sc.spec:
        return None
    return FastPlan(lang=story.lang, title=story.title, lead=story.hero.lead, alt=sc.alt, steps=sc.steps, spec=sc.spec)


def _fast_ok(story: Story, theme: Theme) -> bool:
    """Prova nel browser la scena composta: se non parte si torna alla scrittura su misura."""
    sc = scenes.all_scenes(story)[0]
    try:
        res = browser.check_scenes({"sc": render_scenes([("sc", sc.code, sc.alt)], theme)}, frames=(0.6,), simulate=12).get("sc") or {}
    except browser.BrowserUnavailable:
        return True
    rep = res.get("report") or {}
    return bool(res.get("ready")) and not res.get("errors") and rep.get("stepsTotal") == len(sc.steps)


def _doc_story(doc: MotionDoc) -> Story:
    """La storia di un'animazione composta: la scena porta la sua descrizione e il codice composto da quella."""
    brief = (f"Composed scene on a free floor plan. Zones: " + ", ".join(z.label for z in doc.plan.zones) + ". "
             + " ".join(f"{i + 1}. {x.title}." for i, x in enumerate(doc.steps)))
    scene = Scene(brief=brief.ljust(80, " ")[:3400], alt=doc.alt, steps=doc.steps, plan=doc.plan, code=templates_scene.compose_plan(doc.plan))
    return Story(lang=doc.lang, title=doc.title, hero=Hero(title=doc.title, lead=doc.lead),
                 sections=[Section(id="scena", nav="Scena", title=doc.title, blocks=[SceneBlock(type="scene", scene=scene)])])


def _story_doc(story: Story) -> MotionDoc | None:
    sc = next(iter(scenes.all_scenes(story)), None)
    if not sc or not sc.plan:
        return None
    return MotionDoc(lang=story.lang, title=story.title, lead=story.hero.lead, alt=sc.alt, steps=sc.steps, plan=sc.plan)


def _run_motion_fast(job: Job, blocks: list[dict], theme: Theme, opt: Options, brand: Brand) -> bool:
    job.set("story", "Understanding the process and drawing the floor plan")
    try:
        story = _doc_story(staging.build(blocks, opt, on_status=lambda m: job.set("story", m)))
    except llm.ModelError as e:
        if "valid storyboard" not in str(e):
            raise
        return False
    job.set("scenes", "Building the animation")
    if not _fast_ok(story, theme):
        return False
    _save(job, story, 0)
    job.set("render", "Putting the animation together")
    _publish(job, story, theme, opt, brand)
    job.say("assistant", "Your animation is ready. Download it as an MP4 video for PowerPoint, or tell me what to change: a step, a label, the colours.")
    job.set("done", size=job.result.stat().st_size, title=story.title)
    return True


def _run_motion(job: Job, blocks: list[dict], theme: Theme, opt: Options, brand: Brand) -> None:
    if opt.craft == "fast" and _run_motion_fast(job, blocks, theme, opt, brand):
        return
    job.set("story", "Understanding the process and planning the animation")
    plan = llm.motion_plan(blocks, theme, opt)
    story = Story(lang=plan.lang, title=plan.title, hero=Hero(title=plan.title, lead=plan.lead),
                  sections=[Section(id="scena", nav="Scena", title=plan.title, blocks=[SceneBlock(type="scene", scene=plan.scene)])])
    _save(job, story, 0)
    job.set("scenes", "Drawing the animation")
    notes = scenes.build(story, theme, on_status=lambda m: job.set("scenes", m), **MOTION_BUILD())
    if not story.sections[0].blocks[0].scene.code:
        raise llm.ModelError("The animation did not pass the check. Try again, maybe with a simpler description of the process.")
    for n in notes:
        job.note(n)
    _save(job, story, 0)
    job.set("render", "Putting the animation together")
    _publish(job, story, theme, opt, brand)
    job.say("assistant", "Your animation is ready. Download it as an MP4 video for PowerPoint, or tell me what to change: a step, a label, the colours.")
    job.set("done", size=job.result.stat().st_size, title=story.title)


def _plain(raw: dict) -> dict:
    """Nei report i titoli non hanno parole evidenziate né sopratitoli: l'enfasi sono i numeri.
    Il modello a volte li mette lo stesso, quindi si tolgono qui (sul JSON, anche quello con i riferimenti)."""
    out = dict(raw)
    def clean(node: dict) -> dict:
        node = {k: v for k, v in node.items() if k != "eyebrow"}
        if isinstance(node.get("title"), str):
            node["title"] = node["title"].replace("*", "")
        return node
    if isinstance(out.get("hero"), dict):
        out["hero"] = clean(out["hero"])
    out["sections"] = [clean(x) if isinstance(x, dict) else x for x in out.get("sections") or []]
    return out


def _plain_story(story: Story, template: dict | None) -> tuple[Story, dict | None]:
    fixed = Story.model_validate(_plain(story.model_dump(by_alias=True, exclude_none=True)))
    return fixed, _plain(template) if template else None


def _run_report(job: Job, blocks: list[dict], workbook: data.Workbook | None, theme: Theme, opt: Options, brand: Brand) -> None:
    job.set("story", "Reading the numbers and writing the story")
    story, template = llm.storyboard(blocks, theme, opt, on_retry=lambda m: job.set("story", m), workbook=workbook)
    story, template = _plain_story(story, template)
    _set_template(job, template)
    _save(job, story, 0)

    if any(not s.code for s in scenes.all_scenes(story)):
        job.set("scenes")
        for n in scenes.build(story, theme, on_status=lambda m: job.set("scenes", m)):
            job.note(n)
        _save(job, story, 0)

    job.set("render")
    html = _publish(job, story, theme, opt, brand)      # da qui la dashboard si vede già: la revisione la rifinisce

    for rnd in range(1, REVIEW_ROUNDS + 1):
        spent = usage.current.get()
        if rnd > 1 and spent and spent.cost > BUDGET:
            job.note(f"Skipped the second review round: cost already at ${spent.cost:.2f}.")
            break
        job.set("review", "Polishing it on screen" if rnd == 1 else f"Polishing again (round {rnd})")
        try:
            ids = ["top"] + [s.id for s in story.sections] + ["fine"]
            shots = [(sid, browser.shrink(png)) for sid, png in browser.section_shots(html, ids)]
        except browser.BrowserUnavailable as e:
            job.note(f"Skipped the visual check: {e}")
            break
        fixed = llm.review(story, shots, template=template, workbook=workbook)
        if fixed is None:
            break
        fixed_story, template = _plain_story(*fixed)
        _set_template(job, template)
        scenes.carry_code(story, fixed_story, keep_place=True)
        scenes.build(fixed_story, theme, on_status=lambda m: job.set("review", m))
        story = fixed_story
        _save(job, story, rnd)
        html = _publish(job, story, theme, opt, brand)

    bound = " The numbers stay linked to the cells in your sheet, so you can update it with next month's file without generating it again." if template else ""
    job.say("assistant", "Your report is ready." + bound + " Tell me what to change: a title, a chart, a section, the tone.")
    job.set("done", size=job.result.stat().st_size, title=story.title)


def _render(story: Story, theme: Theme, opt: Options, brand) -> str:
    if opt.product == "motion":
        return render_motion(story, theme, motion=opt.motion, logo=brand.logo, custom_fonts=brand.custom_fonts)
    return render(story, theme, motion=opt.motion, nav=opt.nav, logo=brand.logo, custom_fonts=brand.custom_fonts)


def _state(job: Job) -> tuple[Story, Theme, Options, Brand]:
    path = _story_path(job)
    if path is None or not (job.dir / "theme.json").exists() or not (job.dir / "options.json").exists():
        raise llm.ModelError("There is nothing to edit yet.")
    return (Story.model_validate_json(path.read_text(encoding="utf-8")),
            Theme.model_validate_json((job.dir / "theme.json").read_text(encoding="utf-8")),
            Options.model_validate_json((job.dir / "options.json").read_text(encoding="utf-8")),
            Brand.load(job.dir / "brand"))


def revise(job: Job, instruction: str) -> None:
    """Applica una modifica chiesta in chat e reimpagina, senza rifare l'estrazione."""
    usage.current.set(_meter(job))
    try:
        story, theme, opt, brand = _state(job)
        job.set("story", "Applying your change")
        doc = _story_doc(story) if opt.product == "motion" else None
        if doc:
            de = llm.motion_doc_edit(doc, instruction)
            de.doc.plan = templates_scene.tidy(de.doc.plan)
            fresh = _doc_story(de.doc)
            if de.accent:
                theme.colors = theme.colors.model_copy(update={"accent": de.accent})
            if de.mode:
                theme.mode = de.mode
            if not _fast_ok(fresh, theme):
                raise llm.ModelError("The new animation did not pass the check, so I kept the previous one.")
            (job.dir / "theme.json").write_text(theme.model_dump_json(indent=2))
            _save(job, fresh, len(list(job.dir.glob("story.v*.json"))))
            job.set("render", "Laying it out again")
            _publish(job, fresh, theme, opt, brand)
            job.say("assistant", de.note)
            job.set("done", size=job.result.stat().st_size, title=fresh.title)
            return
        plan = _fast_plan(story) if opt.product == "motion" else None
        if plan:
            fe = llm.motion_fast_edit(plan, instruction)
            if not fe.custom:
                fresh = _fast_story(fe.plan)
                if fe.accent:
                    theme.colors = theme.colors.model_copy(update={"accent": fe.accent})
                if fe.mode:
                    theme.mode = fe.mode
                if not _fast_ok(fresh, theme):
                    raise llm.ModelError("The new animation did not pass the check, so I kept the previous one.")
                (job.dir / "theme.json").write_text(theme.model_dump_json(indent=2))
                _save(job, fresh, len(list(job.dir.glob("story.v*.json"))))
                job.set("render", "Laying it out again")
                _publish(job, fresh, theme, opt, brand)
                job.say("assistant", fe.note)
                job.set("done", size=job.result.stat().st_size, title=fresh.title)
                return
            # la richiesta esce dallo schema: la scena si ridisegna su misura, partendo da com'è ora
            fresh = story.model_copy(deep=True)
            sc = scenes.all_scenes(fresh)[0]
            sc.spec, sc.code = None, None
            sc.brief = ("Redraw this scene as a bespoke one. It is currently a simple journey scene described by this plan:\n"
                        + plan.model_dump_json(exclude_none=True)[:2600] + "\nKeep its content and steps, and apply this request from the user: " + instruction[:500])
            job.set("scenes", "Redrawing the animation from scratch")
            scenes.build(fresh, theme, on_status=lambda m: job.set("scenes", m), **MOTION_BUILD())
            if not sc.code:
                raise llm.ModelError("The new animation did not pass the check, so I kept the previous one.")
            _save(job, fresh, len(list(job.dir.glob("story.v*.json"))))
            job.set("render", "Laying it out again")
            _publish(job, fresh, theme, opt, brand)
            job.say("assistant", "This change needed a scene drawn from scratch, so I redrew the whole animation around your request.")
            job.set("done", size=job.result.stat().st_size, title=fresh.title)
            return
        edit, template = llm.apply_edit(story, theme, instruction, template=_template(job), workbook=_load_data(job))
        scenes.carry_code(story, edit.story)
        if any(s.code is None for s in scenes.all_scenes(edit.story)):
            job.set("scenes", "Redrawing the animation" if opt.product == "motion" else "Redrawing the scenes that changed")
            scenes.build(edit.story, edit.theme, on_status=lambda m: job.set("scenes", m),
                         **(MOTION_BUILD() if opt.product == "motion" else {}))
        if opt.product == "motion" and not any(s.code for s in scenes.all_scenes(edit.story)):
            raise llm.ModelError("The new animation did not pass the check, so I kept the previous one.")
        _set_template(job, template)
        (job.dir / "theme.json").write_text(edit.theme.model_dump_json(indent=2))
        _save(job, edit.story, len(list(job.dir.glob("story.v*.json"))))
        job.set("render", "Laying it out again")
        _publish(job, edit.story, edit.theme, opt, brand)
        job.say("assistant", edit.note)
        job.set("done", size=job.result.stat().st_size, title=edit.story.title)
    except llm.ModelError as e:
        job.say("assistant", str(e))
        job.set("done", "Ready")
    except Exception:
        (job.dir / "error.log").write_text(traceback.format_exc())
        job.say("assistant", "I could not apply the change. The previous version is still here.")
        job.set("done", "Ready")


def refresh(job: Job, files: list[Upload]) -> None:
    """Report con dati nuovi: stessi riferimenti, valori riletti dal nuovo file. Nessuna chiamata al modello."""
    try:
        story, theme, opt, brand = _state(job)
        template = _template(job)
        if not template:
            raise data.UserRefError("This report is not linked to a data sheet. Its numbers come from the document.")
        job.set("render", "Reading the numbers from the new file")
        workbook, notes = data.load(files)
        if not workbook:
            raise data.UserRefError("I could not find any readable tables in the file (" + "; ".join(notes) + ")." if notes else "I could not find any readable tables in the file.")
        fresh = Story.model_validate(data.resolve(template, workbook, str(template.get("lang") or story.lang)))
        scenes.carry_code(story, fresh, keep_place=True)
        _save_data(job, files)
        _save(job, fresh, len(list(job.dir.glob("story.v*.json"))))
        _publish(job, fresh, theme, opt, brand)
        job.say("assistant", "I updated the numbers from the new file. Structure, charts and style are the same. "
                "The wording has not changed, so reread the titles and tell me if any conclusion no longer holds.")
        job.set("done", size=job.result.stat().st_size, title=fresh.title)
    except (data.RefError, ValueError) as e:
        msg = data.explain(e) if isinstance(e, data.RefError) else "The new file does not have the same structure as the original."
        job.say("assistant", "I did not update the numbers. " + msg + " The previous report is still here.")
        job.set("done", "Ready")
    except Exception:
        (job.dir / "error.log").write_text(traceback.format_exc())
        job.say("assistant", "I could not read the new numbers. The previous report is still here.")
        job.set("done", "Ready")


def video_status(job: Job) -> dict:
    p = job.dir / "video.json"
    with _io:
        try:
            return json.loads(p.read_text()) if p.exists() else {"state": "none"}
        except ValueError:          # letto mentre veniva riscritto
            return {"state": "working", "progress": 0}


def export_video(job: Job) -> None:
    """Registra l'MP4 della scena di Motion (in un thread del pool)."""
    def write(st: dict) -> None:
        with _io:
            (job.dir / "video.json").write_text(json.dumps({**st, "at": time.time()}))

    try:
        story, theme, opt, brand = _state(job)
        if opt.product != "motion":
            raise video.VideoError("Only Motion animations can be exported as video.")
        html = render_motion(story, theme, motion="full", logo=brand.logo, custom_fonts=brand.custom_fonts)
        write({"state": "working", "progress": 0})
        tmp = job.dir / "motion.tmp.mp4"
        info = video.render_mp4(html, tmp, on_progress=lambda u: write({"state": "working", "progress": round(u, 2)}))
        tmp.replace(job.dir / "motion.mp4")
        write({"state": "done", "progress": 1, **info})
    except (video.VideoError, browser.BrowserUnavailable, llm.ModelError) as e:
        write({"state": "error", "error": str(e)})
    except Exception:
        (job.dir / "error.log").write_text(traceback.format_exc())
        write({"state": "error", "error": "The video recording was interrupted. Try again."})


def _story_path(job: Job) -> Path | None:
    current = job.dir / "story.json"
    if current.exists():
        return current
    versions = sorted(job.dir.glob("story.v*.json"))
    return versions[-1] if versions else None


def _combine_usage(base: dict | None, snap: dict) -> dict:
    if not base:
        return snap
    keys = ("calls", "input_tokens", "output_tokens", "cache_write_tokens", "cache_read_tokens", "total_tokens")
    out = {k: int(base.get(k, 0)) + int(snap.get(k, 0)) for k in keys}
    out["cost_usd"] = round(float(base.get("cost_usd", 0)) + float(snap.get("cost_usd", 0)), 4)
    out["cost_complete"] = bool(base.get("cost_complete", True) and snap.get("cost_complete", True))
    models: dict[str, dict] = {}
    for src in (base.get("by_model") or {}, snap.get("by_model") or {}):
        for name, part in src.items():
            acc = models.setdefault(name, {"input": 0, "output": 0, "cache_write": 0, "cache_read": 0, "cost_usd": 0.0})
            for k in ("input", "output", "cache_write", "cache_read"):
                acc[k] += part.get(k, 0)
            acc["cost_usd"] = round(acc["cost_usd"] + float(part.get("cost_usd", 0)), 4)
    out["by_model"] = models
    return out


def _save(job: Job, story: Story, version: int) -> None:
    payload = story.model_dump_json(by_alias=True, exclude_none=True, indent=2)
    (job.dir / f"story.v{version}.json").write_text(payload)
    (job.dir / "story.json").write_text(payload)
