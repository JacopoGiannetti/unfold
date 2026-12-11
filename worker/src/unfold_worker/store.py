"""Archivio di utenti, sessioni e dashboard pubblicate.

In produzione (UNFOLD_FIRESTORE=1) i dati stanno su Firestore, così sopravvivono ai deploy e sono
condivisi tra le istanze di Cloud Run. In locale si usa un file SQLite. Le funzioni sono le stesse
e restituiscono righe leggibili come dizionari (row["id"], row["slug"], ...).
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import threading
import time
from pathlib import Path

ROOT = Path(os.environ.get("UNFOLD_DATA", Path(__file__).resolve().parents[2] / "data" / "jobs")).parent
DB_PATH = ROOT / "unfold.db"
SESSION_DAYS = 30
SLUG = re.compile(r"^[A-Za-z0-9_-]{10,16}$")
PIN = re.compile(r"^\d{4,8}$")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
FIRESTORE = os.environ.get("UNFOLD_FIRESTORE", "0") == "1"

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None
_fs = None


def db() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        ROOT.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(DB_PATH, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.executescript(
            """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, pw TEXT NOT NULL, created REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (
              token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS dashboards (
              id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              job_id TEXT UNIQUE NOT NULL, slug TEXT UNIQUE NOT NULL, title TEXT, pin TEXT,
              created REAL NOT NULL, updated REAL NOT NULL);
            CREATE INDEX IF NOT EXISTS dashboards_owner ON dashboards(owner_id, created);
            """
        )
        cols = {r["name"] for r in _conn.execute("PRAGMA table_info(users)")}
        if "active" not in cols:
            _conn.execute("ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 0")
            _conn.commit()
    return _conn


def fs():
    global _fs
    if _fs is None:
        from google.cloud import firestore
        _fs = firestore.Client(database=os.environ.get("UNFOLD_FIRESTORE_DB", "(default)"))
    return _fs


def _where(collection: str, field: str, value):
    from google.cloud.firestore_v1.base_query import FieldFilter
    return fs().collection(collection).where(filter=FieldFilter(field, "==", value))


def _new_id() -> int:
    # intero sotto 2^53: resta esatto anche come numero JavaScript negli URL della webapp
    return secrets.randbits(52) or 1


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _secret() -> bytes:
    env = os.environ.get("UNFOLD_SECRET")
    if env:
        return env.encode()
    f = ROOT / "secret.key"
    if not f.exists():
        ROOT.mkdir(parents=True, exist_ok=True)
        f.write_text(secrets.token_hex(32))
        f.chmod(0o600)
    return f.read_text().strip().encode()


# ---------------------------------------------------------------- hash (password e PIN)
def hash_secret(value: str) -> str:
    salt = secrets.token_bytes(16)
    h = hashlib.scrypt(value.encode(), salt=salt, n=2 ** 14, r=8, p=1)
    return f"scrypt${salt.hex()}${h.hex()}"


def check_secret(value: str, stored: str | None) -> bool:
    try:
        _, salt, h = (stored or "").split("$")
    except ValueError:
        return False
    test = hashlib.scrypt(value.encode(), salt=bytes.fromhex(salt), n=2 ** 14, r=8, p=1)
    return hmac.compare_digest(test.hex(), h)


# ---------------------------------------------------------------- utenti e sessioni
class AuthError(ValueError):
    pass


def create_user(email: str, password: str | None, name: str | None) -> int:
    """Nuovo account. password=None per chi entra con Google: il login con password resta chiuso."""
    email = email.strip().lower()
    if not EMAIL.match(email):
        raise AuthError("That email address is not valid.")
    if password is not None and len(password) < 8:
        raise AuthError("The password needs at least 8 characters.")
    user = {"email": email, "name": (name or "").strip()[:80] or None, "pw": hash_secret(password) if password else "",
            "created": time.time(), "active": False}
    if FIRESTORE:
        from google.api_core.exceptions import AlreadyExists
        uid = _new_id()
        try:
            # il documento con l'email come chiave garantisce che l'email sia unica
            fs().collection("emails").document(email).create({"uid": uid})
        except AlreadyExists:
            raise AuthError("An account with this email already exists.")
        fs().collection("users").document(str(uid)).set({"id": uid, **user})
        return uid
    with _lock:
        try:
            cur = db().execute("INSERT INTO users(email, name, pw, created) VALUES (?,?,?,?)",
                               (user["email"], user["name"], user["pw"], user["created"]))
            db().commit()
        except sqlite3.IntegrityError:
            raise AuthError("An account with this email already exists.")
    return cur.lastrowid


def _user(uid) -> dict | None:
    snap = fs().collection("users").document(str(uid)).get()
    return snap.to_dict() if snap.exists else None


def authenticate(email: str, password: str):
    email = email.strip().lower()
    if FIRESTORE:
        ref = fs().collection("emails").document(email).get()
        row = _user(ref.to_dict()["uid"]) if ref.exists else None
    else:
        row = db().execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    return row if row and check_secret(password, row["pw"]) else None


def user_by_email(email: str):
    email = email.strip().lower()
    if FIRESTORE:
        ref = fs().collection("emails").document(email).get()
        return _user(ref.to_dict()["uid"]) if ref.exists else None
    return db().execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()


def google_user(email: str, name: str | None) -> int:
    """Account per un'email verificata da Google: lo stesso di chi si è registrato con quell'email."""
    row = user_by_email(email)
    if row:
        return row["id"]
    try:
        return create_user(email, None, name)
    except AuthError:
        row = user_by_email(email)   # creato in parallelo da un'altra richiesta
        if not row:
            raise
        return row["id"]


def activate(user_id: int) -> None:
    if FIRESTORE:
        fs().collection("users").document(str(user_id)).update({"active": True})
        return
    with _lock:
        db().execute("UPDATE users SET active=1 WHERE id=?", (user_id,))
        db().commit()


def new_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    expires = time.time() + SESSION_DAYS * 86400
    if FIRESTORE:
        fs().collection("sessions").document(_hash_token(token)).set({"uid": user_id, "expires": expires})
        return token
    with _lock:
        db().execute("INSERT INTO sessions(token, user_id, expires) VALUES (?,?,?)", (token, user_id, expires))
        db().commit()
    return token


def session_user(token: str | None):
    if not token:
        return None
    if FIRESTORE:
        snap = fs().collection("sessions").document(_hash_token(token)).get()
        if not snap.exists or snap.to_dict().get("expires", 0) <= time.time():
            return None
        u = _user(snap.to_dict()["uid"])
        return {"id": u["id"], "email": u["email"], "name": u.get("name"), "active": bool(u.get("active"))} if u else None
    return db().execute(
        "SELECT u.id, u.email, u.name, u.active FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?",
        (token, time.time()),
    ).fetchone()


def end_session(token: str | None) -> None:
    if FIRESTORE:
        if token:
            fs().collection("sessions").document(_hash_token(token)).delete()
        return
    with _lock:
        db().execute("DELETE FROM sessions WHERE token=?", (token or "",))
        db().commit()


# ---------------------------------------------------------------- dashboard
def create_dashboard(owner_id: int, job_id: str, pin: str | None) -> str:
    slug = secrets.token_urlsafe(9)[:12]
    now = time.time()
    if FIRESTORE:
        did = _new_id()
        fs().collection("dashboards").document(str(did)).set({
            "id": did, "owner_id": owner_id, "job_id": job_id, "slug": slug, "title": None,
            "pin": hash_secret(pin) if pin else None, "created": now, "updated": now})
        return slug
    with _lock:
        db().execute("INSERT INTO dashboards(owner_id, job_id, slug, pin, created, updated) VALUES (?,?,?,?,?,?)",
                     (owner_id, job_id, slug, hash_secret(pin) if pin else None, now, now))
        db().commit()
    return slug


def list_dashboards(owner_id: int) -> list:
    if FIRESTORE:
        rows = [s.to_dict() for s in _where("dashboards", "owner_id", owner_id).stream()]
        return sorted(rows, key=lambda r: r["created"], reverse=True)
    return db().execute("SELECT * FROM dashboards WHERE owner_id=? ORDER BY created DESC", (owner_id,)).fetchall()


def owned(owner_id: int, dash_id: int):
    if FIRESTORE:
        snap = fs().collection("dashboards").document(str(dash_id)).get()
        row = snap.to_dict() if snap.exists else None
        return row if row and row["owner_id"] == owner_id else None
    return db().execute("SELECT * FROM dashboards WHERE id=? AND owner_id=?", (dash_id, owner_id)).fetchone()


def by_job(owner_id: int, job_id: str):
    if FIRESTORE:
        return next((s.to_dict() for s in _where("dashboards", "job_id", job_id).stream() if s.to_dict()["owner_id"] == owner_id), None)
    return db().execute("SELECT * FROM dashboards WHERE job_id=? AND owner_id=?", (job_id, owner_id)).fetchone()


def by_slug(slug: str):
    if not SLUG.match(slug):
        return None
    if FIRESTORE:
        return next((s.to_dict() for s in _where("dashboards", "slug", slug).limit(1).stream()), None)
    return db().execute("SELECT * FROM dashboards WHERE slug=?", (slug,)).fetchone()


def _update(dash_id: int, **fields) -> None:
    fs().collection("dashboards").document(str(dash_id)).update({**fields, "updated": time.time()})


def set_title(job_id: str, title: str) -> None:
    if FIRESTORE:
        for s in _where("dashboards", "job_id", job_id).stream():
            _update(s.to_dict()["id"], title=title[:200])
        return
    with _lock:
        db().execute("UPDATE dashboards SET title=?, updated=? WHERE job_id=?", (title[:200], time.time(), job_id))
        db().commit()


def set_pin(dash_id: int, pin: str | None) -> None:
    if FIRESTORE:
        _update(dash_id, pin=hash_secret(pin) if pin else None)
        return
    with _lock:
        db().execute("UPDATE dashboards SET pin=?, updated=? WHERE id=?", (hash_secret(pin) if pin else None, time.time(), dash_id))
        db().commit()


def rename(dash_id: int, title: str) -> None:
    if FIRESTORE:
        _update(dash_id, title=title.strip()[:200])
        return
    with _lock:
        db().execute("UPDATE dashboards SET title=?, updated=? WHERE id=?", (title.strip()[:200], time.time(), dash_id))
        db().commit()


def delete_dashboard(dash_id: int) -> None:
    if FIRESTORE:
        fs().collection("dashboards").document(str(dash_id)).delete()
        return
    with _lock:
        db().execute("DELETE FROM dashboards WHERE id=?", (dash_id,))
        db().commit()


def unlock_token(slug: str, pin_hash: str) -> str:
    """Valore del cookie che sblocca una dashboard con PIN; cambia se il PIN cambia."""
    return hmac.new(_secret(), f"{slug}:{pin_hash}".encode(), hashlib.sha256).hexdigest()
