"""API HTTP del worker: account, generazione delle dashboard e pubblicazione con link (e PIN)."""

from __future__ import annotations

from dotenv import load_dotenv

load_dotenv()

import json
import os
import re
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from jinja2 import Environment, FileSystemLoader, select_autoescape
from pydantic import BaseModel

from . import store
from .extract import Upload
from .pipeline import Job, JobInput, run
from .render import render
from .spec import Options, Story, Theme

MAX_UPLOAD = 40 * 1024 * 1024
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
pages = Environment(loader=FileSystemLoader(Path(__file__).parent / "templates"), autoescape=select_autoescape(["html", "j2"]))


# ---------------------------------------------------------------- account
def current_user(request: Request):
    user = store.session_user(request.cookies.get(SESSION_COOKIE))
    if not user:
        raise HTTPException(401, "Accedi per continuare")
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
        raise HTTPException(401, "Email o password non corretti")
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
    return {"user": {"email": user["email"], "name": user["name"]} if user else None}


# ---------------------------------------------------------------- generazione
async def _read(f: UploadFile | None) -> Upload | None:
    if not f or not f.filename:
        return None
    data = await f.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, f"{f.filename} supera i 40 MB")
    return Upload(f.filename, data, f.content_type or "")


@app.post("/api/jobs")
async def create_job(
    files: list[UploadFile] = File(...),
    logo: UploadFile | None = File(None),
    template: UploadFile | None = File(None),
    fonts: list[UploadFile] = File(default=[]),
    refs: list[UploadFile] = File(default=[]),
    ref_urls: str = Form(""),
    options: str = Form("{}"),
    colors: str = Form("{}"),
    pin: str = Form(""),
    user=Depends(current_user),
):
    try:
        opt = Options.model_validate_json(options or "{}")
        col = {k: v for k, v in json.loads(colors or "{}").items() if k in ("accent", "deep", "surface") and HEX.match(v or "")}
    except Exception:
        raise HTTPException(400, "Opzioni non valide")
    if pin and not store.PIN.match(pin):
        raise HTTPException(400, "Il PIN deve avere da 4 a 8 cifre")
    ups = [u for u in [await _read(f) for f in files] if u]
    if not ups:
        raise HTTPException(400, "Carica almeno un file con i contenuti")
    inp = JobInput(
        files=ups, logo=await _read(logo), template=await _read(template),
        fonts=[u for u in [await _read(f) for f in fonts] if u],
        refs=[u for u in [await _read(f) for f in refs] if u],
        ref_urls=[u.strip() for u in ref_urls.splitlines() if u.strip().startswith(("http://", "https://"))],
        options=opt, colors=col,
    )
    job = Job()
    job.set("extract", "In coda")
    slug = store.create_dashboard(user["id"], job.id, pin or None)
    pool.submit(run, job, inp)
    return {"id": job.id, "slug": slug}


def _own_job(job_id: str, user) -> Job:
    if not re.fullmatch(r"[0-9a-f]{12}", job_id) or not store.by_job(user["id"], job_id):
        raise HTTPException(404)
    return Job(job_id)


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str, user=Depends(current_user)):
    return _own_job(job_id, user).status()


@app.get("/api/jobs/{job_id}/result", response_class=HTMLResponse)
def job_result(job_id: str, user=Depends(current_user)):
    job = _own_job(job_id, user)
    if not job.result.exists():
        raise HTTPException(409, "Non ancora pronta")
    return HTMLResponse(job.result.read_text(encoding="utf-8"))


@app.get("/api/jobs/{job_id}/download")
def job_download(job_id: str, user=Depends(current_user)):
    job = _own_job(job_id, user)
    if not job.result.exists():
        raise HTTPException(409, "Non ancora pronta")
    return FileResponse(job.result, media_type="text/html", filename="dashboard.html")


# ---------------------------------------------------------------- le mie dashboard
def _dash_json(row) -> dict:
    st = Job(row["job_id"]).status()
    return {
        "id": row["id"], "job_id": row["job_id"], "slug": row["slug"],
        "title": row["title"] or st.get("title") or "Dashboard in preparazione",
        "has_pin": bool(row["pin"]), "created": row["created"], "updated": row["updated"],
        "stage": st.get("stage"), "message": st.get("message"), "error": st.get("error"),
        "usage": st.get("usage"),
    }


@app.get("/api/dashboards")
def my_dashboards(user=Depends(current_user)):
    return {"items": [_dash_json(r) for r in store.list_dashboards(user["id"])]}


class DashboardPatch(BaseModel):
    pin: str | None = None
    remove_pin: bool = False
    title: str | None = None


@app.patch("/api/dashboards/{dash_id}")
def update_dashboard(dash_id: int, body: DashboardPatch, user=Depends(current_user)):
    row = store.owned(user["id"], dash_id)
    if not row:
        raise HTTPException(404)
    if body.remove_pin:
        store.set_pin(dash_id, None)
    elif body.pin is not None:
        if not store.PIN.match(body.pin):
            raise HTTPException(400, "Il PIN deve avere da 4 a 8 cifre")
        store.set_pin(dash_id, body.pin)
    if body.title:
        store.rename(dash_id, body.title)
    return _dash_json(store.owned(user["id"], dash_id))


@app.delete("/api/dashboards/{dash_id}")
def delete_dashboard(dash_id: int, user=Depends(current_user)):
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
        raise HTTPException(404, "Dashboard non trovata")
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
        return HTMLResponse("<!doctype html><meta charset=utf-8><meta name=robots content=noindex><title>In preparazione</title>"
                            "<body style='font-family:system-ui;display:grid;place-items:center;min-height:100vh;color:#5F6B76'>"
                            "La dashboard è in preparazione. Riprova tra qualche minuto.", headers=PUBLIC_HEADERS)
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
        return _pin_page("Troppi tentativi. Riprova tra qualche minuto.", 429)
    if not store.check_secret(pin.strip(), row["pin"]):
        _attempts[who].append(now)
        return _pin_page("PIN non corretto.", 401)
    _attempts.pop(who, None)
    resp = RedirectResponse(f"/d/{slug}", status_code=303)
    resp.set_cookie(f"u_{slug}", store.unlock_token(slug, row["pin"]), max_age=7 * 86400,
                    httponly=True, samesite="lax", secure=SECURE_COOKIES, path=f"/d/{slug}")
    return resp


# ---------------------------------------------------------------- vario
@app.get("/api/demo", response_class=HTMLResponse)
def demo(accent: str | None = None, deep: str | None = None, font: str | None = None, mode: str | None = None):
    """Dashboard di esempio (nessuna chiamata a Claude): utile per l'anteprima dello stile."""
    story = Story.model_validate_json((EXAMPLES / "demo.story.json").read_text(encoding="utf-8"))
    theme = Theme()
    upd = {k: v for k, v in {"accent": accent, "deep": deep}.items() if v and HEX.match(v)}
    if upd:
        theme.colors = theme.colors.model_copy(update=upd)
    if font in Theme.model_fields["font_display"].annotation.__args__ and font != "custom":
        theme.font_display = theme.font_text = font
    if mode in ("light", "dark"):
        theme.mode = mode
    return HTMLResponse(render(story, theme))


@app.get("/api/health")
def health():
    return {"ok": True}
