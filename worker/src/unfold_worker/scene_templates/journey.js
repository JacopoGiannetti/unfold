// Scena parametrica "viaggio": un protagonista attraversa le stazioni di un processo, un passo alla volta.
// SPEC (definito sopra questo codice) dice cosa mostrare; qui si decide dove e come. Nessuna chiamata al modello.

const S = SPEC, ST = S.stations, N = ST.length, BEATS = S.beats, c = U.c, shape = S.shape || "line";
const TONES = { accent: c.accent, ok: c.ok, warn: c.warn, bad: c.bad, muted: c.muted };
const col = t => TONES[t] || c.accent;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const VEH = ["truck", "van", "car", "bus", "tanker", "ambulance", "bike", "forklift", "tractor", "garbage"];
const BUILD = ["house", "office", "hospital", "school", "factory", "warehouse", "shop", "townhall", "tower", "barn"];
const HK = S.hero.kind, DRIVES = VEH.includes(HK), WALKS = HK === "person", ONFLOOR = DRIVES || WALKS;

// ---------- impaginazione: per ogni stazione il punto di lavoro (o), il verso del fronte (f) e il lato (r)
const G = [];
const D = N > 5 ? 164 : N > 4 ? 172 : 184;
let entry = null, deco = null;
if (shape === "line") {
  U.ground(-50, -44, N * D + 100, 306);
  for (let k = 0; k < N; k++) G.push({ o: [k * D + D / 2, 112], f: [0, 1], r: [1, 0], zw: D - 16 });
  if (DRIVES) U.road([[-50, 204], [N * D + 50, 204]], { w: 46 });
  else U.path([[-24, 204], [N * D + 24, 204]], { color: c.muted, arrow: true });
  entry = [-28, 204];
  U.tree(-30, -24); U.tree(N * D + 26, -20, { size: 0.8 }); U.bush(-32, 120); U.lamp(N * D + 30, 236);
  for (let k = 1; k < N; k++) if (k % 2) U.bush(k * D, -26);
} else if (shape === "loop") {
  const R = N > 5 ? 250 : N > 4 ? 226 : 204;
  for (let k = 0; k < N; k++) {
    const a = (135 + k * 360 / N) * Math.PI / 180, o = [R * Math.cos(a), R * Math.sin(a)], f = [-Math.cos(a), -Math.sin(a)];
    G.push({ o, f, r: [f[1], -f[0]], zw: 150 });
  }
  deco = () => { U.lawn(-46, -46, 92, 92); U.tree(-10, -10); U.bush(22, 14); U.bush(-26, 22); if (S.center) U.floorText(-40, 74, S.center, { size: 14, color: c.accent }); };
} else {
  const M = N - 1, R = M > 4 ? 256 : M > 3 ? 232 : 208;
  G.push({ o: [-22, -22], f: [0.7071, 0.7071], r: [0.7071, -0.7071], zw: 164, reach: 70, centre: true });
  for (let k = 0; k < M; k++) {
    const a = (135 + k * 360 / M) * Math.PI / 180, o = [R * Math.cos(a), R * Math.sin(a)], f = [-Math.cos(a), -Math.sin(a)];
    G.push({ o, f, r: [f[1], -f[0]], zw: 150 });
  }
}
G.forEach(g => {
  g.stop = add(add(g.o, g.f, g.reach || 90), g.r, g.centre ? 0 : -30);
  // se il luogo finisce tra la persona e chi guarda, la persona si sposta verso l'interno per restare visibile
  g.act = -(g.f[0] + g.f[1]) > 0.5 ? add(add(g.o, g.f, 46), g.r, 22) : add(g.o, g.r, 22);
  g.top = 96;   // quota libera sopra il luogo: etichette e contatori si impilano qui
  g.back = add(g.o, g.f, -62);
  g.hover = [g.stop[0], g.stop[1], 30];
  // il lato che guarda lo spettatore: lì vanno le uscite laterali, davanti e non dietro al luogo
  g.side = g.r[0] + g.r[1] >= 0 ? g.r : [-g.r[0], -g.r[1]];
});
if (shape !== "line") {
  // il piano copre le stazioni e niente di più: meno vuoto, figure più grandi
  const xs = [], ys = [];
  G.forEach(g => { const z = add(g.o, g.f, g.centre ? 0 : -32); xs.push(z[0] - 100, z[0] + 100, g.stop[0]); ys.push(z[1] - 108, z[1] + 108, g.stop[1]); });
  const x0 = Math.min(...xs) - 26, y0 = Math.min(...ys) - 26;
  U.ground(x0, y0, Math.max(...xs) + 26 - x0, Math.max(...ys) + 26 - y0);
  if (deco) deco();
}
if (shape === "loop") U.path(G.map(g => g.stop).concat([G[0].stop]), { color: c.muted });
if (shape === "hub") G.slice(1).forEach(g => U.path([G[0].stop, g.stop], { color: c.muted }));

