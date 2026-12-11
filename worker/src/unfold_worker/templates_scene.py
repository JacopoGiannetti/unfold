"""Scene composte: il modello scrive una descrizione (ScenePlan o, nelle versioni precedenti, MotionSpec),
il codice della scena è già scritto. Così un'animazione non costa la scrittura del codice."""

from __future__ import annotations

import json
import re
from pathlib import Path

from .spec import MotionSpec, ScenePlan

HERE = Path(__file__).parent / "scene_templates"
STAGE = (HERE / "stage.js").read_text(encoding="utf-8")
PLAN = (HERE / "plan.js").read_text(encoding="utf-8")


def _catalog() -> str:
    """Il catalogo di oggetti e protagonisti sta in stage.js: qui si estrae per il motore a pianta libera."""
    props = re.search(r"const VEH = .*?\nconst flat = [^\n]*\n", STAGE, re.S).group(0)
    hero = re.search(r"const HERO = \{.*?\n\};\n", STAGE, re.S).group(0)
    head = ('const c = U.c, TONES = { accent: c.accent, ok: c.ok, warn: c.warn, bad: c.bad, muted: c.muted };\n'
            'const col = t => TONES[t] || c.accent;\n')
    return head + props + hero


CATALOG = _catalog()


def _js(data: dict) -> str:
    return json.dumps(data, ensure_ascii=True).replace("</", "<\\/")


def compose(spec: MotionSpec) -> str:
    """Codice della scena per una specifica della prima versione (stazioni in fila)."""
    return f"const SPEC = {_js(spec.model_dump(exclude_none=True))};\n{STAGE}"


def compose_plan(plan: ScenePlan) -> str:
    """Codice della scena a pianta libera: i dati in testa, catalogo e regia sotto."""
    return f"const SPEC = {_js(plan.model_dump(exclude_none=True, by_alias=True))};\n{CATALOG}{PLAN}"


def tidy(plan: ScenePlan) -> ScenePlan:
    """Allontana oggetti e persone che finirebbero uno sull'altro e li tiene dentro la loro zona."""
    for z in plan.zones:
        items = list(z.objects) + list(z.people)
        for it in items:
            it.x = min(max(it.x, 0.5), z.w - 0.5)
            it.y = min(max(it.y, 0.5), z.h - 0.5)
        for _ in range(12):
            moved = False
            for i, a in enumerate(items):
                for b in items[i + 1:]:
                    seat = hasattr(a, "kind") != hasattr(b, "kind") and getattr(a if hasattr(a, "kind") else b, "kind") in SEATS
                    need = 0.0 if seat else 1.25 if hasattr(a, "kind") and hasattr(b, "kind") else 0.8
                    dx, dy = b.x - a.x, b.y - a.y
                    d = (dx * dx + dy * dy) ** 0.5
                    if d >= need:
                        continue
                    if d < 0.01:
                        dx, dy, d = 1.0, 0.3, 1.04
                    push = (need - d) / 2
                    a.x -= dx / d * push; a.y -= dy / d * push
                    b.x += dx / d * push; b.y += dy / d * push
                    moved = True
            for it in items:
                it.x = round(min(max(it.x, 0.5), z.w - 0.5), 2)
                it.y = round(min(max(it.y, 0.5), z.h - 0.5), 2)
            if not moved:
                break
    return plan


SEATS = {"desk", "table", "counter", "register", "stove", "lab", "roundtable"}
