"""API HTTP del worker: account, generazione delle dashboard e pubblicazione con link (e PIN)."""

from __future__ import annotations

from dotenv import load_dotenv

load_dotenv()

import base64
import hmac
import json
import os
import re
import secrets
import threading
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from jinja2 import Environment, FileSystemLoader, select_autoescape
from pydantic import BaseModel

from . import data, kits, presets, store, templates_scene
from .extract import Upload
from .pipeline import Job, JobInput, export_video, refresh, revise, run, video_status
from .render import render, render_motion
from .spec import Hero, Options, Scene, SceneBlock, SceneStep, Section, Story, Theme

MAX_UPLOAD = 200 * 1024 * 1024
PART_MAX = 6 * 1024 * 1024
STAGING = store.ROOT / "uploads"
EXAMPLES = Path(__file__).resolve().parents[3] / "examples"
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
SESSION_COOKIE = "unfold_session"
SECURE_COOKIES = os.environ.get("UNFOLD_SECURE_COOKIES", "0") == "1"   # "1" in produzione (https)

app = FastAPI(title="Unfold worker")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("UNFOLD_CORS", "http://localhost:3000,http://localhost:3002").split(","),
    allow_methods=["*"], allow_headers=["*"], allow_credentials=True,
)
pool = ThreadPoolExecutor(max_workers=int(os.environ.get("UNFOLD_WORKERS", "2")))
# I video hanno una corsia loro: registrarne uno dura poco e non deve aspettare dietro alle generazioni.
video_pool = ThreadPoolExecutor(max_workers=int(os.environ.get("UNFOLD_VIDEO_WORKERS", "1")))
_busy: set[str] = set()
_busy_lock = threading.Lock()
_upload_lock = threading.Lock()
pages = Environment(loader=FileSystemLoader(Path(__file__).parent / "templates"), autoescape=select_autoescape(["html", "j2"]))


# ---------------------------------------------------------------- account
def current_user(request: Request):
    user = store.session_user(request.cookies.get(SESSION_COOKIE))
    if not user:
        raise HTTPException(401, "Sign in to continue")
    return user


def paywall_on() -> bool:
    return bool(os.environ.get("UNFOLD_ACTIVATION_CODE"))


def active_user(user=Depends(current_user)):
    """Tutto ciò che crea o mostra dashboard richiede un account attivato con il codice."""
    if paywall_on() and not user["active"]:
        raise HTTPException(403, "Your account is not active yet. Enter your activation code.")
    return user


def _start_session(resp: Response, user_id: int) -> None:
    resp.set_cookie(SESSION_COOKIE, store.new_session(user_id), max_age=store.SESSION_DAYS * 86400,
                    httponly=True, samesite="lax", secure=SECURE_COOKIES, path="/")


class Credentials(BaseModel):
    email: str
    password: str
    name: str | None = None


@app.post("/api/auth/signup")
def signup(body: Credentials, resp: Response):
    try:
        uid = store.create_user(body.email, body.password, body.name)
    except store.AuthError as e:
        raise HTTPException(400, str(e))
    _start_session(resp, uid)
    return {"ok": True}


@app.post("/api/auth/login")
def login(body: Credentials, resp: Response):
    user = store.authenticate(body.email, body.password)
    if not user:
        time.sleep(0.4)
        raise HTTPException(401, "Wrong email or password")
    _start_session(resp, user["id"])
    return {"ok": True}


@app.post("/api/auth/logout")
def logout(request: Request, resp: Response):
    store.end_session(request.cookies.get(SESSION_COOKIE))
    resp.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@app.get("/api/auth/me")
def me(request: Request):
    user = store.session_user(request.cookies.get(SESSION_COOKIE))
    if not user:
        return {"user": None}
    return {"user": {"email": user["email"], "name": user["name"], "active": bool(user["active"]) or not paywall_on()}}


@app.get("/api/auth/options")
def auth_options():
    return {"google": bool(GOOGLE_ID and GOOGLE_SECRET)}


class ActivationIn(BaseModel):
    code: str


_activation_tries: dict[int, list[float]] = defaultdict(list)