// ---------- il luogo di ogni stazione
function place(kind, x, y, s, g) {
  if (BUILD.includes(kind)) return U.building(x, y - 6, { kind, w: kind === "tower" ? 62 : 104, d: 62, floors: kind === "tower" ? 4 : 2, sign: s.sign || undefined });
  if (VEH.includes(kind)) return U.vehicle(x, y, { kind, dir: "x", label: s.sign || undefined });
  switch (kind) {
    case "desk": U.shelf(x, y - 8, { w: 64, d: 16, h: 50, levels: 3, kind: "books" }); break;
    case "monitor": U.screen(x, y, { w: 84, h: 52, text: s.sign || "" }); break;
    case "servers": U.server(x - 24, y, { h: 58 }); U.server(x + 4, y, { h: 58 }); U.server(x + 32, y, { h: 44 }); break;
    case "shelves": U.shelf(x, y, { w: 96, d: 22, h: 64, levels: 3, kind: "boxes" }); break;
    case "archive": U.shelf(x, y, { w: 96, d: 18, h: 64, levels: 4, kind: "books" }); break;
    case "bed": U.bed(x - 14, y + 16); U.screen(x + 34, y, { w: 22, h: 18 }); break;
    case "counter": U.ent(x, y + 26, 0, q => { U.shadow(q, 0, 0, 44); U.box(q, -44, -11, 0, 88, 22, 24, "wood"); U.box(q, -46, -13, 24, 92, 26, 3, "paper"); });
      if (s.sign) U.sign(x, y - 16, { text: s.sign }); break;
    case "kitchen": U.ent(x, y + 20, 0, q => { U.shadow(q, 0, 0, 46); U.box(q, -46, -13, 0, 92, 26, 24, "grey"); U.box(q, -46, -13, 24, 92, 26, 2, "dark"); U.cyl(q, -22, 0, 26, 9, 9, "grey"); U.cyl(q, 16, 0, 26, 7, 6, "strong"); });
      U.ent(x, y - 14, 0, q => { U.box(q, -30, -4, 34, 60, 8, 8, "grey"); U.box(q, -4, -3, 42, 8, 6, 26, "grey"); }); break;
    case "table": U.ent(x, y + 14, 0, q => { U.shadow(q, 0, 0, 34); U.cyl(q, 0, 0, 0, 5, 14, "dark"); U.cyl(q, 0, 0, 14, 28, 4, "wood"); }, { bias: -1 });
      [[-38, 14], [38, 14], [0, -24]].forEach((p, i) => U.person(x + p[0], y + p[1], { pose: "sit", still: true, look: i + 6 })); break;
    case "pallets": U.pallet(x - 24, y, { n: 6 }); U.pallet(x + 26, y + 8, { n: 3 }); break;
    case "crates": [[-22, 0, 0], [0, 0, 0], [22, 0, 0], [-11, 0, 17], [11, 0, 17]].forEach(p => U.crate(x + p[0], y + p[1], { z: p[2], size: 22, pal: "wood", tape: true })); break;
    case "tank": U.tank(x, y, { r: 28, h: 62, label: s.sign || undefined, fill: 0.6 }); break;
    case "bins": ["ok", "warn", "accent"].forEach((t, i) => U.bin(x - 26 + i * 26, y, { color: col(t), size: 1.5 })); break;
    case "vault": U.ent(x, y, 0, q => { U.shadow(q, 0, 0, 34); U.box(q, -30, -18, 0, 60, 36, 54, "dark"); U.disc(q, "xz", 0, 18.4, 28, 13, { fill: c.gold }); U.disc(q, "xz", 0, 18.6, 28, 5, { fill: c.ink }); });
      U.coins(x + 46, y + 22, { n: 6 }); U.coins(x + 58, y + 34, { n: 3 }); break;
    case "street": U.lamp(x - 30, y); U.tree(x + 26, y - 6, { size: 0.9 }); if (s.sign) U.sign(x - 4, y - 14, { text: s.sign }); break;
    case "park": U.tree(x - 28, y); U.tree(x + 20, y - 12, { kind: "pine" }); U.bush(x + 40, y + 20); break;
    default: if (s.sign) U.sign(x, y, { text: s.sign });
  }
}
G.forEach((g, k) => {
  const s = ST[k], zc = add(g.o, g.f, shape === "hub" && k === 0 ? 0 : -32);
  U.zone(zc[0] - g.zw / 2, zc[1] - 85, g.zw, 170, { label: s.label, style: k % 2 ? "dashed" : "soft", size: 14 });
  place(s.place, g.back[0], g.back[1], s, g);
  const a = s.actor;
  if (a) {
    const desk = s.place === "desk";
    if (desk) U.desk(g.act[0], g.act[1] + 22, { w: 46 });
    g.who = U.person(g.act[0], g.act[1], { pose: desk ? "laptop" : a.pose || "stand", role: a.role || undefined, hat: a.hat || undefined, look: k + 2 });
    for (let j = 1; j < Math.min(3, a.count || 1); j++) U.person(g.act[0] + 26 * j, g.act[1] - 14 * j, { look: k * 3 + j + 9, pose: j % 2 ? "stand" : "clipboard", role: a.role || undefined, hat: a.hat || undefined });
  }
  g.ring = U.ring(g.act[0], g.act[1], { r: 46, color: c.accent }).hide();
});

