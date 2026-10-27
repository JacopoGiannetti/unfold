"""Archivio locale (SQLite): utenti, sessioni e dashboard pubblicate.

Pensato per lo sviluppo e per una prima installazione: su GCP verrà sostituito da un servizio
gestito (es. Identity Platform + Cloud SQL/Firestore) mantenendo le stesse funzioni.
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

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None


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
    return _conn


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


def create_user(email: str, password: str, name: str | None) -> int:
    email = email.strip().lower()
    if not EMAIL.match(email):
        raise AuthError("Email non valida")
    if len(password) < 8:
        raise AuthError("La password deve avere almeno 8 caratteri")
    with _lock:
        try:
            cur = db().execute("INSERT INTO users(email, name, pw, created) VALUES (?,?,?,?)",
                               (email, (name or "").strip()[:80] or None, hash_secret(password), time.time()))
            db().commit()
        except sqlite3.IntegrityError:
            raise AuthError("Esiste già un account con questa email")
    return cur.lastrowid


def authenticate(email: str, password: str) -> sqlite3.Row | None:
    row = db().execute("SELECT * FROM users WHERE email=?", (email.strip().lower(),)).fetchone()
    return row if row and check_secret(password, row["pw"]) else None


def new_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    with _lock:
        db().execute("INSERT INTO sessions(token, user_id, expires) VALUES (?,?,?)", (token, user_id, time.time() + SESSION_DAYS * 86400))
        db().commit()
    return token


def session_user(token: str | None) -> sqlite3.Row | None:
    if not token:
        return None
    return db().execute(
        "SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?",
        (token, time.time()),
    ).fetchone()


def end_session(token: str | None) -> None:
    with _lock:
        db().execute("DELETE FROM sessions WHERE token=?", (token or "",))
        db().commit()


# ---------------------------------------------------------------- dashboard
def create_dashboard(owner_id: int, job_id: str, pin: str | None) -> str:
    slug = secrets.token_urlsafe(9)[:12]
    now = time.time()
    with _lock:
        db().execute("INSERT INTO dashboards(owner_id, job_id, slug, pin, created, updated) VALUES (?,?,?,?,?,?)",
                     (owner_id, job_id, slug, hash_secret(pin) if pin else None, now, now))
        db().commit()
    return slug


def list_dashboards(owner_id: int) -> list[sqlite3.Row]:
    return db().execute("SELECT * FROM dashboards WHERE owner_id=? ORDER BY created DESC", (owner_id,)).fetchall()


def owned(owner_id: int, dash_id: int) -> sqlite3.Row | None:
    return db().execute("SELECT * FROM dashboards WHERE id=? AND owner_id=?", (dash_id, owner_id)).fetchone()


def by_job(owner_id: int, job_id: str) -> sqlite3.Row | None:
    return db().execute("SELECT * FROM dashboards WHERE job_id=? AND owner_id=?", (job_id, owner_id)).fetchone()


def by_slug(slug: str) -> sqlite3.Row | None:
    if not SLUG.match(slug):
        return None
    return db().execute("SELECT * FROM dashboards WHERE slug=?", (slug,)).fetchone()


def set_title(job_id: str, title: str) -> None:
    with _lock:
        db().execute("UPDATE dashboards SET title=?, updated=? WHERE job_id=?", (title[:200], time.time(), job_id))
        db().commit()


def set_pin(dash_id: int, pin: str | None) -> None:
    with _lock:
        db().execute("UPDATE dashboards SET pin=?, updated=? WHERE id=?", (hash_secret(pin) if pin else None, time.time(), dash_id))
        db().commit()


def rename(dash_id: int, title: str) -> None:
    with _lock:
        db().execute("UPDATE dashboards SET title=?, updated=? WHERE id=?", (title.strip()[:200], time.time(), dash_id))
        db().commit()


def delete_dashboard(dash_id: int) -> None:
    with _lock:
        db().execute("DELETE FROM dashboards WHERE id=?", (dash_id,))
        db().commit()


def unlock_token(slug: str, pin_hash: str) -> str:
    """Valore del cookie che sblocca una dashboard con PIN; cambia se il PIN cambia."""
    return hmac.new(_secret(), f"{slug}:{pin_hash}".encode(), hashlib.sha256).hexdigest()