@app.post("/api/auth/activate")
def activate(body: ActivationIn, user=Depends(current_user)):
    code = os.environ.get("UNFOLD_ACTIVATION_CODE", "")
    if not code or user["active"]:
        return {"ok": True}
    now = time.time()
    tries = _activation_tries[user["id"]] = [t for t in _activation_tries[user["id"]] if now - t < 600]
    if len(tries) >= 8:
        raise HTTPException(429, "Too many attempts. Try again in a few minutes.")
    if not hmac.compare_digest(body.code.strip().encode(), code.encode()):
        tries.append(now)
        time.sleep(0.4)
        raise HTTPException(400, "That code is not valid.")
    _activation_tries.pop(user["id"], None)
    store.activate(user["id"])
    return {"ok": True}


# ---------------------------------------------------------------- accesso con Google (OAuth 2.0, flusso con codice)
GOOGLE_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
GOOGLE_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")
PUBLIC_URL = os.environ.get("UNFOLD_PUBLIC_URL", "http://localhost:3000").rstrip("/")
GOOGLE_STATE = "unfold_g_state"


def _safe_next(n: str | None) -> str:
    return n if n and n.startswith("/") and not n.startswith("//") else "/app"


@app.get("/api/auth/google")
def google_start(next: str | None = None):
    if not (GOOGLE_ID and GOOGLE_SECRET):
        raise HTTPException(404, "Google sign-in is not set up")
    state = secrets.token_urlsafe(24)
    q = urllib.parse.urlencode({
        "client_id": GOOGLE_ID, "redirect_uri": f"{PUBLIC_URL}/api/auth/google/callback", "response_type": "code",
        "scope": "openid email profile", "state": state, "prompt": "select_account",
    })
    resp = RedirectResponse(f"https://accounts.google.com/o/oauth2/v2/auth?{q}", status_code=302)
    resp.set_cookie(GOOGLE_STATE, json.dumps({"s": state, "n": _safe_next(next)}), max_age=600,
                    httponly=True, samesite="lax", secure=SECURE_COOKIES, path="/api/auth/google")
    return resp


def _google_identity(code: str) -> dict:
    data = urllib.parse.urlencode({
        "code": code, "client_id": GOOGLE_ID, "client_secret": GOOGLE_SECRET,
        "redirect_uri": f"{PUBLIC_URL}/api/auth/google/callback", "grant_type": "authorization_code",
    }).encode()
    req = urllib.request.Request("https://oauth2.googleapis.com/token", data=data, method="POST",
                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=15) as res:
        token = json.load(res)
    # l'id_token arriva direttamente da Google su TLS in cambio del codice: basta leggerne i campi e controllarli
    payload = token["id_token"].split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    if claims.get("aud") != GOOGLE_ID or claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise ValueError("token non valido")
    if claims.get("exp", 0) < time.time() or not claims.get("email") or not claims.get("email_verified"):
        raise ValueError("email non verificata")
    return claims


@app.get("/api/auth/google/callback")
def google_callback(request: Request, code: str | None = None, state: str | None = None, error: str | None = None):
    try:
        saved = json.loads(request.cookies.get(GOOGLE_STATE) or "{}")
    except ValueError:
        saved = {}
    fail = RedirectResponse("/login?error=google", status_code=302)
    fail.delete_cookie(GOOGLE_STATE, path="/api/auth/google")
    if error or not code or not state or not saved.get("s") or not hmac.compare_digest(state, saved["s"]):
        return fail
    try:
        claims = _google_identity(code)
        uid = store.google_user(claims["email"], claims.get("name"))
    except Exception:
        return fail
    resp = RedirectResponse(_safe_next(saved.get("n")), status_code=302)
    resp.delete_cookie(GOOGLE_STATE, path="/api/auth/google")
    _start_session(resp, uid)
    return resp


# ---------------------------------------------------------------- generazione
async def _read(f: UploadFile | None) -> Upload | None:
    if not f or not f.filename:
        return None
    data = await f.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, f"{f.filename} is over 200 MB")
    return Upload(f.filename, data, f.content_type or "")


def _submit(job_id: str, fn, *args) -> None:
    def wrapped() -> None:
        try:
            fn(*args)
        finally:
            with _busy_lock:
                _busy.discard(job_id)

    pool.submit(wrapped)