// ---------- il protagonista: una versione per ogni tono usato, così cambia colore quando cambia stato
const tonesUsed = ["accent"].concat(BEATS.map(b => b.tone).filter(Boolean)).filter((t, i, a) => a.indexOf(t) === i);
function makeHero(t) {
  const colr = col(t);
  if (WALKS) return U.person(0, 0, { pose: S.hero.pose || "stand", role: S.hero.role || undefined, hat: S.hero.hat || undefined, shirt: colr, look: 1 });
  if (DRIVES) return U.vehicle(0, 0, { kind: HK, color: colr, dir: "x" });
  const draw = {
    document: q => { U.box(q, -17, -2, 0, 34, 4, 44, U.solid(colr)); [31, 23, 15].forEach((z, i) => U.box(q, -12, 2.1, z, i === 2 ? 15 : 24, 0.5, 4, "paper")); },
    parcel: q => { U.box(q, -15, -15, 0, 30, 30, 24, "wood"); U.box(q, -15, -3, 24, 30, 6, 0.6, U.solid(colr)); U.box(q, -6, 15, 8, 12, 0.6, 9, "paper"); },
    crate: q => { U.box(q, -16, -16, 0, 32, 32, 26, U.solid(colr, true)); U.box(q, -16, -16, 26, 32, 32, 2, U.solid(colr)); },
    coins: q => { [[-9, 0, 5], [7, 4, 7], [0, -9, 4]].forEach(p => { for (let i = 0; i < p[2]; i++) U.cyl(q, p[0], p[1], i * 3.4, 8, 3.4, "gold"); }); },
    data: q => { U.box(q, -13, -13, 0, 26, 26, 26, U.solid(colr)); U.box(q, -7, 13.2, 8, 14, 0.4, 10, "paper"); },
    message: q => { U.box(q, -20, -2, 0, 40, 4, 28, "paper"); U.poly(q, [[-20, 2.2, 28], [0, 2.2, 13], [20, 2.2, 28]], { fill: colr }); },
  }[HK] || (q => U.box(q, -13, -13, 0, 26, 26, 22, U.solid(colr)));
  return U.ent(0, 0, 0, q => draw(q), { bias: 30 }).glow(true, colr);
}
const heroes = {}; tonesUsed.forEach(t => heroes[t] = makeHero(t).hide());
const heroLbl = U.label(0, 0, 0, S.hero.label, { bg: c.accent, size: 14, up: 16 });
const HZ = WALKS ? 62 : DRIVES ? 46 : 50;

