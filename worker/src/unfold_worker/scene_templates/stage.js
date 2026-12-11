// Scena composta: il modello sceglie impianto, ambienti, oggetti, persone ed eventi da un catalogo;
// qui c'è il catalogo e la regia. SPEC (definito sopra questo codice) dice cosa mostrare. Nessuna chiamata al modello.

const S = SPEC, ST = S.stations || [], N = ST.length, BEATS = S.beats || [], c = U.c, shape = S.shape || "line";
const TONES = { accent: c.accent, ok: c.ok, warn: c.warn, bad: c.bad, muted: c.muted };
const col = t => TONES[t] || c.accent;
const VEH = ["truck", "van", "car", "bus", "tanker", "ambulance", "bike", "forklift", "tractor", "garbage"];
const BUILD = ["house", "office", "hospital", "school", "factory", "warehouse", "shop", "townhall", "tower", "barn"];
const E = (x, y, draw, bias) => U.ent(x, y, 0, draw, { bias: bias || 0 });
const face = (q, x0, x1, y, z0, z1, a) => U.poly(q, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], a);

// ---------- catalogo degli oggetti di scena: ognuno è (x, y, opzioni) → entità (o lista)
const CHART = { flat: [30, 33, 29, 34, 31, 33, 30, 34, 32], up: [26, 28, 31, 30, 36, 40, 44, 50, 56], down: [56, 52, 46, 47, 40, 36, 31, 28, 26], spike: [30, 33, 29, 34, 31, 36, 62, 56, 60] };
const PROPS = {
  desk: (x, y) => U.desk(x, y, { w: 46 }),
  table: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 30); [[-24, -11], [21, -11], [-24, 8], [21, 8]].forEach(p => U.box(q, p[0], p[1], 0, 3, 3, 15, "grey")); U.box(q, -26, -13, 15, 52, 26, 3, "wood"); }),
  roundtable: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 30); U.cyl(q, 0, 0, 0, 5, 14, "dark"); U.cyl(q, 0, 0, 14, 26, 4, "wood"); }, -1),
  chair: (x, y) => E(x, y, q => { U.box(q, -8, -8, 0, 16, 16, 10, "grey"); U.box(q, -8, -8, 10, 16, 3, 14, "grey"); }),
  sofa: (x, y, o) => E(x, y, q => { const p = U.solid(col(o.tone), true); U.shadow(q, 0, 0, 34); U.box(q, -26, -12, 0, 52, 24, 9, p); U.box(q, -26, -12, 9, 52, 7, 13, p); U.box(q, -26, -5, 9, 7, 17, 6, p); U.box(q, 19, -5, 9, 7, 17, 6, p); }),
  bed: (x, y, o) => U.bed(x, y, { color: o.tone ? U.solid(col(o.tone), true) : "soft" }),
  counter: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 40); U.box(q, -38, -10, 0, 76, 20, 23, "wood"); U.box(q, -40, -12, 23, 80, 24, 3, "paper"); }),
  register: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 30); U.box(q, -26, -10, 0, 52, 20, 22, "wood"); U.box(q, -28, -12, 22, 56, 24, 3, "paper"); U.box(q, -8, -6, 25, 16, 12, 8, "dark"); U.box(q, -6, -2, 33, 12, 2, 9, "dark"); face(q, -5, 5, 0.2, 34.5, 40.5, { fill: c.ok }); }),
  shelf: (x, y) => U.shelf(x, y, { w: 70, d: 20, h: 60, levels: 3, kind: "boxes" }),
  bookcase: (x, y) => U.shelf(x, y, { w: 64, d: 16, h: 60, levels: 4, kind: "books" }),
  locker: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 26); [-22, -7, 8].forEach((dx, i) => { U.box(q, dx, -8, 0, 14, 16, 50, i % 2 ? "soft" : "grey"); face(q, dx + 3, dx + 11, 8.2, 38, 42, { fill: c.muted, opacity: 0.5 }); }); }),
  plant: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 9); U.cyl(q, 0, 0, 0, 6, 9, "paper"); U.cyl(q, 0, 0, 9, 9, 12, "leaf"); U.cyl(q, 0, 0, 21, 6, 9, "leaf"); }),
  whiteboard: (x, y, o) => E(x, y, q => { U.shadow(q, 0, 0, 30); U.box(q, -26, -2, 0, 3, 3, 16, "grey"); U.box(q, 23, -2, 0, 3, 3, 16, "grey"); U.box(q, -30, -2, 16, 60, 3, 38, "paper"); [[46, 30], [40, 22], [34, 34], [28, 16]].forEach((l, i) => face(q, -24, -24 + l[1], 1.2, l[0], l[0] + 2.4, { fill: i ? c.muted : col(o.tone), opacity: i ? 0.45 : 1 })); if (o.text) U.isoText(q, String(o.text).slice(0, 12), -24, 1.4, 20, "left", { "font-size": 6, fill: c.deep }); }),
  chart: (x, y, o) => { const out = [E(x, y, q => { U.shadow(q, 0, 0, 32); U.box(q, -28, -2, 0, 3, 3, 16, "dark"); U.box(q, 25, -2, 0, 3, 3, 16, "dark"); U.box(q, -34, -3, 16, 68, 4, 52, "dark"); [30, 42, 54].forEach(z => U.line3(q, [[-29, 1.2, z], [29, 1.2, z]], { stroke: c.muted, "stroke-width": 0.8, opacity: 0.4 })); }, -1)];
    out.lines = {}; Object.keys(CHART).forEach(m => { out.lines[m] = E(x, y, q => U.line3(q, CHART[m].map((z, i) => [-28 + i * 7, 1.4, z]), { stroke: m === "spike" || m === "down" ? c.bad : m === "up" ? c.ok : c.accent, "stroke-width": 3, fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round" }), 1).hide(); out.push(out.lines[m]); });
    out.mode = function (m) { Object.keys(this.lines).forEach(k => this.lines[k].show(k === m)); }; out.mode(o.mode || "flat"); return out; },
  screen: (x, y, o) => U.screen(x, y, { w: 62, h: 40, text: o.text || "", color: o.tone ? col(o.tone) : undefined }),
  tvwall: (x, y, o) => [-30, 0, 30].map((dx, i) => U.screen(x + dx, y, { w: 27, h: 22, stand: true, color: i === 1 && o.tone ? col(o.tone) : undefined })),
  calendar: (x, y, o) => E(x, y, q => { U.shadow(q, 0, 0, 16); U.box(q, -2, -2, 0, 4, 4, 18, "grey"); U.box(q, -19, -2, 18, 38, 3, 36, "paper"); U.box(q, -19, -2, 54, 38, 3, 9, U.solid(col(o.tone || "bad"))); for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) U.box(q, -15 + k * 8, 1, 23 + r * 9, 5, 0.5, 5, k + r * 4 < 5 ? "strong" : "grey"); }),
  clock: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 8); U.box(q, -1.5, -1.5, 0, 3, 3, 40, "grey"); U.disc(q, "xz", 0, 2, 50, 13, { fill: c.paper, stroke: c.ink, "stroke-width": 2 }); U.line3(q, [[0, 2.4, 50], [0, 2.4, 58]], { stroke: c.ink, "stroke-width": 2 }); U.line3(q, [[0, 2.4, 50], [6, 2.4, 50]], { stroke: c.bad, "stroke-width": 2 }); }),
  printer: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 16); U.box(q, -12, -9, 0, 24, 18, 14, "grey"); U.box(q, -13, -10, 14, 26, 20, 9, "paper"); U.box(q, -8, 4, 23, 16, 10, 1, "soft"); }),
  stove: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 40); U.box(q, -40, -12, 0, 80, 24, 23, "grey"); U.box(q, -40, -12, 23, 80, 24, 2, "dark"); U.cyl(q, -20, 0, 25, 9, 9, "grey"); U.cyl(q, 16, 0, 25, 7, 5, "strong"); U.box(q, -28, -16, 34, 56, 8, 7, "grey"); U.box(q, -4, -15, 41, 8, 6, 22, "grey"); }),
  fridge: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 16); U.box(q, -12, -11, 0, 24, 22, 54, "paper"); U.line3(q, [[-12, 11.2, 34], [12, 11.2, 34]], { stroke: c.muted, "stroke-width": 1 }); U.line3(q, [[8, 11.3, 38], [8, 11.3, 48]], { stroke: c.muted, "stroke-width": 2 }); }),
  machine: (x, y, o) => E(x, y, q => { U.shadow(q, 0, 0, 34); U.box(q, -28, -16, 0, 56, 32, 34, "grey"); U.box(q, -22, -12, 34, 24, 24, 14, "soft"); U.cyl(q, 14, 0, 34, 6, 26, "grey"); face(q, -20, 6, 16.2, 12, 24, { fill: c.deep }); U.disc(q, "xz", 16, 16.4, 20, 4, { fill: col(o.tone || "ok"), class: "u-blink" }); }),
  conveyor: (x, y) => { U.belt([x - 44, y], [x + 44, y], { layer: "world" }); return [0, 1, 2].map(i => U.crate(x - 30 + i * 30, y, { z: 16, size: 13, pal: "wood", tape: true })); },
  robotarm: (x, y) => U.arm(x, y),
  pallet: (x, y) => U.pallet(x, y, { n: 6 }),
  crates: (x, y) => [[-13, 0, 0], [13, 0, 0], [0, 0, 19]].map(p => U.crate(x + p[0], y + p[1], { z: p[2], size: 24, pal: "wood", tape: true })),
  barrels: (x, y, o) => [[-12, 0], [10, 4], [0, -12]].map(p => U.barrel(x + p[0], y + p[1], { pal: o.tone ? U.solid(col(o.tone)) : "strong", size: 1.3 })),
  tank: (x, y, o) => U.tank(x, y, { r: 24, h: 56, label: o.text || undefined, fill: 0.6 }),
  bins: (x, y) => ["ok", "warn", "accent"].map((t, i) => U.bin(x - 24 + i * 24, y, { color: col(t), size: 1.4 })),
  cones: (x, y) => [U.cone(x - 12, y + 4), U.cone(x + 10, y - 4), U.cone(x, y + 14)],
  scanner: (x, y, o) => E(x, y, q => { U.shadow(q, 0, 0, 26); U.box(q, -24, -4, 0, 6, 8, 50, "grey"); U.box(q, 18, -4, 0, 6, 8, 50, "grey"); U.box(q, -24, -4, 50, 48, 8, 6, "dark"); face(q, -16, 16, 4.2, 51.5, 54.5, { fill: col(o.tone || "ok"), class: "u-blink" }); }, -1),
  servers: (x, y) => [U.server(x - 20, y, { h: 56 }), U.server(x + 6, y, { h: 56 }), U.server(x + 32, y, { h: 42 })],
  database: (x, y, o) => E(x, y, q => { U.shadow(q, 0, 0, 22); [0, 15, 30].forEach((z, i) => U.cyl(q, 0, 0, z, 18, 12, i % 2 ? "soft" : U.solid(col(o.tone)))); }),
  antenna: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 12); U.box(q, -2, -2, 0, 4, 4, 46, "grey"); U.disc(q, "xz", 0, 3, 52, 15, { fill: c.paper, stroke: c.muted, "stroke-width": 1.5 }); U.disc(q, "xz", 0, 3.4, 52, 3, { fill: c.accent }); }),
  cloud: (x, y) => U.cloud(x, y, 70, { size: 0.7 }),
  vault: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 34); U.box(q, -28, -17, 0, 56, 34, 50, "dark"); U.disc(q, "xz", 0, 17.4, 26, 12, { fill: c.gold }); U.disc(q, "xz", 0, 17.6, 26, 4.5, { fill: c.ink }); }),
  atm: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 16); U.box(q, -12, -9, 0, 24, 18, 44, "soft"); face(q, -8, 8, 9.2, 26, 38, { fill: c.deep }); face(q, -6, 6, 9.3, 16, 19, { fill: c.ink }); }),
  coins: (x, y) => [U.coins(x - 10, y, { n: 6 }), U.coins(x + 6, y + 6, { n: 4 }), U.coins(x + 2, y - 10, { n: 8 })],
  tree: (x, y) => U.tree(x, y),
  pine: (x, y) => U.tree(x, y, { kind: "pine" }),
  bush: (x, y) => [U.bush(x - 8, y), U.bush(x + 10, y + 6)],
  lamp: (x, y) => U.lamp(x, y),
  bench: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 22); U.box(q, -20, -6, 0, 3, 12, 9, "grey"); U.box(q, 17, -6, 0, 3, 12, 9, "grey"); U.box(q, -22, -7, 9, 44, 14, 3, "wood"); U.box(q, -22, -7, 12, 44, 3, 12, "wood"); }),
  mailbox: (x, y, o) => E(x, y, q => { U.shadow(q, 0, 0, 9); U.box(q, -2, -2, 0, 4, 4, 24, "grey"); U.box(q, -9, -7, 24, 18, 14, 14, U.solid(col(o.tone || "bad"))); face(q, -5, 5, 7.2, 32, 34, { fill: c.ink }); }),
  stall: (x, y, o) => E(x, y, q => { const p = U.solid(col(o.tone)); U.shadow(q, 0, 0, 34); U.box(q, -28, -10, 0, 56, 20, 20, "wood"); [-28, 25].forEach(dx => U.box(q, dx, 7, 20, 3, 3, 30, "grey")); for (let i = 0; i < 6; i++) U.poly(q, [[-30 + i * 10, -12, 56], [-20 + i * 10, -12, 56], [-20 + i * 10, 14, 48], [-30 + i * 10, 14, 48]], { fill: i % 2 ? "#FFFFFF" : p[1] }); }),
  fountain: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 30); U.cyl(q, 0, 0, 0, 24, 8, "grey"); U.disc(q, "xy", 0, 0, 8.4, 20, { fill: c.glass }); U.cyl(q, 0, 0, 8, 4, 16, "grey"); U.disc(q, "xy", 0, 0, 24.4, 7, { fill: c.glass }); }),
  flag: (x, y, o) => U.flag(x, y, { color: col(o.tone) }),
  signpost: (x, y, o) => U.sign(x, y, { text: o.text || "", pal: o.tone ? U.solid(col(o.tone)) : "strong" }),
  busstop: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 32); U.box(q, -28, -8, 0, 3, 3, 44, "grey"); U.box(q, 25, -8, 0, 3, 3, 44, "grey"); face(q, -27, 27, -7, 10, 42, { fill: c.glass, opacity: 0.5 }); U.box(q, -30, -10, 44, 60, 22, 3, "strong"); U.box(q, -18, 0, 0, 36, 8, 9, "wood"); }, -1),
  trafficlight: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 6); U.box(q, -1.5, -1.5, 0, 3, 3, 40, "dark"); U.box(q, -5, -4, 40, 10, 8, 24, "dark"); [[58, c.bad], [52, c.warn], [46, c.ok]].forEach(l => U.disc(q, "xz", 0, 4.3, l[0], 2.6, { fill: l[1] })); }),
  medcabinet: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 16); U.box(q, -14, -8, 0, 28, 16, 46, "paper"); face(q, -2, 2, 8.2, 26, 38, { fill: c.bad }); face(q, -6, 6, 8.2, 30, 34, { fill: c.bad }); }),
  monitor: (x, y, o) => U.screen(x, y, { w: 26, h: 20, color: o.tone ? col(o.tone) : undefined }),
  inbox: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 16); U.box(q, -3, -3, 0, 6, 6, 18, "grey"); U.box(q, -15, -11, 18, 30, 22, 4, "grey"); [0, 3, 6].forEach(z => U.box(q, -12 + z / 2, -9, 22 + z, 24, 18, 2, z % 2 ? "soft" : "paper")); }),
  solar: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 28); U.box(q, -2, -2, 0, 4, 4, 12, "grey"); U.poly(q, [[-26, -14, 26], [26, -14, 26], [26, 14, 10], [-26, 14, 10]], { fill: c.deep }); [-9, 8].forEach(dx => U.line3(q, [[dx, -14, 26], [dx, 14, 10]], { stroke: c.glass, "stroke-width": 1 })); U.line3(q, [[-26, 0, 18], [26, 0, 18]], { stroke: c.glass, "stroke-width": 1 }); }),
  lab: (x, y, o) => E(x, y, q => { U.shadow(q, 0, 0, 30); U.box(q, -28, -10, 0, 56, 20, 20, "paper"); [[-18, "accent"], [-4, "ok"], [10, "warn"]].forEach(f => { U.cyl(q, f[0], 0, 20, 5, 9, U.solid(col(f[1]), true)); U.cyl(q, f[0], 0, 29, 2, 6, "paper"); }); U.box(q, 18, -5, 20, 6, 10, 16, "dark"); }),
  cart: (x, y) => E(x, y, q => { U.shadow(q, 0, 0, 16); U.box(q, -13, -9, 6, 26, 18, 3, "grey"); [[-13, -9], [10, -9], [-13, 6], [10, 6]].forEach(p => U.box(q, p[0], p[1], 9, 3, 3, 14, "grey")); U.box(q, -9, -6, 9, 18, 12, 9, "wood"); }),
  files: (x, y) => [[-10, 0, 0], [10, 2, 0], [0, 0, 13]].map(p => U.crate(x + p[0], y + p[1], { z: p[2], size: 17, pal: "paper" })),
  podium: (x, y, o) => E(x, y, q => { U.shadow(q, 0, 0, 30); U.box(q, -28, -16, 0, 56, 32, 7, "soft"); U.box(q, 6, -6, 7, 14, 12, 24, U.solid(col(o.tone))); }),
  door: (x, y, o) => E(x, y, q => { U.box(q, -16, -3, 0, 32, 6, 54, "grey"); face(q, -11, 11, 3.2, 0, 48, { fill: col(o.tone) }); U.disc(q, "xz", 7, 3.5, 24, 1.8, { fill: c.gold }); }, -1),
};
// nomi usati dalle specifiche della prima versione
Object.assign(PROPS, { kitchen: PROPS.stove, shelves: PROPS.shelf, archive: PROPS.bookcase, pallets: PROPS.pallet, sign: PROPS.signpost,
  street: (x, y, o) => [U.lamp(x - 30, y), U.tree(x + 26, y - 6, { size: 0.9 })].concat(o.text ? [U.sign(x - 4, y - 14, { text: o.text })] : []),
  park: (x, y) => [U.tree(x - 28, y), U.tree(x + 20, y - 12, { kind: "pine" }), U.bush(x + 40, y + 20)] });