def _start(job_id: str, fn, *args) -> bool:
    with _busy_lock:
        if job_id in _busy:
            return False
        _busy.add(job_id)
    _submit(job_id, fn, *args)
    return True


def _staging_dir(user_id: int, upload_id: str) -> Path:
    if not re.fullmatch(r"[0-9a-f]{32}", upload_id):
        raise HTTPException(400, "Invalid upload")
    return STAGING / str(user_id) / upload_id


def _peek_upload(user_id: int, upload_id: str) -> Upload | None:
    """Legge un file già caricato senza toglierlo dall'area di attesa (servirà ancora alla creazione)."""
    folder = _staging_dir(user_id, upload_id)
    try:
        meta = json.loads((folder / "meta.json").read_text())
    except (OSError, ValueError):
        return None
    if meta.get("received") != meta.get("total"):
        return None
    data_ = b"".join(p.read_bytes() for p in sorted(folder.glob("part-*")))
    return Upload(str(meta.get("name") or "file"), data_, str(meta.get("type") or ""))


@app.post("/api/language")
async def suggest_language(request: Request, user=Depends(active_user)):
    """Lingua del contenuto (testo scritto e file già caricati), da proporre nella schermata di creazione."""
    import asyncio

    from . import lang
    form = await request.form()
    files = [f for f in (_peek_upload(user["id"], i.strip()) for i in form.getlist("file_ids") if isinstance(i, str) and i.strip()) if f]
    files = [f for f in files if len(f.data) <= 30 * 1024 * 1024][:6]
    text = str(form.get("text") or "")[:40000]
    try:
        found = await asyncio.to_thread(lang.of_files, files, text)
    except Exception:
        found = None
    return {"suggested": found}


def _take_upload(user_id: int, upload_id: str) -> Upload:
    folder = _staging_dir(user_id, upload_id)
    meta_path = folder / "meta.json"
    if not meta_path.exists():
        raise HTTPException(400, "A file did not upload completely. Upload it again.")
    meta = json.loads(meta_path.read_text())
    parts = sorted(folder.glob("part-*"))
    data = b"".join(p.read_bytes() for p in parts)
    if meta.get("received") != meta.get("total") or len(data) != meta.get("total"):
        raise HTTPException(400, f"{meta.get('name') or 'A file'} did not upload completely. Upload it again.")
    for p in parts:
        p.unlink(missing_ok=True)
    meta_path.unlink(missing_ok=True)
    try:
        folder.rmdir()
    except OSError:
        pass
    return Upload(str(meta.get("name") or "file"), data, str(meta.get("type") or ""))


@app.post("/api/uploads")
async def upload_part(request: Request, user=Depends(active_user)):
    """Un pezzo di file. Cloud Run rifiuta i body sopra i 32 MB, quindi il browser spezza i file grossi."""
    from urllib.parse import unquote

    body = await request.body()
    if len(body) > PART_MAX:
        raise HTTPException(413, "The file chunk is too large")
    try:
        total = int(request.headers.get("x-upload-total") or "")
        offset = int(request.headers.get("x-upload-offset") or "")
    except ValueError:
        raise HTTPException(400, "Invalid upload")
    if total > MAX_UPLOAD:
        raise HTTPException(413, "The file is over 200 MB")
    if total < 0 or offset < 0 or offset > total or offset + len(body) > total:
        raise HTTPException(400, "Invalid upload")
    name = Path(unquote(request.headers.get("x-upload-name") or "file")).name
    if not name or name in (".", ".."):
        name = "file"
    mime = (request.headers.get("x-upload-type") or "application/octet-stream")[:200]
    upload_id = request.headers.get("x-upload-id") or ""

    with _upload_lock:
        if upload_id:
            folder = _staging_dir(user["id"], upload_id)
            meta_path = folder / "meta.json"
            if not meta_path.exists():
                raise HTTPException(400, "Invalid upload")
            meta = json.loads(meta_path.read_text())
            if offset != meta.get("received"):
                raise HTTPException(409, "The upload was interrupted. Try again.")
        else:
            if offset != 0:
                raise HTTPException(400, "Invalid upload")
            upload_id = secrets.token_hex(16)
            folder = _staging_dir(user["id"], upload_id)
            folder.mkdir(parents=True, exist_ok=False)
            meta = {"name": name, "type": mime, "total": total, "received": 0}
        # un file per pezzo (niente append): la cartella può stare su Cloud Storage, condivisa tra le istanze
        (folder / f"part-{offset:012d}").write_bytes(body)
        meta["received"] = offset + len(body)
        (folder / "meta.json").write_text(json.dumps(meta))
    return {"id": upload_id, "received": meta["received"], "done": meta["received"] == total}


