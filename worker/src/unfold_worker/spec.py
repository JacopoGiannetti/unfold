"""Modello dati di una dashboard Unfold: tema (stile) e storia (contenuti + scene).

Claude produce JSON conforme a questi modelli; il renderer li trasforma in HTML.
Le scene sono descritte da un template e pochi parametri: il motore JS impagina da solo.
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

FONT_FAMILIES = [
    "geist-sans", "inter", "manrope", "dm-sans", "plus-jakarta-sans", "space-grotesk",
    "ibm-plex-sans", "outfit", "sora", "work-sans", "instrument-sans", "fraunces", "playfair-display",
]
FontName = Literal[
    "geist-sans", "inter", "manrope", "dm-sans", "plus-jakarta-sans", "space-grotesk",
    "ibm-plex-sans", "outfit", "sora", "work-sans", "instrument-sans", "fraunces", "playfair-display",
    "custom",
]
ICONS = Literal[
    "arrow-up-right", "expand", "building", "graduation", "shield", "users", "check", "layers", "bolt",
    "chart", "clock", "globe", "lock", "rocket", "target", "gear", "doc", "link", "spark", "flag",
    "database", "cloud", "search", "chat", "euro", "leaf", "cpu", "heart",
]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------- tema
class Colors(Strict):
    accent: str = Field("#2D7DF6", description="Colore principale del brand, vivace: CTA, numeri, evidenze")
    accent2: str | None = Field(None, description="Secondo colore del brand (opzionale)")
    deep: str = Field("#0E2A4F", description="Colore scuro del brand per titoli e sfondi forti")
    ink: str = Field("#1F2328", description="Testo principale")
    muted: str = Field("#5F6B76", description="Testo secondario")
    surface: str = Field("#EEF2F7", description="Sfondo chiaro delle sezioni alternate")
    bg: str = Field("#FFFFFF", description="Sfondo pagina")
    ok: str = "#1DA75A"
    warn: str = "#F2950A"
    bad: str = "#D9452B"


class Theme(Strict):
    brand_name: str | None = None
    colors: Colors = Colors()
    font_display: FontName = "geist-sans"
    font_text: FontName = "geist-sans"
    radius: int = Field(4, ge=0, le=24)
    mode: Literal["light", "dark"] = "light"
    motifs: list[Literal["quarter", "orbit", "arrow"]] = ["quarter", "orbit", "arrow"]
    style_notes: str | None = Field(None, description="Note sullo stile ricavate dai riferimenti")


# ---------------------------------------------------------------- scene
Actor = Literal["person", "person:laptop", "person:point", "person:clipboard", "robot"]


class Station(Strict):
    label: str | None = Field(None, description="Nome breve della fase (max 18 caratteri)")
    kind: Literal["work", "gate", "press", "inspect", "filter"] = "work"
    actors: list[Actor] = Field(default_factory=lambda: ["person", "robot"], max_length=3)
    artifact: str | None = Field(None, description="Documento/oggetto prodotto in questa fase, es. 'spec.md'")
    say: str | None = Field(None, description="Fumetto brevissimo sopra l'attore (max 12 caratteri)")
    check: bool = False
    reject_every: int | None = Field(None, ge=2, le=8)
    color: Literal["ok", "warn"] | None = None


class Zone(Strict):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    from_: int = Field(alias="from", ge=0)
    to: int = Field(ge=0)
    label: str | None = None
    style: Literal["dashed", "soft", "solid"] | None = None


class PipelineScene(Strict):
    template: Literal["pipeline"]
    stations: list[Station] = Field(min_length=1, max_length=7)
    start: Literal["idea", "box", "doc", "source"] = "box"
    source_label: str | None = None
    end: Literal["cloud", "store", "pile", "none"] = "none"
    end_label: str | None = None
    turn: bool = Field(False, description="Linea a L, utile con 4+ stazioni per una scena più compatta")
    zones: list[Zone] = []
    chaos_until: int | None = Field(None, description="Indice stazione fino a cui i colli sono disordinati")
    overhead: dict | None = Field(None, description="{'label': ...} binario sopraelevato condiviso da tutte le fasi")
    hq: dict | None = Field(None, description="{'label': ...} sala di controllo sullo sfondo")
    area: bool = False
    speed: float | None = None
    gap: float | None = None
    alt: str | None = None


class LoopScene(Strict):
    template: Literal["loop"]
    stations: list[str] = Field(min_length=3, max_length=8)
    center_label: str | None = None
    overseers: int = Field(2, ge=0, le=3)
    overseers_label: str | None = None
    speed: float | None = None
    alt: str | None = None


class Spoke(Strict):
    label: str | None = None
    actor: Actor = "robot"


class HubScene(Strict):
    template: Literal["hub"]
    spokes: list[Spoke] = Field(min_length=2, max_length=6)
    center_label: str | None = None
    center_actor: Actor = "person:laptop"
    back_tag: str | None = Field(None, description="Etichetta corta sui colli di ritorno, es. 'PR'")
    alt: str | None = None


class StairsScene(Strict):
    template: Literal["stairs"]
    steps: list[str] = Field(min_length=3, max_length=8)
    step_seconds: float | None = None
    alt: str | None = None


class Store(Strict):
    label: str | None = None
    kind: Literal["boxes", "books"] = "boxes"


class Client(Strict):
    label: str | None = None


class Flow(Strict):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    from_: str = Field(alias="from", pattern=r"^[cs]\d$", description="'c0' = cliente 0, 's1' = deposito 1")
    to: str = Field(pattern=r"^[cs]\d$")
    label: str | None = None


class ExchangeScene(Strict):
    template: Literal["exchange"]
    stores: list[Store] = Field(min_length=1, max_length=3)
    clients: list[Client] = Field(min_length=1, max_length=4)
    flows: list[Flow] = Field(min_length=1, max_length=5)
    alt: str | None = None


class Party(Strict):
    actor: Actor = "person:laptop"
    label: str | None = None


class DialogScene(Strict):
    template: Literal["dialog"]
    left: Party = Party()
    right: Party = Party(actor="robot")
    forward: str | None = None
    back: str | None = None
    alt: str | None = None


Scene = Annotated[
    PipelineScene | LoopScene | HubScene | StairsScene | ExchangeScene | DialogScene,
    Field(discriminator="template"),
]


# ---------------------------------------------------------------- blocchi di contenuto
class Caption(Strict):
    kicker: str | None = None
    title: str | None = None
    text: str | None = None


class SceneBlock(Strict):
    type: Literal["scene"]
    caption: Caption | None = None
    scene: Scene
    source: str | None = None


class ScenePairItem(Strict):
    caption: Caption | None = None
    scene: Scene


class ScenePair(Strict):
    type: Literal["scene_pair"]
    items: list[ScenePairItem] = Field(min_length=2, max_length=2)
    source: str | None = None


class Statement(Strict):
    type: Literal["statement"]
    text: str


class SubHead(Strict):
    type: Literal["subhead"]
    title: str
    text: str | None = None


class Point(Strict):
    title: str
    text: str
    tone: Literal["accent", "ok", "warn", "bad"] = "accent"


class Points(Strict):
    type: Literal["points"]
    items: list[Point] = Field(min_length=2, max_length=4)
    source: str | None = None


class Row(Strict):
    k: str
    v: str


class Meter(Strict):
    value: int = Field(ge=0, le=100)
    tone: Literal["ok", "warn", "bad", "accent"] = "accent"


class StageItem(Strict):
    label: str | None = None
    title: str
    rows: list[Row] = []
    badge: str | None = None
    highlight: bool = False
    meter: Meter | None = None
    meter_row: str | None = Field(None, description="Chiave della riga a cui affiancare il meter")


class Stages(Strict):
    type: Literal["stages"]
    items: list[StageItem] = Field(min_length=2, max_length=4)
    source: str | None = None


class TableRow(Strict):
    label: str
    before: str
    after: str


class Table(Strict):
    type: Literal["table"]
    headers: list[str] = Field(min_length=3, max_length=3)
    rows: list[TableRow] = Field(min_length=1, max_length=10)
    source: str | None = None


class Card(Strict):
    kicker: str | None = None
    title: str
    subtitle: str | None = None
    text: str | None = None
    foot_label: str | None = None
    foot: str | None = None
    badge: str | None = None
    highlight: bool = False
    icon: ICONS | None = None


class Cards(Strict):
    type: Literal["cards"]
    items: list[Card] = Field(min_length=1, max_length=6)
    sync: bool = Field(False, description="Si accendono seguendo le fasi della scena precedente")


class Step(Strict):
    title: str
    text: str | None = None


class Steps(Strict):
    type: Literal["steps"]
    items: list[Step] = Field(min_length=2, max_length=6)
    sync: bool = False


class TimelineItem(Strict):
    label: str
    kicker: str | None = None
    text: str | None = None
    later: bool = Field(False, description="Fase futura o in corso")


class Timeline(Strict):
    type: Literal["timeline"]
    items: list[TimelineItem] = Field(min_length=2, max_length=6)


class PersonItem(Strict):
    name: str
    role: str | None = None


class People(Strict):
    type: Literal["people"]
    title: str
    subtitle: str | None = None
    items: list[PersonItem] = Field(min_length=1, max_length=16)


class Entry(Strict):
    name: str
    text: str | None = None


class Panel(Strict):
    kicker: str | None = None
    title: str
    subtitle: str | None = None
    entries: list[Entry] = Field(min_length=1, max_length=10)


class Panels(Strict):
    type: Literal["panels"]
    items: list[Panel] = Field(min_length=1, max_length=3)


class Note(Strict):
    type: Literal["note"]
    text: str
    icon: ICONS | None = "layers"


class Figure(Strict):
    value: str = Field(description="Numero da mostrare grande, es. '42', '3,5', '+18%'")
    label: str
    detail: str | None = None


class Figures(Strict):
    type: Literal["figures"]
    items: list[Figure] = Field(min_length=1, max_length=4)


Block = Annotated[
    SceneBlock | ScenePair | Statement | SubHead | Points | Stages | Table | Cards | Steps
    | Timeline | People | Panels | Note | Figures,
    Field(discriminator="type"),
]


class Kpi(Strict):
    value: str
    label: str


class Hero(Strict):
    eyebrow: str | None = None
    title: str = Field(description="Titolo principale; *parola* evidenzia nel colore del brand")
    lead: str | None = None
    kpis: list[Kpi] = Field(default_factory=list, max_length=5)
    scene: Scene | None = None


class Section(Strict):
    id: str = Field(pattern=r"^[a-z0-9-]+$")
    nav: str = Field(description="Etichetta corta nel menu (max 22 caratteri)")
    eyebrow: str | None = None
    title: str
    lead: str | None = None
    tint: bool = False
    blocks: list[Block] = []


class Source(Strict):
    author: str
    title: str


class Closing(Strict):
    title: str = "Grazie."
    subtitle: str | None = None
    sources: list[Source] = Field(default_factory=list, max_length=6)


class Story(Strict):
    lang: str = "it"
    title: str = Field(description="Titolo del documento (tag <title>)")
    hero: Hero
    sections: list[Section] = Field(min_length=1, max_length=10)
    closing: Closing = Closing()


class Options(BaseModel):
    """Scelte dell'utente nell'interfaccia."""

    audience: Literal["executive", "technical", "general"] = "executive"
    length: Literal["short", "medium", "full"] = "medium"
    motion: Literal["off", "subtle", "full"] = "full"
    illustrations: Literal["isometric", "none"] = "isometric"
    language: str = "auto"
    mode: Literal["light", "dark", "auto"] = "auto"
    nav: bool = True
    sources: bool = True
    instructions: str | None = None