VEH.forEach(k => { PROPS[k] = (x, y, o) => U.vehicle(x, y, { kind: k, dir: "x", color: o.tone ? col(o.tone) : undefined, label: o.text || undefined }); });
const flat = v => Array.isArray(v) ? v : v ? [v] : [];

if (S.catalog) {      // tavola di controllo: tutti gli oggetti in fila, per guardarli
  const names = Object.keys(PROPS), W = 9;
  U.ground(-60, -60, W * 110 + 20, Math.ceil(names.length / W) * 120 + 40);
  names.forEach((n, i) => { const x = (i % W) * 110, y = Math.floor(i / W) * 120; PROPS[n](x, y, { tone: "accent", text: "Text" }); U.floorText(x - 40, y + 46, n, { size: 9 }); });
  U.loop = 6;
} else {

const heroOnFloor = k => k === "person" || VEH.includes(k);

// ---------- impianto: ogni stazione ha il suo punto di lavoro (o); tutte guardano chi osserva
const G = [], SW = 170;      // larghezza dell'area di una stazione
const D = N > 5 ? 166 : N > 4 ? 174 : 186;
if (shape === "line") for (let k = 0; k < N; k++) G.push({ o: [k * D + D / 2, 0] });
else if (shape === "rows") for (let k = 0; k < N; k++) G.push({ o: [k * 128, k % 2 ? 262 : 0] });
else if (shape === "islands") for (let k = 0; k < N; k++) G.push({ o: [k * 200, -k * 122] });
else if (shape === "loop") { const R = N > 5 ? 262 : N > 4 ? 236 : 210; for (let k = 0; k < N; k++) { const a = (135 + k * 360 / N) * Math.PI / 180; G.push({ o: [R * Math.cos(a), R * 1.12 * Math.sin(a)] }); } }
else { const M = N - 1, R = M > 4 ? 262 : M > 3 ? 236 : 214; G.push({ o: [0, 0], centre: true }); for (let k = 0; k < M; k++) { const a = (150 + k * 360 / M) * Math.PI / 180; G.push({ o: [R * Math.cos(a), R * 1.16 * Math.sin(a)] }); } }
const SLOT = { bl: [-52, -66], b: [0, -66], br: [52, -66], l: [-54, -8], c: [0, -8], r: [54, -8] };
G.forEach(g => { g.stop = [g.o[0] - 30, g.o[1] + 108]; g.ents = []; g.people = []; g.charts = []; g.top = 84; });

// ---------- il piano: un solo tavolo, oppure un'isola per stazione
const indoor = S.setting === "indoor";
let X0, Y0, X1, Y1;
if (shape === "islands") G.forEach(g => U.plate(g.o[0] - 92, g.o[1] - 104, 184, 232, { h: 9 }));
else {
  X0 = Math.min(...G.map(g => g.o[0])) - 118; Y0 = Math.min(...G.map(g => g.o[1])) - 126;
  X1 = Math.max(...G.map(g => g.o[0])) + 118; Y1 = Math.max(...G.map(g => g.o[1])) + 138;
  U.ground(X0, Y0, X1 - X0, Y1 - Y0);
  if (indoor) {
    E(X0, Y0, q => { const W = X1 - X0, Dp = Y1 - Y0; U.box(q, -6, -6, 0, W + 6, 6, 62, "grey"); U.box(q, -6, 0, 0, 6, Dp, 62, "grey");
      for (let x = 40; x < W - 70; x += 150) face(q, x, x + 56, 0.3, 24, 50, { fill: c.glass, opacity: 0.55 });
      for (let y = 50; y < Dp - 70; y += 170) U.poly(q, [[0.3, y, 22], [0.3, y + 50, 22], [0.3, y + 50, 48], [0.3, y, 48]], { fill: mixTone(y) }); }, -2000);
  } else if (S.setting !== "plain") {
    U.tree(X0 + 22, Y0 + 24); U.tree(X1 - 24, Y0 + 28, { size: 0.8 }); U.bush(X0 + 24, Y1 - 30); U.lamp(X1 - 22, Y1 - 24);
  }
}
function mixTone(y) { return (Math.round(y / 170) % 2) ? c.surface : c.glass; }

// ---------- collegamenti e percorsi: tratti ad angolo retto, come corridoi e strade
// verso chi guarda si scende prima e poi si va di lato; verso il fondo il contrario: così non si attraversa nessuna stazione
const elbow = (a, b) => Math.abs(a[0] - b[0]) < 2 || Math.abs(a[1] - b[1]) < 2 ? [a, b] : b[1] > a[1] ? [a, [a[0], b[1]], b] : [a, [b[0], a[1]], b];
function between(a, b) {
  if (a === b) return [G[a].stop, G[a].stop];
  if (shape === "loop") { const pts = [G[a].stop]; let k = a; while (k !== b) { k = (k + 1) % N; pts.push(G[k].stop); } return pts; }
  if (shape === "hub") return a !== 0 && b !== 0 ? [G[a].stop, G[0].stop, G[b].stop] : [G[a].stop, G[b].stop];
  return elbow(G[a].stop, G[b].stop);
}
const heroKinds = [S.hero.kind].concat(BEATS.map(b => b.becomes).filter(Boolean));
const DRIVES = heroKinds.some(k => VEH.includes(k) && k !== "bike");
const link = S.link || (DRIVES ? "road" : "path");
const BELT = link === "belt" && !heroKinds.some(heroOnFloor);
const drawn = {};
function connect(a, b) {
  const key = a < b ? a + "-" + b : b + "-" + a; if (a === b || drawn[key]) return; drawn[key] = 1;
  const pts = shape === "loop" ? [G[a].stop, G[b].stop] : between(a, b);
  if (shape === "islands") for (let i = 0; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1]; U.plate(Math.min(p[0], q[0]) - 15, Math.min(p[1], q[1]) - 15, Math.abs(p[0] - q[0]) + 30, Math.abs(p[1] - q[1]) + 30, { h: 9, pal: "grey" }); }
  if (link === "road") U.road(pts, { w: 40 });
  else if (BELT) for (let i = 0; i < pts.length - 1; i++) U.belt(pts[i], pts[i + 1], {});
  else if (link !== "none") U.path(pts, { color: c.muted });
}
if (shape === "loop") for (let k = 0; k < N; k++) connect(k, (k + 1) % N);
BEATS.forEach((b, i) => { if (i) connect(BEATS[i - 1].at, b.at); });
const entry = shape === "line" || shape === "rows" || shape === "islands" ? [G[BEATS[0].at].stop[0] - 86, G[BEATS[0].at].stop[1]] : null;
if (entry && shape !== "islands" && link !== "none") (link === "road" ? U.road : U.path)([entry, G[BEATS[0].at].stop], link === "road" ? { w: 40 } : { color: c.muted });