// ---------- percorso di ogni passo: dalla fermata precedente a quella nuova
const mid = (a, b) => shape === "hub" && a !== 0 && b !== 0 ? [G[0].stop] : [];
function between(a, b) {
  if (a === b) return [G[a].stop, G[a].stop];
  if (shape === "loop") { const pts = [G[a].stop]; let k = a; while (k !== b) { k = (k + 1) % N; pts.push(G[k].stop); } return pts; }
  return [G[a].stop].concat(mid(a, b), [G[b].stop]);
}
const routes = BEATS.map((b, i) => {
  const from = i === 0 ? null : BEATS[i - 1].at;
  const pts = from == null ? (entry ? [entry, G[b.at].stop] : [G[b.at].stop, G[b.at].stop]) : between(from, b.at);
  return U.route(ONFLOOR ? pts : pts.map(p => [p[0], p[1], 30]));
});

// ---------- gli eventi di ogni passo
const EV = BEATS.map((b, i) => {
  const g = G[b.at], e = {};
  const tp = g.back;
  if (b.mark) { e.mark = U.label(tp[0], tp[1], g.top, b.mark.text, { bg: col(b.mark.tone), icon: b.mark.icon || undefined, size: 14, up: 22 }).hide(); g.top += 58; }
  if (b.counter) { const z = g.top + 22; g.top += 84; e.counter = U.counter(tp[0], tp[1], z, { value: 0, prefix: b.counter.prefix || "", suffix: b.counter.suffix || "", dec: b.counter.value % 1 ? 1 : 0, label: b.counter.label, icon: b.counter.icon || undefined, color: col(b.counter.tone), size: 20, up: 0 }).hide(); }
  if (b.timer) e.timerAt = g;
  if (b.say) e.say = U.bubble(g.act[0], g.act[1], 0, b.say, { color: c.accent, size: 13 }).hide();
  if (b.branch) {
    const t = shape === "line" ? add(add(g.stop, g.f, 104), g.r, 56) : g.centre ? add(g.stop, g.side, 104) : add(add(g.o, g.side, 132), g.f, 26); e.tray = t;
    U.plate(t[0] - 44, t[1] - 34, 88, 68, { h: 6, pal: "grey" });
    U.path([g.stop, t], { color: c.muted, dash: "4 6" });
    e.trayLbl = U.label(t[0], t[1], 20, b.branch, { bg: c.muted, size: 13, up: 22 });
    e.twin = U.ent(0, 0, 0, q => { U.box(q, -12, -2, 0, 24, 4, 30, "grey"); [20, 13].forEach(z => U.box(q, -8, 2.1, z, 16, 0.5, 3, "paper")); }, { bias: 20 }).hide();
  }
  return e;
});

// i tempi stanno sopra tutto il resto della stazione, così non coprono etichette e contatori
EV.forEach((e, i) => {
  if (!e.timerAt) return; const g = e.timerAt;
  e.meter = U.meter(g.back[0], g.back[1], g.top + 8, { w: 66, color: c.warn }).hide();
  e.timer = U.tag(g.back[0], g.back[1], g.top + 30, BEATS[i].timer, { bg: c.warn, icon: "clock", size: 13 }).hide();
});

