"""Scene parametriche: il modello compila una specifica (MotionSpec), il codice della scena è già scritto.

Così un'animazione costa una chiamata breve al posto di due scritture complete del codice."""

from __future__ import annotations

import json
from pathlib import Path

from .spec import MotionSpec

JOURNEY = (Path(__file__).parent / "scene_templates" / "journey.js").read_text(encoding="utf-8")


def compose(spec: MotionSpec) -> str:
    """Codice della scena per una specifica: i dati in testa, lo schema fisso sotto."""
    data = json.dumps(spec.model_dump(exclude_none=True), ensure_ascii=True).replace("</", "<\\/")
    return f"const SPEC = {data};\n{JOURNEY}"
