"""Copia temporanea degli originali su Cloud Storage.

Il modello non può ricevere un PDF grande dentro la richiesta: l'originale resta nel bucket
(cancellato dopo qualche giorno) e a Claude mandiamo testo e poche pagine.
"""

from __future__ import annotations

import json
import os
import re
import urllib.parse
import urllib.request
from pathlib import Path

from .extract import Upload


def _token() -> str | None:
    try:
        req = urllib.request.Request(
            "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
            headers={"Metadata-Flavor": "Google"},
        )
        with urllib.request.urlopen(req, timeout=5) as res:
            return json.load(res)["access_token"]
    except Exception:
        return None


def _safe(name: str) -> str:
    name = Path(name).name
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("._") or "file"
    return name[:120]


def _put(bucket: str, token: str, object_name: str, data: bytes, mime: str) -> str:
    mime = mime or "application/octet-stream"
    start = urllib.request.Request(
        "https://storage.googleapis.com/upload/storage/v1/b/"
        + urllib.parse.quote(bucket, safe="")
        + "/o?uploadType=resumable&name="
        + urllib.parse.quote(object_name, safe=""),
        data=json.dumps({"name": object_name, "contentType": mime}).encode(),
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Type": mime,
            "X-Upload-Content-Length": str(len(data)),
        },
    )
    with urllib.request.urlopen(start, timeout=60) as res:
        location = res.headers["Location"]
    n = len(data)
    put = urllib.request.Request(
        location,
        data=data,
        method="PUT",
        headers={"Content-Range": f"bytes 0-{n - 1}/{n}" if n else "bytes */0"},
    )
    with urllib.request.urlopen(put, timeout=300) as res:
        res.read()
    return f"gs://{bucket}/{object_name}"


def store_files(job_id: str, files: list[Upload]) -> list[str]:
    """Salva gli originali. Senza bucket (in locale) non fa nulla."""
    bucket = os.environ.get("UNFOLD_BUCKET", "").strip()
    token = _token() if bucket else None
    if not bucket or not token:
        return []
    saved = []
    for i, f in enumerate(files):
        if not f.data:
            continue
        object_name = f"jobs/{job_id}/{i:02d}-{_safe(f.name)}"
        saved.append(_put(bucket, token, object_name, f.data, f.mime))
    return saved