const durs = BEATS.map(b => 4.2 + (b.counter || b.timer || b.branch || b.say ? 0.8 : 0));
let last = -1, fired = {};
const once = (k, f) => { if (!fired[k]) { fired[k] = 1; f(); } };

U.steps(durs, (i, u) => {
  if (i !== last) { fired = {}; last = i; }
  const b = BEATS[i], g = G[b.at], R = routes[i];
  const k = U.ease.inOut(U.seg(u, 0.03, 0.38)), moving = k > 0 && k < 1, arrived = u >= 0.4;

  // stato del protagonista: l'ultimo dichiarato fino a qui
  let text = S.hero.label, tn = "accent";
  for (let j = 0; j <= i; j++) { const x = BEATS[j]; if (x.status && (j < i || u >= (x.say ? 0.7 : 0.58))) { text = x.status; tn = x.tone || "accent"; } }
  const talking = !!b.say && u >= 0.4 && u < 0.66, leaving = i === BEATS.length - 1 && u > 0.93, arriving = i === 0 && !entry && u < 0.04;
  const q = R.at(R.L * k), lift = ONFLOOR ? 0 : Math.sin(Math.PI * k) * 26;
  tonesUsed.forEach(t => {
    const h = heroes[t], on = t === tn && !leaving && !arriving;
    h.show(on); if (!on) return;
    if (ONFLOOR) { U.follow(h, R, R.L * k); if (WALKS) h.walk(moving); }
    else h.at(q[0], q[1], (q[2] || 0) + lift);
  });
  heroLbl.at(q[0], q[1], (ONFLOOR ? 0 : 30 + lift) + HZ).set(text).style({ bg: col(tn) }).show(!leaving && !arriving && !talking);
  if (b.status && u >= (b.say ? 0.7 : 0.58)) once("st", () => U.fx.burst(q[0], q[1], (ONFLOOR ? 0 : 30) + HZ - 10, { color: col(tn), size: 1.3 }));

  // stazioni: quella attiva si accende
  G.forEach((x, j) => { x.ring.show(j === b.at && arrived); if (x.who) x.who.glow(j === b.at && arrived); });

  EV.forEach((e, j) => {
    const x = BEATS[j], p = j < i ? 1 : j === i ? U.seg(u, 0.44, 0.86) : 0, now = j === i;
    if (e.mark) { const on = j < i || (now && u >= 0.6); if (on && e.mark.hidden && now) U.fx.burst(e.mark.x, e.mark.y, e.mark.z + 30, { color: col(x.mark.tone) }); e.mark.show(on); }
    if (e.counter) { e.counter.show(p > 0); e.counter.set(x.counter.value % 1 ? Math.round(x.counter.value * U.ease.out(p) * 10) / 10 : Math.round(x.counter.value * U.ease.out(p)), true); }
    if (e.timer) { const on = now && u >= 0.4 && u < 0.9; e.timer.show(on); e.meter.show(on); e.meter.set(p); }
    if (e.say) e.say.show(now && u >= 0.4 && u < 0.66);
    if (e.twin) {
      const w = now ? U.ease.inOut(U.seg(u, 0.5, 0.86)) : 0, s0 = G[x.at].stop;
      e.twin.show(now && u >= 0.46).fade(0.75);
      e.twin.at(U.lerp(s0[0], e.tray[0], w), U.lerp(s0[1], e.tray[1], w), 24 + Math.sin(Math.PI * w) * 18 - w * 14);
      e.trayLbl.fade(now && u >= 0.46 ? 1 : 0.55);
    }
  });
});
U.poster = durs.slice(0, Math.floor(BEATS.length / 2)).reduce((a, d) => a + d, 0) + durs[Math.floor(BEATS.length / 2)] * 0.75;