// ---------- le stazioni: base, luogo grande, oggetti negli spazi liberi, persone
G.forEach((g, k) => {
  const s = ST[k], o = g.o, used = {};
  const base = s.base || "zone", zx = o[0] - SW / 2 + 8, zy = o[1] - 100, zw = SW - 16, zd = 150;
  if (base === "lawn") U.lawn(zx, zy, zw, zd);
  else if (base === "water") U.water(zx, zy, zw, zd);
  g.zone = U.zone(zx, zy, zw, zd + 44, { label: s.label, style: base === "solid" ? "solid" : base === "lawn" || base === "water" ? "dashed" : k % 2 ? "dashed" : "soft", size: 14 });
  g.zfill = g.zone.poly.getAttribute("fill"); g.zstroke = g.zone.poly.getAttribute("stroke");
  const put = v => { flat(v).forEach(e => g.ents.push(e)); return v; };
  if (s.place) {
    const p = add2(o, SLOT.b);
    if (BUILD.includes(s.place)) { put(U.building(p[0], p[1] - 4, { kind: s.place, w: s.place === "tower" ? 62 : 108, d: 60, floors: s.place === "tower" ? 4 : 2, sign: s.sign || undefined })); used.bl = used.b = used.br = 1; g.top = 118; }
    else { const kind = s.place === "monitor" ? "screen" : s.place === "table" ? "roundtable" : s.place; if (PROPS[kind]) { put(PROPS[kind](p[0], p[1], { text: s.sign })); used.b = 1; } }
  }
  (s.props || []).forEach(pr => {
    if (!PROPS[pr.kind]) return;
    let slot = pr.slot && SLOT[pr.slot] ? pr.slot : null;
    if (!slot || used[slot]) slot = ["b", "bl", "br", "l", "r", "c"].find(n => !used[n]);
    if (!slot) return; used[slot] = pr.kind;
    const p = add2(o, SLOT[slot]), v = put(PROPS[pr.kind](p[0], p[1], pr));
    if (pr.kind === "chart") g.charts.push(v);
  });
  const folk = (s.people || []).slice();
  if (s.actor) for (let j = 0; j < (s.actor.count || 1); j++) folk.push(Object.assign({}, s.actor, { slot: j ? (j === 1 ? "r" : "l") : "c" }));
  folk.slice(0, 4).forEach((pp, j) => {
    let slot = pp.slot && SLOT[pp.slot] ? pp.slot : ["c", "r", "l", "br", "bl"].find(n => !used[n] || /desk|table|counter|register|stove|lab|roundtable/.test(used[n])) || "c";
    const at = add2(o, SLOT[slot]), on = used[slot], seat = /desk|table|counter|register|stove|lab/.test(on || "");
    const dx = on && !seat ? 26 : 0, dy = seat ? -22 : on ? 12 : 0;
    used[slot] = used[slot] || "person";
    const who = U.person(at[0] + dx + (j && !on ? 0 : 0), at[1] + dy, { pose: on === "desk" ? "laptop" : pp.pose || "stand", role: pp.role || undefined, hat: pp.hat || undefined, shirt: pp.tone ? col(pp.tone) : undefined, look: k * 4 + j + 2, bias: seat ? -1 : 0 });
    g.people.push(who); g.ents.push(who);
  });
  g.ring = U.ring(o[0], o[1] - 8, { r: 58, color: c.accent }).hide();
});
function add2(a, b) { return [a[0] + b[0], a[1] + b[1]]; }