@app.post("/api/jobs")
async def create_job(request: Request, user=Depends(active_user)):
    # Il form si legge a mano: i campi file assenti (logo, font, riferimenti) non devono diventare un 422.
    form = await request.form()
    try:
        opt = Options.model_validate_json(str(form.get("options") or "{}"))
        raw = json.loads(str(form.get("colors") or "{}"))
        col = {k: v for k, v in raw.items() if k in ("accent", "deep", "surface") and isinstance(v, str) and HEX.match(v)}
    except Exception:
        raise HTTPException(400, "Invalid options")
    pin = str(form.get("pin") or "")
    if pin and not store.PIN.match(pin):
        raise HTTPException(400, "The PIN must be 4 to 8 digits")

    async def many(key: str) -> list[Upload]:
        out = []
        for item in form.getlist(key):
            if isinstance(item, str):
                continue
            upload = await _read(item)
            if upload:
                out.append(upload)
        return out

    def staged(key: str) -> list[Upload]:
        out = []
        for item in form.getlist(key):
            if isinstance(item, str) and item.strip():
                out.append(_take_upload(user["id"], item.strip()))
        return out

    ups = await many("files")
    ups += staged("file_ids")
    text = str(form.get("text") or "").strip()
    if text:
        if len(text) > 40000:
            raise HTTPException(400, "The description is too long. The limit is 40,000 characters.")
        ups.append(Upload("description.txt", text.encode("utf-8"), "text/plain"))
    if not ups:
        raise HTTPException(400, "Describe the process or upload at least one file" if opt.product == "motion" else "Upload at least one file with your content")
    if opt.kit and not kits.load(user["id"], opt.kit):
        opt.kit = None
    logos, templates = await many("logo"), await many("template")
    logos += staged("logo_id")
    templates += staged("template_id")
    inp = JobInput(
        files=ups, logo=logos[0] if logos else None, template=templates[0] if templates else None,
        fonts=[*await many("fonts"), *staged("font_ids")], refs=[*await many("refs"), *staged("ref_ids")],
        ref_urls=[u.strip() for u in str(form.get("ref_urls") or "").splitlines() if u.strip().startswith(("http://", "https://"))],
        options=opt, colors=col, user_id=user["id"],
    )
    job = Job()
    job.set("queued", "Queued")
    job.say("assistant", "I've read the process. I'm turning it into an animation. It will appear in the centre, then you can download it as a video."
            if opt.product == "motion" else
            "I've got your files. I'm turning them into a report. It will appear in the centre, and you can ask me for changes here.")
    slug = store.create_dashboard(user["id"], job.id, pin or None)
    _start(job.id, run, job, inp)
    return {"id": job.id, "slug": slug}


STALE = 45 * 60


def _status(job: Job) -> dict:
    """Stato del job; se nessuno lo aggiorna da molto (istanza riavviata a metà) lo dà per interrotto."""
    st = job.status()
    with _busy_lock:
        busy = job.id in _busy
    if st.get("stage") != "done" and not st.get("error") and not busy and time.time() - float(st.get("updated") or time.time()) > STALE:
        msg = "This stopped because the server restarted. Start it again from the create page."
        st.update(error=msg, message=msg)
    return st


def _own_job(job_id: str, user) -> Job:
    if not re.fullmatch(r"[0-9a-f]{12}", job_id) or not store.by_job(user["id"], job_id):
        raise HTTPException(404)
    return Job(job_id)


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str, user=Depends(active_user)):
    job = _own_job(job_id, user)
    row = store.by_job(user["id"], job_id)
    st = _status(job)
    st["slug"] = row["slug"] if row else None
    st["has_pin"] = bool(row and row["pin"])
    st["messages"] = job.messages()
    if job.result.exists():
        st["result_at"] = job.result.stat().st_mtime
    st["product"] = _product(job)
    st["bound"] = (job.dir / "story.template.json").exists()
    if st["product"] == "motion":
        st["video"] = video_status(job)
    return st


