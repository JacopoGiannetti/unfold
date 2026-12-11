"""Modello dati di una dashboard Unfold: tema (stile) e storia (contenuti + visual).

Claude produce JSON conforme a questi modelli; il renderer li trasforma in HTML.
Ogni visual (grafico o schema) è descritto dai suoi dati: il motore JS impagina e anima da solo.
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .svgsafe import clean_svg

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


# ---------------------------------------------------------------- visual
Tone = Literal["accent", "ok", "warn", "bad"]
INTENT = "What the reader must understand at a glance, in one sentence. Write it first: it decides the visual."
UNIT = "Unit of the values, e.g. '%', '€', 'k€', 'ore', 'pz'"


class Series(Strict):
    name: str | None = Field(None, description="Legend label (needed when there are 2+ series)")
    values: list[float | None]


class BarsVisual(Strict):
    """Amounts compared across categories."""
    kind: Literal["bars"]
    intent: str = Field(description=INTENT)
    categories: list[str] = Field(min_length=1, max_length=12)
    series: list[Series] = Field(min_length=1, max_length=4)
    stacked: bool = Field(False, description="Stack the series (composition of each category)")
    unit: str | None = Field(None, description=UNIT)
    highlight: int | None = Field(None, ge=0, description="Index of the category to emphasise")
    sort: bool = Field(False, description="Sort categories by value, largest first")
    orientation: Literal["auto", "horizontal", "vertical"] = "auto"

    @model_validator(mode="after")
    def _check(self):
        for s in self.series:
            if len(s.values) != len(self.categories):
                raise ValueError("bars: every series needs exactly one value per category")
        if self.highlight is not None and self.highlight >= len(self.categories):
            raise ValueError("bars: highlight is out of range")
        return self


class Annotation(Strict):
    at: int = Field(ge=0, description="Index on the x axis")
    label: str


class LineVisual(Strict):
    """A change over time."""
    kind: Literal["line"]
    intent: str = Field(description=INTENT)
    x: list[str] = Field(min_length=2, max_length=36, description="Labels of the x axis (periods)")
    series: list[Series] = Field(min_length=1, max_length=4)
    unit: str | None = Field(None, description=UNIT)
    annotations: list[Annotation] = Field(default_factory=list, max_length=4)
    area: bool | None = Field(None, description="Fill under the line (default: yes with one series)")
    y_min: float | None = Field(None, description="Lower bound of the y axis, if it must not be automatic")

    @model_validator(mode="after")
    def _check(self):
        for s in self.series:
            if len(s.values) != len(self.x):
                raise ValueError("line: every series needs exactly one value per x label")
        for a in self.annotations:
            if a.at >= len(self.x):
                raise ValueError("line: annotation index out of range")
        return self


class Part(Strict):
    label: str
    value: float = Field(ge=0)
    highlight: bool = False


class CenterLabel(Strict):
    value: str
    label: str | None = None


class DonutVisual(Strict):
    """Parts of a whole."""
    kind: Literal["donut"]
    intent: str = Field(description=INTENT)
    parts: list[Part] = Field(min_length=2, max_length=7)
    center: CenterLabel | None = None
    unit: str | None = Field(None, description=UNIT)


class Amount(Strict):
    label: str
    value: float


class WaterfallVisual(Strict):
    """How a total is built or eroded step by step."""
    kind: Literal["waterfall"]
    intent: str = Field(description=INTENT)
    start: Amount
    steps: list[Amount] = Field(min_length=1, max_length=8, description="Deltas: positive adds, negative subtracts")
    end_label: str = Field(description="Label of the resulting total")
    unit: str | None = Field(None, description=UNIT)


class FunnelVisual(Strict):
    """Progressive drop-off between stages."""
    kind: Literal["funnel"]
    intent: str = Field(description=INTENT)
    stages: list[Amount] = Field(min_length=2, max_length=7)
    unit: str | None = Field(None, description=UNIT)


class ProgressItem(Strict):
    label: str
    value: float
    target: float | None = None
    max: float | None = Field(None, description="Full scale (default 100 with unit '%')")
    display: str | None = Field(None, description="Text shown instead of the raw value, e.g. '7 su 10'")


class ProgressVisual(Strict):
    """Progress towards goals or values against a target."""
    kind: Literal["progress"]
    intent: str = Field(description=INTENT)
    items: list[ProgressItem] = Field(min_length=1, max_length=8)
    unit: str | None = Field(None, description=UNIT)


class Axis(Strict):
    label: str | None = None
    low: str | None = Field(None, description="Meaning of the low end, e.g. 'Basso'")
    high: str | None = Field(None, description="Meaning of the high end, e.g. 'Alto'")


class MatrixItem(Strict):
    label: str
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)
    highlight: bool = False


class MatrixVisual(Strict):
    """Items positioned on two criteria (2x2 matrix)."""
    kind: Literal["matrix"]
    intent: str = Field(description=INTENT)
    x_axis: Axis
    y_axis: Axis
    quadrants: list[str] | None = Field(None, min_length=4, max_length=4, description="Top-left, top-right, bottom-left, bottom-right")
    items: list[MatrixItem] = Field(min_length=1, max_length=14)


class FlowNode(Strict):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,24}$")
    label: str
    kind: Literal["start", "step", "decision", "end", "data", "wait"] = "step"
    note: str | None = Field(None, description="Short secondary line: who, where, how long")
    tone: Tone | None = None


class FlowEdge(Strict):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    from_: str = Field(alias="from")
    to: str
    label: str | None = Field(None, description="Condition or what passes, e.g. 'sì', 'no', 'ordine'")


class FlowVisual(Strict):
    """A process with order, branches, decisions and loops (auto layout)."""
    kind: Literal["flow"]
    intent: str = Field(description=INTENT)
    nodes: list[FlowNode] = Field(min_length=2, max_length=14)
    edges: list[FlowEdge] = Field(min_length=1, max_length=22)
    direction: Literal["auto", "right", "down"] = "auto"

    @model_validator(mode="after")
    def _check(self):
        ids = [n.id for n in self.nodes]
        if len(set(ids)) != len(ids):
            raise ValueError("flow: node ids must be unique")
        for e in self.edges:
            if e.from_ not in ids or e.to not in ids:
                raise ValueError(f"flow: edge {e.from_}->{e.to} references an unknown node id")
        return self


class LaneStep(Strict):
    lane: int = Field(ge=0, description="Index in lanes")
    label: str
    note: str | None = None
    tone: Tone | None = None


class SwimlaneVisual(Strict):
    """Who does what: ordered steps across roles, teams or systems."""
    kind: Literal["swimlane"]
    intent: str = Field(description=INTENT)
    lanes: list[str] = Field(min_length=2, max_length=6)
    steps: list[LaneStep] = Field(min_length=2, max_length=12, description="In chronological order")

    @model_validator(mode="after")
    def _check(self):
        if any(s.lane >= len(self.lanes) for s in self.steps):
            raise ValueError("swimlane: a step references a lane index that does not exist")
        return self


class CycleStep(Strict):
    label: str
    note: str | None = None


class CycleVisual(Strict):
    """A repeating, iterative process."""
    kind: Literal["cycle"]
    intent: str = Field(description=INTENT)
    steps: list[CycleStep] = Field(min_length=3, max_length=8)
    center: str | None = Field(None, description="What the cycle produces or revolves around")


class TreeNode(Strict):
    label: str
    note: str | None = None
    children: list[TreeNode] = Field(default_factory=list, max_length=8)


class TreeVisual(Strict):
    """A breakdown, hierarchy or organisation."""
    kind: Literal["tree"]
    intent: str = Field(description=INTENT)
    root: TreeNode

    @model_validator(mode="after")
    def _check(self):
        def walk(n: TreeNode, d: int) -> int:
            if d > 3:
                raise ValueError("tree: at most 3 levels below the root")
            return 1 + sum(walk(c, d + 1) for c in n.children)
        if walk(self.root, 0) > 28:
            raise ValueError("tree: at most 28 nodes")
        if not self.root.children:
            raise ValueError("tree: the root needs children")
        return self


class VennSet(Strict):
    label: str
    note: str | None = None


class VennVisual(Strict):
    """Overlap between two or three groups."""
    kind: Literal["venn"]
    intent: str = Field(description=INTENT)
    sets: list[VennSet] = Field(min_length=2, max_length=3)
    overlap: str | None = Field(None, description="What lives in the intersection of all sets")


class Layer(Strict):
    label: str
    items: list[str] = Field(default_factory=list, max_length=6)
    note: str | None = None
    highlight: bool = False


class LayersVisual(Strict):
    """Levels built on each other: architecture, stack, maturity, priorities. Top first."""
    kind: Literal["layers"]
    intent: str = Field(description=INTENT)
    layers: list[Layer] = Field(min_length=2, max_length=7)
    shape: Literal["stack", "pyramid"] = "stack"


class GanttTask(Strict):
    label: str
    start: int = Field(ge=0, description="Index in periods")
    end: int = Field(ge=0, description="Index in periods (inclusive)")
    milestone: bool = False
    group: str | None = Field(None, description="Workstream; tasks of the same group share a color")
    tone: Tone | None = None


class GanttVisual(Strict):
    """A plan over time with parallel workstreams."""
    kind: Literal["gantt"]
    intent: str = Field(description=INTENT)
    periods: list[str] = Field(min_length=2, max_length=24)
    tasks: list[GanttTask] = Field(min_length=1, max_length=14)
    now: int | None = Field(None, ge=0, description="Index of the current period, if the source says where we are")

    @model_validator(mode="after")
    def _check(self):
        n = len(self.periods)
        for t in self.tasks:
            if t.start > t.end or t.end >= n:
                raise ValueError(f"gantt: task '{t.label}' must have start <= end < {n}")
        if self.now is not None and self.now >= n:
            raise ValueError("gantt: now is out of range")
        return self


class RadialNode(Strict):
    label: str
    note: str | None = None


class RadialVisual(Strict):
    """One center connected to many: ecosystem, stakeholders, sources, channels."""
    kind: Literal["radial"]
    intent: str = Field(description=INTENT)
    center: str
    nodes: list[RadialNode] = Field(min_length=3, max_length=8)
    links: Literal["out", "in", "both", "none"] = Field("out", description="Direction of what flows between center and nodes")


class CustomVisual(Strict):
    """A diagram drawn by hand as SVG, for ideas that no other kind expresses."""
    kind: Literal["custom"]
    intent: str = Field(description=INTENT)
    svg: str = Field(max_length=60000, description="One <svg viewBox='0 0 W H'> element, rules in the guide")
    steps: int = Field(0, ge=0, le=12, description="Number of data-step groups to cycle through (0 = no loop)")

    @field_validator("svg")
    @classmethod
    def _safe(cls, v: str) -> str:
        return clean_svg(v)


Visual = Annotated[
    BarsVisual | LineVisual | DonutVisual | WaterfallVisual | FunnelVisual | ProgressVisual | MatrixVisual
    | FlowVisual | SwimlaneVisual | CycleVisual | TreeVisual | VennVisual | LayersVisual | GanttVisual
    | RadialVisual | CustomVisual,
    Field(discriminator="kind"),
]


# ---------------------------------------------------------------- scene animate
class SceneStep(Strict):
    title: str = Field(description="2-5 words")
    text: str | None = Field(None, description="≤ 20 words")


# ---------------------------------------------------------------- scene parametriche (Motion veloce)
Tone = Literal["accent", "ok", "warn", "bad"]
Place = Literal["desk", "counter", "kitchen", "table", "monitor", "servers", "shelves", "archive", "bed", "pallets", "crates",
                "tank", "bins", "vault", "street", "park", "sign",
                "house", "office", "hospital", "school", "factory", "warehouse", "shop", "townhall", "tower", "barn",
                "truck", "van", "car", "bus", "ambulance", "forklift", "tractor"]
SceneIcon = Literal["check", "cross", "plus", "warn", "clock", "euro", "phone", "mail", "chip", "leaf", "heart", "home", "user",
                    "star", "lock", "bolt", "doc", "cart", "pin", "search", "signal", "truck", "eye", "gear", "flag", "bell"]


PropKind = Literal[
    "desk", "table", "roundtable", "chair", "sofa", "bed", "counter", "register", "shelf", "bookcase", "locker", "plant",
    "whiteboard", "chart", "screen", "tvwall", "calendar", "clock", "printer", "stove", "fridge", "inbox", "files", "podium", "door",
    "machine", "conveyor", "robotarm", "pallet", "crates", "barrels", "tank", "bins", "cones", "scanner", "cart", "lab",
    "servers", "database", "antenna", "cloud", "solar", "vault", "atm", "coins", "medcabinet", "monitor",
    "tree", "pine", "bush", "lamp", "bench", "mailbox", "stall", "fountain", "flag", "signpost", "busstop", "trafficlight",
    "truck", "van", "car", "bus", "tanker", "ambulance", "bike", "forklift", "tractor", "garbage"]
Slot = Literal["bl", "b", "br", "l", "c", "r"]
Pose = Literal["stand", "laptop", "point", "clipboard", "phone", "carry", "wave", "sit"]
HeroKind = Literal["person", "document", "parcel", "crate", "coins", "data", "message", "dish", "ticket", "card",
                   "truck", "van", "car", "bus", "ambulance", "bike", "forklift", "tractor"]


class SpecActor(Strict):
    role: Literal["doctor", "nurse", "operator"] | None = None
    pose: Pose = "stand"
    hat: Literal["helmet", "cap", "nurse"] | None = None
    count: int = Field(1, ge=1, le=3)


class SpecProp(Strict):
    kind: PropKind
    slot: Slot | None = Field(None, description="Where it stands: back row bl, b, br; middle row l, c, r. One thing per slot")
    tone: Tone | None = Field(None, description="Colour accent, only where the object has one")
    text: str | None = Field(None, max_length=12, description="Text on a screen, whiteboard, signpost or tank")
    mode: Literal["flat", "up", "down", "spike"] | None = Field(None, description="Only for kind=chart: the shape of the line at the start")


class SpecPerson(Strict):
    slot: Slot | None = Field(None, description="Put a person in the same slot as a desk, table, counter, register, stove or lab and they work at it")
    pose: Pose = "stand"
    role: Literal["doctor", "nurse", "operator"] | None = Field(None, description="Uniform, only when it applies")
    hat: Literal["helmet", "cap", "nurse"] | None = None
    tone: Tone | None = Field(None, description="Shirt colour, to tell groups apart")


class SpecStation(Strict):
    label: str = Field(max_length=18, description="Name of the place or phase, 1-2 words, written on the floor")
    base: Literal["zone", "solid", "lawn", "water"] = Field("zone", description="The floor of this area: zone (indoor area), solid (highlighted area), lawn (outdoors, green), water")
    place: Place | None = Field(None, description="Optional landmark at the back: a building (house, office, hospital, school, factory, warehouse, shop, townhall, tower, barn). It fills the whole back row")
    sign: str | None = Field(None, max_length=14, description="Text on the building, only if it adds meaning")
    props: list[SpecProp] = Field(default_factory=list, max_length=5, description="The objects that make this place recognisable: 2-4 per station")
    people: list[SpecPerson] = Field(default_factory=list, max_length=4, description="Who is here")
    actor: SpecActor | None = Field(None, description="Deprecated, leave out: use people")


class SpecHero(Strict):
    kind: HeroKind = Field(description="What travels through the process: the thing the eye follows")
    label: str = Field(max_length=18, description="What it is called at the start, 1-2 words: 'Order', 'Patient', 'Invoice'")
    pose: Literal["stand", "carry", "phone", "clipboard"] | None = Field(None, description="Only for kind=person")
    role: Literal["doctor", "nurse", "operator"] | None = None
    hat: Literal["helmet", "cap", "nurse"] | None = None


class SpecMark(Strict):
    text: str = Field(max_length=20, description="A label that appears above the station and stays: 'Approved', 'In stock'")
    tone: Tone = "accent"
    icon: SceneIcon | None = None


class SpecCounter(Strict):
    value: float = Field(description="A number that is in the source. The counter ticks up to it")
    label: str = Field(max_length=22, description="What the number measures")
    prefix: str | None = Field(None, max_length=3)
    suffix: str | None = Field(None, max_length=8)
    tone: Tone = "accent"
    icon: SceneIcon | None = None


class SpecSend(Strict):
    to: int = Field(ge=0, le=5, description="Index of the station that receives it")
    kind: Literal["message", "document", "parcel", "coins", "data", "beam"] = Field("message", description="What flies there. beam is a signal line")
    label: str | None = Field(None, max_length=18, description="A label that lands there and stays: 'Notified', 'Paid'")
    tone: Tone | None = None


class SpecStack(Strict):
    kind: Literal["crate", "document", "coins"] = "crate"
    n: int = Field(4, ge=1, le=8)


class SpecBadge(Strict):
    icon: SceneIcon = "check"
    tone: Tone = "ok"


class SpecBeat(Strict):
    at: int = Field(ge=0, le=5, description="Index of the station where this step happens")
    status: str | None = Field(None, max_length=18, description=(
        "New state of the protagonist after this step, written on the label it carries: 'Checked', 'Severity 1', 'Paid'"))
    tone: Tone | None = Field(None, description="Colour the protagonist takes with the new status")
    becomes: HeroKind | None = Field(None, description=(
        "The protagonist changes form here: an order (ticket) becomes a dish, then a parcel on a bike; a request (document) becomes a card"))
    mark: SpecMark | None = None
    counter: SpecCounter | None = None
    timer: str | None = Field(None, max_length=14, description="A time limit or wait shown as a filling bar: '5 min', '2 days'")
    say: str | None = Field(None, max_length=24, description="What the first person at the station says, 1-3 words")
    branch: str | None = Field(None, max_length=18, description=(
        "A decision: the name of the side outcome where the other cases go ('Rejected', 'Team ticket'). "
        "A grey copy leaves the path there while the protagonist goes on"))
    zone: Tone | None = Field(None, description="The floor of the station turns this colour and stays: the area is now in this state")
    chart: Literal["flat", "up", "down", "spike"] | None = Field(None, description="The chart props of the station change shape: errors spike, sales go up")
    stack: SpecStack | None = Field(None, description="Things pile up at the station during the step: stock arriving, files to process, money collected")
    send: SpecSend | None = Field(None, description="Something leaves this station for another one: a notification to the customer, a payment to the supplier")
    badge: SpecBadge | None = Field(None, description="An icon pops over every person of the station: they are informed, trained, approved")


class MotionSpec(Strict):
    """A process as a staged scene: a protagonist moves through 3-6 composed places, and something happens at each step."""

    shape: Literal["line", "rows", "islands", "loop", "hub"] = Field(description=(
        "line: stations in one diagonal row, the classic process. rows: two staggered rows with a path that zig-zags, good for 5-6 stations "
        "and journeys through a city or a building. islands: every station is its own floating platform, good for separate teams, "
        "systems or companies. loop: a cycle that comes back to the start. hub: one centre (station 0) that sends work out and gets it back"))
    setting: Literal["outdoor", "indoor", "plain"] = Field("outdoor", description="indoor: one room with walls and windows. outdoor: trees and street lamps. plain: nothing around")
    link: Literal["path", "road", "belt", "none"] | None = Field(None, description=(
        "What connects the stations: path (walkway), road (for vehicles), belt (a conveyor that carries the protagonist: production, logistics), none"))
    focus: bool = Field(True, description="true: the stations that are not active fade back, so the eye stays on the step")
    hero: SpecHero
    stations: list[SpecStation] = Field(min_length=3, max_length=6)
    beats: list[SpecBeat] = Field(min_length=3, max_length=6, description="One per step, same order and same count as the steps")
    center: str | None = Field(None, max_length=16, description="Deprecated, leave out")

    @model_validator(mode="after")
    def _within(self):
        n = len(self.stations)
        for b in self.beats:
            if b.at >= n:
                raise ValueError(f"beat.at={b.at} but there are only {n} stations (0-based)")
            if b.send and b.send.to >= n:
                raise ValueError(f"send.to={b.send.to} but there are only {n} stations (0-based)")
        return self


# ---------------------------------------------------------------- scena a pianta libera (Motion composto)
ObjKind = Literal[
    "desk", "table", "roundtable", "chair", "sofa", "bed", "counter", "register", "shelf", "bookcase", "locker", "plant",
    "whiteboard", "chart", "screen", "tvwall", "calendar", "clock", "printer", "stove", "fridge", "inbox", "files", "podium", "door",
    "machine", "conveyor", "robotarm", "pallet", "crates", "barrels", "tank", "bins", "cones", "scanner", "cart", "lab",
    "servers", "database", "antenna", "cloud", "solar", "vault", "atm", "coins", "medcabinet", "monitor",
    "tree", "pine", "bush", "lamp", "bench", "mailbox", "stall", "fountain", "flag", "signpost", "busstop", "trafficlight",
    "truck", "van", "car", "bus", "tanker", "ambulance", "bike", "forklift", "tractor", "garbage",
    "house", "office", "hospital", "school", "factory", "warehouse", "shop", "townhall", "tower", "barn"]
ZoneKind = Literal["room", "open", "solid", "yard", "lawn", "water", "street"]
ZoneId = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,15}$")]


class PlanObject(Strict):
    kind: ObjKind
    x: float = Field(ge=0, le=16, description="Cells from the left edge of the zone")
    y: float = Field(ge=0, le=16, description="Cells from the back edge of the zone (0 = back, bigger = nearer the viewer)")
    tone: Tone | None = None
    text: str | None = Field(None, max_length=12, description="Text on a screen, whiteboard, signpost, tank or building")
    mode: Literal["flat", "up", "down", "spike"] | None = Field(None, description="Only for chart: the line at the start")


class PlanPerson(Strict):
    x: float = Field(ge=0, le=16)
    y: float = Field(ge=0, le=16)
    pose: Pose = "stand"
    role: Literal["doctor", "nurse", "operator"] | None = None
    hat: Literal["helmet", "cap", "nurse"] | None = None
    tone: Tone | None = Field(None, description="Shirt colour, to tell groups apart")


class PlanZone(Strict):
    id: ZoneId
    label: str = Field(max_length=20, description="Name written on the floor, 1-2 words")
    kind: ZoneKind = Field(description=(
        "room: indoor, with two walls. open: an outlined area. solid: a highlighted area. yard: paved outdoor ground. "
        "lawn: grass. water: sea, river, pool. street: a strip of road (make it long and thin)"))
    x: int = Field(ge=0, le=26, description="Left edge, in cells")
    y: int = Field(ge=0, le=20, description="Back edge, in cells")
    w: int = Field(ge=2, le=14, description="Width in cells")
    h: int = Field(ge=2, le=12, description="Depth in cells")
    tone: Tone | None = None
    hidden: bool = Field(False, description="true: the zone does not exist until a `reveal` action shows it")
    brief: str | None = Field(None, max_length=240, description="What this place is and what must be in it, for the set dresser")
    objects: list[PlanObject] = Field(default_factory=list, max_length=10)
    people: list[PlanPerson] = Field(default_factory=list, max_length=6)


class PlanLink(Strict):
    from_: ZoneId = Field(alias="from")
    to: ZoneId
    kind: Literal["path", "road", "belt", "corridor", "bridge"] = "path"
    stream: Literal["crates", "docs", "cars", "dots"] | None = Field(None, description="A continuous flow of small things along the link, as background life")

    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class PlanMover(Strict):
    id: ZoneId
    kind: HeroKind
    label: str = Field(max_length=18, description="The label it carries at the start")
    at: ZoneId = Field(description="Zone where it starts")
    tone: Tone | None = None
    hidden: bool = Field(False, description="true: it is not there until an `appear` action")
    pose: Literal["stand", "carry", "phone", "clipboard"] | None = None
    role: Literal["doctor", "nurse", "operator"] | None = None
    hat: Literal["helmet", "cap", "nurse"] | None = None


class PlanAction(Strict):
    do: Literal["move", "state", "appear", "leave", "split", "mark", "counter", "timer", "say", "light", "chart", "send", "stack", "badge", "reveal"]
    who: ZoneId | None = Field(None, description="Mover id: for move, state, appear, leave, split")
    at: ZoneId | None = Field(None, description="Zone id: for mark, counter, timer, say, light, chart, send (the origin), stack, badge, reveal")
    to: ZoneId | None = Field(None, description="Destination zone: for move, split, send")
    with_: bool = Field(False, alias="with", description="true: starts together with the previous action instead of after it")
    text: str | None = Field(None, max_length=24, description="mark, timer ('5 min'), say (1-3 words)")
    status: str | None = Field(None, max_length=18, description="state: the new label of the mover")
    becomes: HeroKind | None = Field(None, description="state: the mover changes form")
    tone: Tone | None = None
    icon: SceneIcon | None = None
    value: float | None = Field(None, description="counter: a number from the source")
    label: str | None = Field(None, max_length=22, description="counter: what it measures. send, split: a label that stays at the destination")
    prefix: str | None = Field(None, max_length=3)
    suffix: str | None = Field(None, max_length=8)
    mode: Literal["flat", "up", "down", "spike"] | None = Field(None, description="chart")
    kind: Literal["message", "document", "parcel", "coins", "data", "beam", "crate"] | None = Field(None, description="send: what flies. stack: crate, document or coins")
    n: int | None = Field(None, ge=1, le=8, description="stack: how many")

    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class PlanStep(Strict):
    focus: list[ZoneId] | Literal["all"] | None = Field(None, description=(
        "Where the camera looks: 'all' for the whole scene, or the zones to frame. Leave out to frame the zones the actions touch"))
    actions: list[PlanAction] = Field(min_length=1, max_length=8)


class ScenePlan(Strict):
    """A process staged on a free floor plan."""

    ground: Literal["table", "islands", "none"] = Field("table", description="table: one base under everything. islands: every zone floats on its own platform. none: no base")
    zones: list[PlanZone] = Field(min_length=2, max_length=9)
    links: list[PlanLink] = Field(default_factory=list, max_length=12)
    movers: list[PlanMover] = Field(min_length=1, max_length=5)
    steps: list[PlanStep] = Field(min_length=3, max_length=6)
    camera: Literal["follow", "wide"] = "follow"
    dim: bool = True
    trail: bool = Field(False, description="true: paths are drawn only where movers travel, and the main mover's route stays traced")
    travel: Literal["path", "road", "belt"] = "path"

    @model_validator(mode="after")
    def _consistent(self):
        ids = [z.id for z in self.zones]
        if len(set(ids)) != len(ids):
            raise ValueError("zone ids must be unique")
        movers = {m.id for m in self.movers}
        zs = set(ids)
        for i, a in enumerate(self.zones):
            for b in self.zones[i + 1:]:
                if a.x < b.x + b.w and b.x < a.x + a.w and a.y < b.y + b.h and b.y < a.y + a.h:
                    raise ValueError(f"zones '{a.id}' and '{b.id}' overlap: move or shrink one (leave at least 1 free cell between zones)")
        for l in self.links:
            if l.from_ not in zs or l.to not in zs:
                raise ValueError(f"link {l.from_}->{l.to}: unknown zone id")
        for m in self.movers:
            if m.at not in zs:
                raise ValueError(f"mover '{m.id}' starts in unknown zone '{m.at}'")
        for n, st in enumerate(self.steps):
            if isinstance(st.focus, list):
                for f in st.focus:
                    if f not in zs:
                        raise ValueError(f"step {n + 1}: focus on unknown zone '{f}'")
            for a in st.actions:
                if a.do in ("move", "state", "appear", "leave", "split") and a.who not in movers:
                    raise ValueError(f"step {n + 1}: action '{a.do}' needs `who` = a mover id (one of {sorted(movers)})")
                if a.do in ("mark", "counter", "timer", "say", "light", "chart", "send", "stack", "badge", "reveal") and a.at not in zs:
                    raise ValueError(f"step {n + 1}: action '{a.do}' needs `at` = a zone id (one of {sorted(zs)})")
                if a.do in ("move", "split", "send") and a.to not in zs:
                    raise ValueError(f"step {n + 1}: action '{a.do}' needs `to` = a zone id (one of {sorted(zs)})")
        return self


class LayoutZone(Strict):
    id: ZoneId
    label: str = Field(max_length=20, description="Name written on the floor, 1-2 words")
    kind: ZoneKind = Field(description=(
        "room: indoor, with two walls. open: an outlined area. solid: a highlighted area. yard: paved outdoor ground. "
        "lawn: grass. water: sea, river, pool. street: a strip of road (make it long and thin)"))
    x: int = Field(ge=0, le=26, description="Left edge, in cells")
    y: int = Field(ge=0, le=20, description="Back edge, in cells (bigger = nearer the viewer)")
    w: int = Field(ge=2, le=14, description="Width in cells")
    h: int = Field(ge=2, le=12, description="Depth in cells")
    tone: Tone | None = None
    hidden: bool = Field(False, description="true: the zone does not exist until the story reveals it")
    brief: str = Field(max_length=240, description="For the set dresser: what this place is, which objects it must contain, who is there")


class LayoutPlan(Strict):
    """Step 1 of composed Motion: the structure of the story and the floor plan."""

    lang: str = Field("en", description="Language of every label, e.g. 'it', 'en'")
    title: str = Field(description="What the animation explains, ≤ 8 words, a statement")
    lead: str | None = Field(None, description="One sentence of context, ≤ 25 words")
    alt: str = Field(description="One sentence: what the animation shows (accessibility)")
    steps: list[SceneStep] = Field(min_length=3, max_length=6, description="The beats, in order. Shown as captions in sync")
    beats: list[str] = Field(min_length=3, max_length=6, description=(
        "One per step, same order: what the viewer sees happen, naming the zones and movers involved. Direction for the choreographer"))
    ground: Literal["table", "islands", "none"] = "table"
    travel: Literal["path", "road", "belt"] = Field("path", description="How the route between zones is drawn: path (walkway), road (vehicles), belt (a conveyor carrying the object)")
    zones: list[LayoutZone] = Field(min_length=2, max_length=6)
    movers: list[PlanMover] = Field(min_length=1, max_length=2, description="The protagonist first. A second mover only if the source has a second case with a different outcome")

    @model_validator(mode="after")
    def _consistent(self):
        if len(self.beats) != len(self.steps):
            raise ValueError(f"{len(self.steps)} steps but {len(self.beats)} beats: one beat per step")
        ids = [z.id for z in self.zones]
        if len(set(ids)) != len(ids):
            raise ValueError("zone ids must be unique")
        for i, a in enumerate(self.zones):
            for b in self.zones[i + 1:]:
                if a.x < b.x + b.w + 1 and b.x < a.x + a.w + 1 and a.y < b.y + b.h + 1 and b.y < a.y + a.h + 1:
                    raise ValueError(f"zones '{a.id}' and '{b.id}' overlap or touch: leave at least 1 free cell between zones")
        if max(z.x + z.w for z in self.zones) - min(z.x for z in self.zones) > 26 or max(z.y + z.h for z in self.zones) - min(z.y for z in self.zones) > 18:
            raise ValueError("the plan is too large: keep everything within 26 x 18 cells")
        zs = set(ids)
        for m in self.movers:
            if m.at not in zs:
                raise ValueError(f"mover '{m.id}' starts in unknown zone '{m.at}'")
        return self


class Dressing(Strict):
    """Step 2 of composed Motion: what is inside one zone."""

    objects: list[PlanObject] = Field(default_factory=list, max_length=6)
    people: list[PlanPerson] = Field(default_factory=list, max_length=3)


class Choreography(Strict):
    """Step 3 of composed Motion: what happens at each step."""

    steps: list[PlanStep] = Field(min_length=3, max_length=6)
    camera: Literal["follow", "wide"] = "follow"

    @model_validator(mode="after")
    def _simple(self):
        for n, st in enumerate(self.steps):
            if len(st.actions) > 4:
                raise ValueError(f"step {n + 1} has {len(st.actions)} actions: keep at most 3 (4 only if two happen together). One idea per step")
        return self


class MotionDoc(Strict):
    """A whole composed animation: captions and scene. Used when the user asks for a change in chat."""

    lang: str = "en"
    title: str
    lead: str | None = None
    alt: str
    steps: list[SceneStep] = Field(min_length=3, max_length=6)
    plan: ScenePlan

    @model_validator(mode="after")
    def _paired(self):
        if len(self.steps) != len(self.plan.steps):
            raise ValueError(f"{len(self.steps)} captions but {len(self.plan.steps)} plan steps: they must match one to one")
        return self


class DocEdit(Strict):
    note: str = Field(description="One short sentence to the user saying what changed, in the user's language")
    doc: MotionDoc = Field(description="The complete animation after the change")
    accent: str | None = Field(None, pattern=r"^#[0-9A-Fa-f]{6}$", description="New accent colour, only if the user asks for a colour change")
    mode: Literal["light", "dark"] | None = Field(None, description="Only if the user asks for a light or dark background")


class Scene(Strict):
    """An animated isometric illustration designed for this content. The scene designer writes its code from the brief."""
    brief: str = Field(min_length=80, max_length=3500, description=(
        "Art direction for the scene designer, written like a director's brief: the setting, every actor and object, "
        "what moves from where to where, what changes state and when, the real labels and numbers to show, "
        "and one beat per step. Include the facts it needs: the designer does not see the document."))
    alt: str = Field(description="One sentence: what the animation shows (accessibility)")
    steps: list[SceneStep] = Field(default_factory=list, max_length=6, description=(
        "Narrative beats shown as cards under the scene and lit in sync with the animation. 0 or 3-5."))
    code: str | None = Field(None, max_length=80000, description="Leave out: written later by the scene designer")
    spec: MotionSpec | None = Field(None, description="Leave out: set only by the fast Motion path")
    plan: ScenePlan | None = Field(None, description="Leave out: set only by the composed Motion path")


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


class VisualBlock(Strict):
    type: Literal["visual"]
    caption: Caption | None = None
    visual: Visual
    source: str | None = None


class VisualPairItem(Strict):
    caption: Caption | None = None
    visual: Visual


class VisualPair(Strict):
    type: Literal["visual_pair"]
    items: list[VisualPairItem] = Field(min_length=2, max_length=2)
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
    sync: bool = Field(False, description="Light up in step with the flow/swimlane/cycle/radial visual right before")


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
    SceneBlock | VisualBlock | VisualPair | Statement | SubHead | Points | Stages | Table | Cards | Steps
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
    scene: Scene | None = Field(None, description="The animated picture of the whole story (preferred); steps are not shown in the hero")
    visual: Visual | None = Field(None, description="A chart instead of a scene, when the headline is a number")

    @model_validator(mode="after")
    def _one_art(self):
        if self.scene and self.visual:
            self.visual = None
        return self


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
    lang: str = "en"
    title: str = Field(description="Titolo del documento (tag <title>)")
    hero: Hero
    sections: list[Section] = Field(min_length=1, max_length=10)
    closing: Closing = Closing()


class MotionPlan(Strict):
    """Unfold Motion: one process told as a single animated scene."""

    lang: str = Field("en", description="Language of every label, e.g. 'it', 'en'")
    title: str = Field(description="What the animation explains, ≤ 8 words, a statement")
    lead: str | None = Field(None, description="One sentence of context, ≤ 25 words")
    scene: Scene


class FastPlan(Strict):
    """Unfold Motion, fast path: the process as a parametric journey scene. No code is written."""

    lang: str = Field("en", description="Language of every label, e.g. 'it', 'en'")
    title: str = Field(description="What the animation explains, ≤ 8 words, a statement")
    lead: str | None = Field(None, description="One sentence of context, ≤ 25 words")
    alt: str = Field(description="One sentence: what the animation shows (accessibility)")
    steps: list[SceneStep] = Field(min_length=3, max_length=6, description="The beats, in order. Shown as captions in sync")
    spec: MotionSpec

    @model_validator(mode="after")
    def _paired(self):
        if len(self.steps) != len(self.spec.beats):
            raise ValueError(f"{len(self.steps)} steps but {len(self.spec.beats)} beats: there must be exactly one beat per step")
        return self


class FastEdit(Strict):
    """A change to a fast Motion animation, asked in chat."""

    note: str = Field(description="One short sentence to the user saying what changed, in the user's language")
    plan: FastPlan = Field(description="The complete plan after the change")
    accent: str | None = Field(None, pattern=r"^#[0-9A-Fa-f]{6}$", description="New accent colour, only if the user asks for a colour change")
    mode: Literal["light", "dark"] | None = Field(None, description="Only if the user asks for a light or dark background")
    custom: bool = Field(False, description=(
        "true only if the request cannot be met with stations, protagonist and step events: "
        "the scene is then redrawn from scratch, which takes minutes"))


class ReviewPatch(Strict):
    """Correzioni della revisione visiva: solo le parti che cambiano, non l'intera storia."""

    hero: Hero | None = Field(None, description="The complete corrected hero, only if it changes")
    sections: list[Section] = Field(default_factory=list, description="Complete corrected sections (same id), only those that change")
    remove: list[str] = Field(default_factory=list, description="Ids of sections to delete")
    closing: Closing | None = None