// ---------- il protagonista: una figura per ogni coppia aspetto/tono che compare nella storia
const HERO = {
  document: (q, p) => { U.box(q, -17, -2, 0, 34, 4, 44, p); [31, 23, 15].forEach((z, i) => U.box(q, -12, 2.1, z, i === 2 ? 15 : 24, 0.5, 4, "paper")); },
  parcel: (q, p) => { U.box(q, -15, -15, 0, 30, 30, 24, "wood"); U.box(q, -15, -3, 24, 30, 6, 0.6, p); U.box(q, -6, 15, 8, 12, 0.6, 9, "paper"); },
  crate: (q, p) => { U.box(q, -16, -16, 0, 32, 32, 26, p); U.box(q, -16, -16, 26, 32, 32, 2, "wood"); },
  coins: q => { [[-9, 0, 5], [7, 4, 7], [0, -9, 4]].forEach(a => { for (let i = 0; i < a[2]; i++) U.cyl(q, a[0], a[1], i * 3.4, 8, 3.4, "gold"); }); },
  data: (q, p) => { U.box(q, -13, -13, 0, 26, 26, 26, p); U.box(q, -7, 13.2, 8, 14, 0.4, 10, "paper"); },
  message: (q, p) => { U.box(q, -20, -2, 0, 40, 4, 28, "paper"); U.poly(q, [[-20, 2.2, 28], [0, 2.2, 13], [20, 2.2, 28]], { fill: p[1] }); },
  dish: (q, p) => { U.cyl(q, 0, 0, 0, 17, 3, "paper"); U.cyl(q, 0, 0, 3, 11, 7, p); },
  ticket: (q, p) => { U.box(q, -12, -1.5, 0, 24, 3, 32, "paper"); U.box(q, -12, -1.5, 32, 24, 3, 6, p); [22, 15, 8].forEach(z => U.box(q, -8, 1.6, z, 16, 0.4, 2.5, "grey")); },
  card: (q, p) => { U.box(q, -18, -1.5, 0, 36, 3, 24, p); U.box(q, -14, 1.6, 14, 10, 0.4, 6, "gold"); U.box(q, -14, 1.6, 5, 26, 0.4, 3, "paper"); },
  box: (q, p) => U.box(q, -13, -13, 0, 26, 26, 22, p),
};
const states = [{ kind: S.hero.kind, tone: "accent", text: S.hero.label }];
BEATS.forEach(b => { const p = states[states.length - 1]; states.push({ kind: b.becomes || p.kind, tone: b.status ? b.tone || "accent" : p.tone, text: b.status || p.text }); });
const heroes = {};
states.forEach(st => {
  const key = st.kind + "/" + st.tone; if (heroes[key]) return; const colr = col(st.tone);
  heroes[key] = (st.kind === "person" ? U.person(0, 0, { pose: S.hero.pose || "stand", role: S.hero.role || undefined, hat: S.hero.hat || undefined, shirt: colr, look: 1 })
    : VEH.includes(st.kind) ? U.vehicle(0, 0, { kind: st.kind, color: colr, dir: "x" })
    : U.ent(0, 0, 0, q => (HERO[st.kind] || HERO.box)(q, U.solid(colr)), { bias: 30 }).glow(true, colr)).hide();
});
const heroLbl = U.label(0, 0, 0, S.hero.label, { bg: c.accent, size: 14, up: 16 });