def _product(job: Job) -> str:
    try:
        return json.loads((job.dir / "options.json").read_text()).get("product") or "report"
    except (OSError, ValueError):
        return "report"


def _ready(job: Job) -> None:
    st = job.status()
    if st.get("error") or st.get("stage") != "done" or not job.result.exists():
        raise HTTPException(409, "Wait until it's ready.")


@app.post("/api/jobs/{job_id}/data")
async def job_data(job_id: str, request: Request, user=Depends(active_user)):
    """Stesso report, numeri nuovi: rilegge le celle dal file caricato, senza chiamare il modello."""
    job = _own_job(job_id, user)
    _ready(job)
    if not (job.dir / "story.template.json").exists():
        raise HTTPException(409, "This report is not linked to a data sheet.")
    form = await request.form()
    files = [_take_upload(user["id"], i.strip()) for i in form.getlist("file_ids") if isinstance(i, str) and i.strip()]
    files = [f for f in files if f.ext in data.SHEET_EXT]
    if not files:
        raise HTTPException(400, "Upload an Excel or CSV file with the same structure as the original.")
    with _busy_lock:
        if job.id in _busy:
            raise HTTPException(409, "I'm already working on this report.")
        _busy.add(job.id)
    job.say("user", "Update the numbers with " + ", ".join(f.name for f in files))
    job.set("render", "Reading the numbers from the new file")
    _submit(job.id, refresh, job, files)
    return {"ok": True, "messages": job.messages()}


@app.post("/api/jobs/{job_id}/video")
def job_video_start(job_id: str, user=Depends(active_user)):
    job = _own_job(job_id, user)
    _ready(job)
    if _product(job) != "motion":
        raise HTTPException(400, "Only animations can be exported as video.")
    if video_status(job).get("state") == "done" and (job.dir / "motion.mp4").exists():
        return video_status(job)
    key = job.id + ":video"
    with _busy_lock:
        if key in _busy:
            return video_status(job)
        _busy.add(key)
    # lo stato si scrive prima di partire: chi chiede subito dopo deve già leggere "working"
    (job.dir / "video.json").write_text(json.dumps({"state": "working", "progress": 0, "at": time.time()}))

    def work() -> None:
        try:
            export_video(job)
        finally:
            with _busy_lock:
                _busy.discard(key)

    video_pool.submit(work)
    return {"state": "working", "progress": 0}


@app.get("/api/jobs/{job_id}/video")
def job_video(job_id: str, user=Depends(active_user)):
    job = _own_job(job_id, user)
    f = job.dir / "motion.mp4"
    if not f.exists():
        raise HTTPException(409, "The video is not ready yet")
    name = re.sub(r"[^A-Za-z0-9 _-]+", "", job.status().get("title") or "")[:60].strip() or "unfold-motion"
    return FileResponse(f, media_type="video/mp4", filename=f"{name}.mp4")


# ---------------------------------------------------------------- stili pronti e brand kit
@app.get("/api/presets")
def list_presets():
    return {"items": presets.catalogue(), "default": presets.DEFAULT}


def _kit_json(meta: dict) -> dict:
    t = meta["theme"]
    return {"id": meta["id"], "name": meta["name"], "created": meta.get("created"), "source": meta.get("source"),
            "has_logo": meta.get("has_logo", False), "has_fonts": meta.get("has_fonts", False),
            "mode": t.get("mode", "light"), "radius": t.get("radius", 4), "font_display": t.get("font_display"), "font_text": t.get("font_text"),
            "colors": {k: t["colors"].get(k) for k in ("accent", "accent2", "deep", "surface")}}


@app.get("/api/kits")
def list_kits(user=Depends(active_user)):
    return {"items": [_kit_json(m) for m in kits.listing(user["id"])]}


