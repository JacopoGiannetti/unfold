"""Motion composto: tre passi brevi al posto della scrittura del codice.

1. pianta e racconto (una chiamata); 2. contenuto di ogni zona e 3. azioni di ogni passo, in parallelo.
Il risultato è una descrizione (MotionDoc) che il motore di scena disegna così com'è."""

from __future__ import annotations

import time
from collections.abc import Callable

from . import llm, scenes, templates_scene
from .spec import Dressing, LayoutPlan, MotionDoc, Options, PlanZone, ScenePlan


def build(content_blocks: list[dict], options: Options, on_status: Callable[[str], None] | None = None,
          timings: dict | None = None) -> MotionDoc:
    say = on_status or (lambda m: None)
    t = time.time()
    say("Understanding the process and drawing the floor plan")
    layout = llm.motion_layout(content_blocks, options)
    if timings is not None:
        timings["layout"] = round(time.time() - t, 1)
    t = time.time()
    say("Furnishing the places and directing the action")
    jobs = [("choreo", None)] + [("zone", z) for z in layout.zones]

    def run(job):
        kind, z = job
        return llm.motion_choreo(content_blocks, layout) if kind == "choreo" else llm.motion_dress(layout, z)

    results = scenes._pmap(run, jobs)
    if timings is not None:
        timings["fill"] = round(time.time() - t, 1)
    choreo = results[0]
    if isinstance(choreo, Exception):
        raise choreo
    zones = []
    for z, d in zip(layout.zones, results[1:]):
        d = d if isinstance(d, Dressing) else Dressing()      # una zona non arredata resta vuota, non ferma tutto
        zones.append(PlanZone(**z.model_dump(), objects=d.objects, people=d.people))
    plan = ScenePlan(ground=layout.ground, zones=zones, movers=layout.movers, steps=choreo.steps, camera=choreo.camera, trail=True, travel=layout.travel)
    return MotionDoc(lang=layout.lang, title=layout.title, lead=layout.lead, alt=layout.alt, steps=layout.steps, plan=templates_scene.tidy(plan))