const routes = BEATS.map((b, i) => U.route(i === 0 ? (entry ? [entry, G[b.at].stop] : [G[b.at].stop, G[b.at].stop]) : between(BEATS[i - 1].at, b.at)));

// ---------- gli eventi di ogni passo
const EV = BEATS.map((b, i) => {
  const g = G[b.at], e = {}, tp = add2(g.o, SLOT.b);
  if (b.mark) { e.mark = U.label(tp[0], tp[1], g.top, b.mark.text, { bg: col(b.mark.tone), icon: b.mark.icon || undefined, size: 14, up: 22 }).hide(); g.top += 58; }
  if (b.counter) { const z = g.top + 22; g.top += 84; e.counter = U.counter(tp[0], tp[1], z, { value: 0, prefix: b.counter.prefix || "", suffix: b.counter.suffix || "", dec: b.counter.value % 1 ? 1 : 0, label: b.counter.label, icon: b.counter.icon || undefined, color: col(b.counter.tone), size: 20, up: 0 }).hide(); }
  if (b.say) e.say = U.bubble(g.people[0] ? g.people[0].x : g.o[0], g.people[0] ? g.people[0].y : g.o[1], 0, b.say, { color: c.accent, size: 13 }).hide();
  if (b.badge) e.badges = g.people.map(p => U.badge(p.x, p.y, 70, b.badge.icon || "check", { color: col(b.badge.tone || "ok"), r: 9 }).hide());
  if (b.stack) { const kind = b.stack.kind || "crate", n = Math.min(8, b.stack.n || 4), x = g.o[0] + 70, y = g.o[1] + 62;
    e.stack = []; for (let j = 0; j < n; j++) { const cx = x + (j % 2) * 20 - 10, cz = Math.floor(j / 2) * 15;
      e.stack.push((kind === "coins" ? U.coins(cx, y, { z: cz * 0.8, n: 4 }) : U.crate(cx, y, { z: cz, size: 18, pal: kind === "document" ? "paper" : "wood", flat: kind === "document", tape: kind !== "document" })).hide()); } }
  if (b.send && G[b.send.to] && b.send.to !== b.at) { const t = G[b.send.to]; e.sendTo = t; e.sendKind = b.send.kind || "message";
    if (e.sendKind !== "beam") e.packet = U.ent(0, 0, 0, q => (HERO[e.sendKind] || HERO.message)(q, U.solid(col(b.send.tone || b.tone))), { bias: 40 }).scale(0.8).hide();
    if (b.send.label) { const sp = add2(t.o, SLOT.b); e.sendLbl = U.label(sp[0], sp[1], t.top, b.send.label, { bg: col(b.send.tone || b.tone), size: 13, up: 22 }).hide(); t.top += 58; } }
  if (b.branch) {
    // l'uscita laterale sta su una piattaforma sua, fuori dal piano, dove non copre nessuna stazione
    const far = Math.hypot(g.o[0], g.o[1]) || 1, front = Math.max(...G.map(x => x.o[1])) - g.o[1] < 2;
    const t = shape === "islands" ? [g.stop[0] - 20, g.stop[1] + 150]
      : shape === "loop" || (shape === "hub" && !g.centre) ? [g.o[0] + g.o[0] / far * 190, g.o[1] + g.o[1] / far * 190]
      : front ? [g.stop[0] + 70, g.stop[1] + 98] : [g.stop[0], Math.max(...G.map(x => x.o[1])) + 300];
    e.tray = t;
    U.plate(t[0] - 42, t[1] - 32, 84, 64, { h: 6, pal: "grey" });
    U.path([shape === "loop" || (shape === "hub" && !g.centre) ? g.o : g.stop, t], { color: c.muted, dash: "4 6" });
    e.trayLbl = U.label(t[0], t[1], 20, b.branch, { bg: c.muted, size: 13, up: 22 });
    e.twin = U.ent(0, 0, 0, q => { U.box(q, -12, -2, 0, 24, 4, 30, "grey"); [20, 13].forEach(z => U.box(q, -8, 2.1, z, 16, 0.5, 3, "paper")); }, { bias: 20 }).hide();
  }
  if (b.timer) e.timerAt = g;
  return e;
});
EV.forEach((e, i) => {      // i tempi stanno sopra tutto il resto della stazione
  if (!e.timerAt) return; const g = e.timerAt, tp = add2(g.o, SLOT.b);
  e.meter = U.meter(tp[0], tp[1], g.top + 8, { w: 66, color: c.warn }).hide();
  e.timer = U.tag(tp[0], tp[1], g.top + 30, BEATS[i].timer, { bg: c.warn, icon: "clock", size: 13 }).hide();
});