@app.post("/api/kits")
async def create_kit(request: Request, user=Depends(active_user)):
    """Legge logo, template e font una volta sola e salva lo stile dell'azienda."""
    form = await request.form()
    one = lambda key: next((_take_upload(user["id"], str(i).strip()) for i in form.getlist(key) if isinstance(i, str) and i.strip()), None)
    logo, template = one("logo_id"), one("template_id")
    fonts = [_take_upload(user["id"], i.strip()) for i in form.getlist("font_ids") if isinstance(i, str) and i.strip()]
    try:
        raw = json.loads(str(form.get("colors") or "{}"))
        col = {k: v for k, v in raw.items() if k in ("accent", "deep", "surface") and isinstance(v, str) and HEX.match(v)}
    except ValueError:
        col = {}
    if not (logo or template or fonts or col):
        raise HTTPException(400, "Upload a logo or a template, or pick your colours.")
    try:
        # una chiamata breve al modello: resta nel thread della richiesta, fuori dal loop asincrono
        import asyncio
        meta = await asyncio.to_thread(kits.create, user["id"], str(form.get("name") or ""), logo, template, fonts, col)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return _kit_json(meta)


class KitPatch(BaseModel):
    name: str | None = None
    colors: dict[str, str] | None = None
    mode: str | None = None
    radius: int | None = None


@app.patch("/api/kits/{kit_id}")
def update_kit(kit_id: str, body: KitPatch, user=Depends(active_user)):
    meta = kits.update(user["id"], kit_id, body.model_dump(exclude_none=True))
    if not meta:
        raise HTTPException(404)
    return _kit_json(meta)


@app.delete("/api/kits/{kit_id}")
def delete_kit(kit_id: str, user=Depends(active_user)):
    if not kits.delete(user["id"], kit_id):
        raise HTTPException(404)
    return {"ok": True}


class ChatIn(BaseModel):
    text: str


@app.post("/api/jobs/{job_id}/chat")
def job_chat(job_id: str, body: ChatIn, user=Depends(active_user)):
    job = _own_job(job_id, user)
    st = job.status()
    if st.get("error") or st.get("stage") != "done" or not job.result.exists():
        raise HTTPException(409, "Wait until it's ready, then ask for the change.")
    text = " ".join(body.text.split())
    if not text:
        raise HTTPException(400, "Tell me what you want to change.")
    if len(text) > 2000:
        raise HTTPException(400, "The message is too long. The limit is 2,000 characters.")
    with _busy_lock:
        if job.id in _busy:
            raise HTTPException(409, "I'm already applying a change.")
        _busy.add(job.id)
    try:
        job.say("user", text)
        job.set("story", "Applying your change")
    except Exception:
        with _busy_lock:
            _busy.discard(job.id)
        raise
    _submit(job.id, revise, job, text)
    return {"ok": True, "messages": job.messages()}


@app.get("/api/jobs/{job_id}/result", response_class=HTMLResponse)
def job_result(job_id: str, user=Depends(active_user)):
    job = _own_job(job_id, user)
    if not job.result.exists():
        raise HTTPException(409, "Not ready yet")
    return HTMLResponse(job.result.read_text(encoding="utf-8"), headers={"Cache-Control": "no-store"})


@app.get("/api/jobs/{job_id}/download")
def job_download(job_id: str, user=Depends(active_user)):
    job = _own_job(job_id, user)
    if not job.result.exists():
        raise HTTPException(409, "Not ready yet")
    return FileResponse(job.result, media_type="text/html", filename="dashboard.html")


# ---------------------------------------------------------------- le mie dashboard
def _dash_json(row) -> dict:
    st = _status(Job(row["job_id"]))
    return {
        "id": row["id"], "job_id": row["job_id"], "slug": row["slug"],
        "title": row["title"] or st.get("title") or "In progress",
        "has_pin": bool(row["pin"]), "created": row["created"], "updated": row["updated"],
        "stage": st.get("stage"), "message": st.get("message"), "error": st.get("error"),
        "usage": st.get("usage"), "product": _product(Job(row["job_id"])),
        "ready": (Job(row["job_id"]).result.exists()),
    }


@app.get("/api/dashboards")
def my_dashboards(user=Depends(active_user)):
    return {"items": [_dash_json(r) for r in store.list_dashboards(user["id"])]}