def apply_patch(story: Story, patch: ReviewPatch) -> Story:
    data = story.model_dump(by_alias=True, exclude_none=True)
    if patch.hero:
        data["hero"] = patch.hero.model_dump(by_alias=True, exclude_none=True)
    fixed = {s.id: s.model_dump(by_alias=True, exclude_none=True) for s in patch.sections}
    gone = set(patch.remove) - set(fixed)
    secs = [fixed.get(s["id"], s) for s in data["sections"] if s["id"] not in gone]
    data["sections"] = secs or data["sections"]
    if patch.closing:
        data["closing"] = patch.closing.model_dump(by_alias=True, exclude_none=True)
    return Story.model_validate(data)


def _strip_code(data):
    if isinstance(data, dict):
        return {k: _strip_code(v) for k, v in data.items() if k != "code"}
    if isinstance(data, list):
        return [_strip_code(v) for v in data]
    return data


def story_json(story: Story) -> str:
    """JSON della storia per i prompt di testo: senza il codice delle scene, che resta al designer."""
    import json
    return json.dumps(_strip_code(story.model_dump(by_alias=True, exclude_none=True)), ensure_ascii=False)


class Options(BaseModel):
    """Scelte dell'utente nell'interfaccia."""

    product: Literal["report", "motion"] = Field("report", description="report: dashboard dei numeri; motion: una sola animazione da esportare in video")
    preset: str | None = Field(None, description="Stile pronto (vedi presets.py); ignorato se c'è un brand kit")
    kit: str | None = Field(None, description="Id del brand kit salvato dall'utente")
    density: Literal["minimal", "balanced", "detailed"] = "balanced"
    craft: Literal["fast", "custom"] = Field("fast", description="Motion: fast = scena parametrica (secondi); custom = scena scritta su misura (minuti)")
    audience: Literal["executive", "technical", "general"] = "executive"
    length: Literal["short", "medium", "full"] = "medium"
    motion: Literal["off", "subtle", "full"] = "full"
    illustrations: Literal["auto", "charts", "none", "isometric"] = Field("auto", description="auto: scene animate e grafici; charts: solo grafici; none: niente")
    language: str = "auto"
    mode: Literal["light", "dark", "auto"] = "auto"
    nav: bool = True
    sources: bool = True
    instructions: str | None = None