const durs = BEATS.map(b => 4.2 + (b.counter || b.timer || b.branch || b.say || b.send || b.stack ? 0.8 : 0));
let last = -1, fired = {};
const once = (k, f) => { if (!fired[k]) { fired[k] = 1; f(); } };
const focus = S.focus !== false;

U.steps(durs, (i, u) => {
  if (i !== last) { fired = {}; last = i; }
  const b = BEATS[i], g = G[b.at], R = routes[i];
  const k = U.ease.inOut(U.seg(u, 0.03, 0.38)), moving = k > 0 && k < 1, arrived = u >= 0.4;
  const t0 = b.say ? 0.7 : 0.58, st = u >= t0 ? states[i + 1] : states[i];
  const talking = !!b.say && u >= 0.4 && u < 0.66, leaving = i === BEATS.length - 1 && u > 0.93, arriving = i === 0 && !entry && u < 0.04;
  const floor = heroOnFloor(st.kind), q = R.at(R.L * k), hz = floor ? 0 : BELT ? 17 : 30 + Math.sin(Math.PI * k) * 26;
  Object.keys(heroes).forEach(key => {
    const h = heroes[key], on = key === st.kind + "/" + st.tone && !leaving && !arriving;
    h.show(on); if (!on) return;
    if (floor) { U.follow(h, R, R.L * k); if (st.kind === "person") h.walk(moving); } else h.at(q[0], q[1], hz);
  });
  heroLbl.at(q[0], q[1], hz + (st.kind === "person" ? 62 : floor ? 46 : 50)).set(st.text).style({ bg: col(st.tone) }).show(!leaving && !arriving && !talking);
  if ((b.status || b.becomes) && u >= t0) once("st", () => U.fx.burst(q[0], q[1], hz + 40, { color: col(st.tone), size: 1.3 }));

  // la stazione attiva si accende, le altre restano in secondo piano
  const prev = i ? BEATS[i - 1].at : b.at;
  G.forEach((x, j) => {
    const act = j === b.at && arrived;
    x.ring.show(act); x.people.forEach(p => p.glow(act));
    if (focus) { const lit = j === b.at || (!arrived && j === prev); x.ents.forEach(en => en.fade(lit ? 1 : 0.5)); }
    let zt = null, cm = null;
    BEATS.forEach((y, n) => { if (y.at !== j) return; const done = n < i || (n === i && u >= 0.5); if (done && y.zone) zt = y.zone; if (done && y.chart) cm = y.chart; });
    x.zone.poly.setAttribute("fill", zt ? col(zt) : x.zfill); x.zone.poly.setAttribute("fill-opacity", zt ? 0.16 : 1); x.zone.poly.setAttribute("stroke", zt ? col(zt) : x.zstroke);
    if (cm !== x.cm) { x.cm = cm; x.charts.forEach(ch => ch.mode(cm || (ST[j].props || []).filter(p => p.kind === "chart").map(p => p.mode)[0] || "flat")); }
  });

  EV.forEach((e, j) => {
    const x = BEATS[j], p = j < i ? 1 : j === i ? U.seg(u, 0.44, 0.86) : 0, now = j === i;
    if (e.mark) { const on = j < i || (now && u >= 0.6); if (on && e.mark.hidden && now) U.fx.burst(e.mark.x, e.mark.y, e.mark.z + 30, { color: col(x.mark.tone) }); e.mark.show(on); }
    if (e.counter) { e.counter.show(p > 0); e.counter.set(x.counter.value % 1 ? Math.round(x.counter.value * U.ease.out(p) * 10) / 10 : Math.round(x.counter.value * U.ease.out(p)), true); }
    if (e.timer) { const on = now && u >= 0.4 && u < 0.9; e.timer.show(on); e.meter.show(on); e.meter.set(p); }
    if (e.say) e.say.show(now && u >= 0.4 && u < 0.66);
    if (e.badges) e.badges.forEach((bd, n) => { const on = j < i || (now && u >= 0.5 + n * 0.08); if (on && bd.hidden) bd.pop(); else if (!on) bd.hide(); });
    if (e.stack) e.stack.forEach((it, n) => it.show(p * e.stack.length > n));
    if (e.sendTo) {
      const a = G[x.at].o, t = e.sendTo.o, w = now ? U.ease.inOut(U.seg(u, 0.5, 0.88)) : 0;
      if (e.packet) { e.packet.show(now && u >= 0.5 && u < 0.9); e.packet.at(U.lerp(a[0], t[0] + 40, w), U.lerp(a[1], t[1] + 30, w), 40 + Math.sin(Math.PI * w) * 60); }
      else if (now && u >= 0.55) once("beam" + j, () => U.fx.beam([a[0], a[1], 50], [t[0] + 40, t[1] + 30, 40], { color: col(x.send.tone || x.tone) }));
      if (now && u >= 0.88) once("land" + j, () => U.fx.burst(t[0] + 40, t[1] + 30, 44, { color: col(x.send.tone || x.tone) }));
      if (e.sendLbl) e.sendLbl.show(j < i || (now && u >= 0.88));
    }
    if (e.twin) {
      const w = now ? U.ease.inOut(U.seg(u, 0.5, 0.86)) : 0, s0 = G[x.at].stop;
      e.twin.show(now && u >= 0.46).fade(0.75);
      e.twin.at(U.lerp(s0[0], e.tray[0], w), U.lerp(s0[1], e.tray[1], w), 24 + Math.sin(Math.PI * w) * 18 - w * 14);
      e.trayLbl.fade(now && u >= 0.46 ? 1 : 0.55);
    }
  });
});
U.poster = durs.slice(0, Math.floor(BEATS.length / 2)).reduce((a, d) => a + d, 0) + durs[Math.floor(BEATS.length / 2)] * 0.75;
}