class DashboardPatch(BaseModel):
    pin: str | None = None
    remove_pin: bool = False
    title: str | None = None


@app.patch("/api/dashboards/{dash_id}")
def update_dashboard(dash_id: int, body: DashboardPatch, user=Depends(active_user)):
    row = store.owned(user["id"], dash_id)
    if not row:
        raise HTTPException(404)
    if body.remove_pin:
        store.set_pin(dash_id, None)
    elif body.pin is not None:
        if not store.PIN.match(body.pin):
            raise HTTPException(400, "The PIN must be 4 to 8 digits")
        store.set_pin(dash_id, body.pin)
    if body.title:
        store.rename(dash_id, body.title)
    return _dash_json(store.owned(user["id"], dash_id))


@app.delete("/api/dashboards/{dash_id}")
def delete_dashboard(dash_id: int, user=Depends(active_user)):
    if not store.owned(user["id"], dash_id):
        raise HTTPException(404)
    store.delete_dashboard(dash_id)
    return {"ok": True}


# ---------------------------------------------------------------- link pubblico /d/<slug>
PUBLIC_HEADERS = {
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
}
_attempts: dict[str, list[float]] = defaultdict(list)
MAX_ATTEMPTS, WINDOW = 8, 600


def _public(slug: str):
    row = store.by_slug(slug)
    if not row:
        raise HTTPException(404, "Page not found")
    return row


def _pin_page(error: str | None = None, status: int = 200) -> HTMLResponse:
    return HTMLResponse(pages.get_template("pin.html.j2").render(error=error), status_code=status, headers=PUBLIC_HEADERS)


@app.get("/d/{slug}", response_class=HTMLResponse)
def public_dashboard(slug: str, request: Request):
    row = _public(slug)
    if row["pin"] and request.cookies.get(f"u_{slug}") != store.unlock_token(slug, row["pin"]):
        return _pin_page()
    job = Job(row["job_id"])
    if not job.result.exists():
        return HTMLResponse("<!doctype html><meta charset=utf-8><meta name=robots content=noindex><title>In progress</title>"
                            "<body style='font-family:system-ui;display:grid;place-items:center;min-height:100vh;color:#5F6B76'>"
                            "This page is still being prepared. Try again in a few minutes.", headers=PUBLIC_HEADERS)
    return HTMLResponse(job.result.read_text(encoding="utf-8"), headers=PUBLIC_HEADERS)


@app.post("/d/{slug}")
def unlock_dashboard(slug: str, request: Request, pin: str = Form("")):
    row = _public(slug)
    if not row["pin"]:
        return RedirectResponse(f"/d/{slug}", status_code=303)
    who = f"{slug}:{request.headers.get('x-forwarded-for', request.client.host if request.client else '')}"
    now = time.time()
    _attempts[who] = [t for t in _attempts[who] if now - t < WINDOW]
    if len(_attempts[who]) >= MAX_ATTEMPTS:
        return _pin_page("Too many attempts. Try again in a few minutes.", 429)
    if not store.check_secret(pin.strip(), row["pin"]):
        _attempts[who].append(now)
        return _pin_page("Wrong PIN.", 401)
    _attempts.pop(who, None)
    resp = RedirectResponse(f"/d/{slug}", status_code=303)
    resp.set_cookie(f"u_{slug}", store.unlock_token(slug, row["pin"]), max_age=7 * 86400,
                    httponly=True, samesite="lax", secure=SECURE_COOKIES, path=f"/d/{slug}")
    return resp


# ---------------------------------------------------------------- vario
def _demo_theme(preset: str | None, kit: tuple | None, accent: str | None, deep: str | None, font: str | None, mode: str | None) -> Theme:
    theme = kit[0] if kit else presets.get(preset) if preset in presets.PRESETS else Theme()
    upd = {k: v for k, v in {"accent": accent, "deep": deep}.items() if v and HEX.match(v)}
    if upd:
        theme.colors = theme.colors.model_copy(update=upd)
    if font in Theme.model_fields["font_display"].annotation.__args__ and font != "custom":
        theme.font_display = theme.font_text = font
    if mode in ("light", "dark"):
        theme.mode = mode
    return theme


_DEMO_STEPS = [("Arrival", "The patient walks in and registers at the entrance."), ("Triage", "The nurse assigns a colour code."),
               ("Red code", "Urgent cases go straight to the doctor."), ("Waiting", "Green codes wait for their turn.")]
# la scena d'esempio (triage.js) ha le etichette in italiano: qui diventano inglesi
_DEMO_LABELS = {"Pronto soccorso": "Emergency room", "Ingresso": "Entrance", "Attesa": "Waiting", "Visita": "Exam",
                "Subito in visita": "Seen right away", "attesa codice verde": "green code wait",
                "Codice rosso": "Red code", "Codice verde": "Green code"}


def _triage_demo() -> Story:
    code = (Path(__file__).parent / "scene_examples" / "triage.js").read_text(encoding="utf-8")
    for it, en in _DEMO_LABELS.items():
        code = code.replace(f'"{it}"', f'"{en}"')
    scene = Scene(brief="Demo scene: an emergency room where the triage nurse gives each patient a colour code and the code decides the path.",
                  alt="An emergency room: triage assigns a colour code and the code decides the path.", code=code,
                  steps=[SceneStep(title=t, text=x) for t, x in _DEMO_STEPS])
    return Story(lang="en", title="Triage decides the path", hero=Hero(title="Triage decides the path", lead="How an emergency room sorts patients by urgency."),
                 sections=[Section(id="scena", nav="Scene", title="Triage decides the path", blocks=[SceneBlock(type="scene", scene=scene)])])


DEMOS = Path(__file__).parent / "demos"
# ogni stile mostra un'animazione diversa: scene vere, generate dal prodotto e salvate in demos/
PRESET_DEMO = {"editorial": "onboarding", "technical": "invoice", "vivid": "restaurant", "cinematic": "incident"}


def _demo_motion(name: str | None = None) -> Story:
    f = DEMOS / f"{name}.json" if name and re.fullmatch(r"[a-z0-9-]{1,40}", name) else None
    if f and f.exists():
        story = Story.model_validate_json(f.read_text(encoding="utf-8"))
        for b in story.sections[0].blocks:
            if b.type == "scene" and b.scene.plan:      # scene composte: sempre con il motore attuale
                b.scene.code = templates_scene.compose_plan(b.scene.plan)
            elif b.type == "scene" and b.scene.spec:
                b.scene.code = templates_scene.compose(b.scene.spec)
        return story
    return _triage_demo()


@app.get("/api/demo", response_class=HTMLResponse)
def demo(request: Request, product: str = "report", preset: str | None = None, kit: str | None = None, scene: str | None = None,
         report: str | None = None,
         accent: str | None = None, deep: str | None = None, font: str | None = None, mode: str | None = None):
    """Esempi senza chiamate al modello: la dashboard dei risultati e un'animazione, in qualunque stile."""
    user = store.session_user(request.cookies.get(SESSION_COOKIE)) if kit else None
    loaded = kits.load(user["id"], kit) if user and kit else None
    theme = _demo_theme(preset, loaded, accent, deep, font, mode)
    logo, fonts = (loaded[1].logo, loaded[1].custom_fonts) if loaded else (None, None)
    if product == "motion":
        return HTMLResponse(render_motion(_demo_motion(scene or PRESET_DEMO.get(preset or "")), theme, logo=logo, custom_fonts=fonts))
    made = DEMOS / "reports" / f"{report}.json" if report and re.fullmatch(r"[a-z0-9-]{1,40}", report) else None
    if made and made.exists():
        # report veri, generati dal prodotto: escono con lo stile con cui sono nati, salvo richiesta diversa
        saved = json.loads(made.read_text(encoding="utf-8"))
        own = not (preset or loaded or accent or deep or font or mode)
        return HTMLResponse(render(Story.model_validate(saved["story"]), Theme.model_validate(saved["theme"]) if own else theme,
                                   logo=logo, custom_fonts=fonts))
    story = Story.model_validate_json((EXAMPLES / "demo.story.json").read_text(encoding="utf-8"))
    return HTMLResponse(render(story, theme, logo=logo, custom_fonts=fonts))


@app.get("/api/health")
def health():
    return {"ok": True}
