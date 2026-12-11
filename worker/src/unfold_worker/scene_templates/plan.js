// Scena su pianta libera: zone di grandezza e tipo diversi, collegamenti, più protagonisti, azioni per ogni passo
// e un'inquadratura che segue il racconto. SPEC è la descrizione scritta dall'agente; il catalogo (PROPS, HERO)
// è definito sopra questo codice. Nessuna chiamata al modello.

const PL = SPEC, CELL = 40, VW = 1600, VH = 740;
const ZL = PL.zones || [], ZB = {};
ZL.forEach((z, k) => {
  const x0 = z.x * CELL, y0 = z.y * CELL, x1 = (z.x + z.w) * CELL, y1 = (z.y + z.h) * CELL;
  ZB[z.id] = { z, k, x0, y0, x1, y1, w: x1 - x0, d: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, ents: [], floors: [], people: [], charts: [], top: 62, shown: !z.hidden };
});
const zpt = (b, x, y) => [b.x0 + U.clamp(x, 0.45, b.z.w - 0.45) * CELL, b.y0 + U.clamp(y, 0.45, b.z.h - 0.45) * CELL];
const X0 = Math.min(...ZL.map(z => ZB[z.id].x0)), Y0 = Math.min(...ZL.map(z => ZB[z.id].y0));
const X1 = Math.max(...ZL.map(z => ZB[z.id].x1)), Y1 = Math.max(...ZL.map(z => ZB[z.id].y1));
const islands = PL.ground === "islands";
if (islands) ZL.forEach(z => { const b = ZB[z.id]; b.floors.push(U.plate(b.x0 - 10, b.y0 - 10, b.w + 20, b.d + 20, { h: 10 })); });
else if (PL.ground !== "none") U.ground(X0 - 44, Y0 - 44, X1 - X0 + 88, Y1 - Y0 + 88);

// ---------- collegamenti: da un bordo all'altro, dritti quando le zone si guardano, ad angolo retto altrimenti
function ports(a, b) {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (oy > 30 && ox <= 0) { const y = Math.max(a.y0, b.y0) + oy / 2; return a.x1 <= b.x0 ? [[a.x1, y], [b.x0, y]] : [[a.x0, y], [b.x1, y]]; }
  if (ox > 30 && oy <= 0) { const x = Math.max(a.x0, b.x0) + ox / 2; return a.y1 <= b.y0 ? [[x, a.y1], [x, b.y0]] : [[x, a.y0], [x, b.y1]]; }
  return [[b.cx > a.cx ? a.x1 : a.x0, a.cy], [b.cx, a.cy], [b.cx, b.cy > a.cy ? b.y0 : b.y1]];
}
// percorso tra due punti di zone diverse: si esce dal lato aperto (davanti o a destra), si cammina nei corridoi
// tra le zone ad angolo retto, e si entra dal lato aperto. Tra le alternative vince quella che non attraversa niente.
const RECTS = ZL.map(z => ZB[z.id]);
const hits = (p, q) => RECTS.filter(b => Math.max(p[0], q[0]) > b.x0 + 3 && Math.min(p[0], q[0]) < b.x1 - 3 && Math.max(p[1], q[1]) > b.y0 + 3 && Math.min(p[1], q[1]) < b.y1 - 3).length;
function way(pa, a, pb, b) {
  if (a === b) return [pa, pb];
  const gates = (z, p) => [[p[0], z.y1 + 26], [z.x1 + 26, p[1]]];
  let best = null;
  gates(a, pa).forEach(ea => gates(b, pb).forEach(eb => {
    const straight = Math.abs(ea[0] - eb[0]) < 3 || Math.abs(ea[1] - eb[1]) < 3;
    (straight ? [null] : [[eb[0], ea[1]], [ea[0], eb[1]]]).forEach(m => {
      const pts = [ea].concat(m ? [m] : [], [eb]); let cost = 0, len = 0;
      for (let i = 0; i < pts.length - 1; i++) { cost += hits(pts[i], pts[i + 1]); len += Math.abs(pts[i][0] - pts[i + 1][0]) + Math.abs(pts[i][1] - pts[i + 1][1]); }
      len += Math.hypot(pa[0] - ea[0], pa[1] - ea[1]) + Math.hypot(pb[0] - eb[0], pb[1] - eb[1]);
      const score = cost * 5000 + len + pts.length * 20;
      if (!best || score < best.score) best = { score, pts };
    });
  }));
  return [pa].concat(best.pts, [pb]);
}
const STREAM = {
  crates: g => U.box(g, -7, -7, 0, 14, 14, 11, "wood"), docs: g => U.box(g, -6, -1, 6, 12, 2, 15, "paper"),
  cars: g => { U.box(g, -11, -6, 2, 22, 12, 7, "strong"); U.box(g, -5, -5, 9, 11, 10, 5, "soft"); }, dots: g => U.cyl(g, 0, 0, 5, 4, 4, "strong"),
};
(PL.links || []).forEach(l => {
  const a = ZB[l.from], b = ZB[l.to]; if (!a || !b || a === b) return;
  const pts = ports(a, b), kind = l.kind || "path";
  if (islands || kind === "bridge") for (let i = 0; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1]; U.plate(Math.min(p[0], q[0]) - 16, Math.min(p[1], q[1]) - 16, Math.abs(p[0] - q[0]) + 32, Math.abs(p[1] - q[1]) + 32, { h: 10, pal: "grey" }); }
  if (kind === "road") U.road(pts, { w: 36 });
  else if (kind === "belt") for (let i = 0; i < pts.length - 1; i++) U.belt(pts[i], pts[i + 1], {});
  else if (kind === "corridor") U.road(pts, { w: 30, color: c.surface, lines: false });
  else if (kind !== "bridge") U.path(pts, { color: c.muted, arrow: true });
  if (l.stream && STREAM[l.stream]) U.flow(U.route(pts.map(p => [p[0], p[1], kind === "belt" ? 16 : 0])), { gap: 64, speed: 30, make: g => STREAM[l.stream](g) });
});

// ---------- le zone: pavimento, pareti, oggetti, persone
const SEAT = /^(desk|table|counter|register|stove|lab|roundtable)$/;
ZL.forEach(z => {
  const b = ZB[z.id], t = col(z.tone), kind = z.kind || "open";
  if (kind === "lawn") b.floors.push(U.lawn(b.x0, b.y0, b.w, b.d));
  else if (kind === "water") b.floors.push(U.water(b.x0, b.y0, b.w, b.d));
  else if (kind === "street") { const h = b.w >= b.d; b.floors.push(U.road(h ? [[b.x0 + 14, b.cy], [b.x1 - 14, b.cy]] : [[b.cx, b.y0 + 14], [b.cx, b.y1 - 14]], { w: (h ? b.d : b.w) - 14 })); }
  else if (kind === "yard") b.floors.push(U.zone(b.x0, b.y0, b.w, b.d, { style: "fill", color: c.muted }).g);
  else if (kind === "room") b.floors.push(U.poly(U.floor, [[b.x0, b.y0, 0], [b.x1, b.y0, 0], [b.x1, b.y1, 0], [b.x0, b.y1, 0]], { fill: U.mix(t, c.bg, 0.9) }));
  const style = kind === "solid" ? "solid" : kind === "open" ? "dashed" : null;
  if (style) b.floors.push(U.zone(b.x0, b.y0, b.w, b.d, { style, color: t, label: z.label, size: 13 }).g);
  else b.floors.push(U.floorText(b.x0 + 10, b.y1 - 10, z.label, { size: 13, color: kind === "street" ? "#FFFFFF" : kind === "room" ? U.mix(t, c.deep, 0.3) : c.muted }));
  b.hl = U.zone(b.x0, b.y0, b.w, b.d, { style: "ants", color: c.accent }); b.hl.g.style.display = "none";
  b.tint = U.zone(b.x0, b.y0, b.w, b.d, { style: "fill", color: c.accent }); b.tint.g.style.display = "none";
  if (kind === "room") {      // due pareti basse sul fondo, a segmenti perché restino dietro e davanti alle cose giuste
    for (let i = 0; i < z.w; i++) b.ents.push(U.ent(b.x0 + i * CELL + CELL / 2, b.y0, 0, q => { U.box(q, -CELL / 2, -5, 0, CELL, 5, 46, "grey"); if (i % 3 === 1) U.poly(q, [[-12, 0.3, 18], [12, 0.3, 18], [12, 0.3, 38], [-12, 0.3, 38]], { fill: c.glass, opacity: 0.6 }); }, { bias: -3 }));
    for (let i = 0; i < z.h; i++) b.ents.push(U.ent(b.x0, b.y0 + i * CELL + CELL / 2, 0, q => { U.box(q, -5, -CELL / 2, 0, 5, CELL, 46, "grey"); if (i % 3 === 1) U.poly(q, [[0.3, -12, 18], [0.3, 12, 18], [0.3, 12, 38], [0.3, -12, 38]], { fill: c.glass, opacity: 0.6 }); }, { bias: -3 }));
  }
  const seats = [];
  (z.objects || []).forEach(o => {
    const p = zpt(b, o.x, o.y); let v = null;
    if (BUILD.includes(o.kind)) v = U.building(p[0], p[1], { kind: o.kind, w: Math.min(o.kind === "tower" ? 62 : 108, b.w - 24), d: Math.min(60, b.d - 24), floors: o.kind === "tower" ? 4 : 2, sign: o.text || undefined });
    else if (PROPS[o.kind]) v = PROPS[o.kind](p[0], p[1], o);
    if (!v) return;
    flat(v).forEach(e => b.ents.push(e));
    if (o.kind === "chart") b.charts.push({ v, mode: o.mode || "flat" });
    if (SEAT.test(o.kind)) seats.push({ p, kind: o.kind, used: 0 });
  });
  (z.people || []).forEach((pp, j) => {
    let p = zpt(b, pp.x, pp.y), pose = pp.pose || "stand", bias = 0;
    const s = seats.find(s2 => Math.hypot(s2.p[0] - p[0], s2.p[1] - p[1]) < 34 && s2.used < 2);
    if (s) { p = [s.p[0] + (s.used ? 22 : 0), s.p[1] - 22]; s.used++; bias = -1; if (s.kind === "desk") pose = "laptop"; }
    const who = U.person(p[0], p[1], { pose, role: pp.role || undefined, hat: pp.hat || undefined, shirt: pp.tone ? col(pp.tone) : undefined, look: b.k * 5 + j + 2, bias });
    b.people.push(who); b.ents.push(who);
  });
  if (!b.shown) { b.floors.forEach(f => { f.style.display = "none"; }); b.ents.forEach(e => e.hide()); }
});

// ---------- copione: ogni azione ha il suo intervallo dentro il passo; lo stato si ricava sempre da (passo, istante)
const MV = {}, MOVERS = PL.movers || [];
MOVERS.forEach((m, k) => {
  const b = ZB[m.at] || ZB[ZL[0].id];
  MV[m.id] = { m, k, zone: b, pos: spot(b, m.x, m.y, k), start: null, moves: [], states: [{ i: -1, t: 0, kind: m.kind, tone: m.tone || "accent", text: m.label }], vis: [{ i: -1, t: 0, on: !m.hidden }] };
  MV[m.id].start = MV[m.id].pos;
});
function spot(b, x, y, k) { return x != null && y != null ? zpt(b, x, y) : zpt(b, b.z.w / 2 + [0, -1.5, 1.5, -3, 3][k % 5], b.z.h - 0.7); }
const LEN = { state: 0.9, mark: 0.9, counter: 1.7, timer: 1.9, say: 1.7, light: 0.8, chart: 1.0, send: 1.6, stack: 1.5, badge: 0.9, reveal: 1.1, appear: 0.6, leave: 0.6, wait: 1.0 };
const ACTS = [], STEPS = PL.steps || [], durs = [], touched = [];
const anchor = b => [b.cx, b.y0 + 14];
STEPS.forEach((st, i) => {
  let t = 0.25, prev0 = 0.25, end = 0; const zs = new Set();
  (st.actions || []).forEach(a => {
    const e = { i, a, kind: a.do }; let len = LEN[a.do] || 1;
    const mv = a.who ? MV[a.who] : null, zb = a.at ? ZB[a.at] : null;
    if (a.do === "move" && mv && ZB[a.to]) {
      const to = ZB[a.to], target = spot(to, a.x, a.y, mv.k);
      e.route = U.route(way(mv.pos, mv.zone, target, to)); e.mv = mv;
      zs.add(mv.zone.z.id); zs.add(to.z.id); mv.zone = to; mv.pos = target; mv.moves.push(e);
      len = U.clamp(e.route.L / 170, 1.2, 3.4);
    } else if (a.do === "state" && mv) { e.mv = mv; e.pos = mv.pos; zs.add(mv.zone.z.id); }
    else if ((a.do === "appear" || a.do === "leave") && mv) { e.mv = mv; zs.add(mv.zone.z.id); }
    else if (a.do === "split" && mv && ZB[a.to]) {
      const to = ZB[a.to], target = zpt(to, to.z.w - 1, Math.min(1.6, to.z.h - 1)); e.mv = mv; len = 1.7;
      e.route = U.route(way(mv.pos, mv.zone, target, to)); zs.add(to.z.id);
      e.twin = U.ent(0, 0, 0, q => { U.box(q, -12, -2, 0, 24, 4, 30, "grey"); [20, 13].forEach(zz => U.box(q, -8, 2.1, zz, 16, 0.5, 3, "paper")); }, { bias: 20 }).hide();
      if (a.label) e.lbl = U.label(target[0], target[1], 34, a.label, { bg: c.muted, size: 13, up: 16 }).hide();
    } else if (zb) {
      zs.add(zb.z.id); const p = anchor(zb);
      if (a.do === "mark") { e.el = U.label(p[0], p[1], zb.top, a.text || "", { bg: col(a.tone), icon: a.icon || undefined, size: 14, up: 20 }).hide(); zb.top += 54; }
      else if (a.do === "counter") { e.el = U.counter(p[0], p[1], zb.top + 20, { value: 0, prefix: a.prefix || "", suffix: a.suffix || "", dec: (a.value || 0) % 1 ? 1 : 0, label: a.label || "", icon: a.icon || undefined, color: col(a.tone), size: 20, up: 0 }).hide(); zb.top += 82; }
      else if (a.do === "say") { const w = zb.people[a.person || 0] || zb.people[0]; e.el = U.bubble(w ? w.x : zb.cx, w ? w.y : zb.cy, 0, a.text || "", { color: c.accent, size: 13 }).hide(); }
      else if (a.do === "badge") e.els = zb.people.map(w => U.badge(w.x, w.y, 70, a.icon || "check", { color: col(a.tone || "ok"), r: 9 }).hide());
      else if (a.do === "stack") { const q = zpt(zb, a.x != null ? a.x : zb.z.w - 0.8, a.y != null ? a.y : zb.z.h - 0.8), n = Math.min(8, a.n || 4), sk = a.kind || "crate"; e.els = [];
        for (let j = 0; j < n; j++) { const cx = q[0] + (j % 2) * 20 - 10, cz = Math.floor(j / 2) * 15; e.els.push((sk === "coins" ? U.coins(cx, q[1], { z: cz * 0.8, n: 4 }) : U.crate(cx, q[1], { z: cz, size: 18, pal: sk === "document" ? "paper" : "wood", flat: sk === "document", tape: sk !== "document" })).hide()); } }
      else if (a.do === "send" && ZB[a.to]) { const to = ZB[a.to], q = anchor(to); zs.add(to.z.id); e.to = to;
        if (a.kind !== "beam") e.el = U.ent(0, 0, 0, g => (HERO[a.kind] || HERO.message)(g, U.solid(col(a.tone))), { bias: 40 }).scale(0.8).hide();
        if (a.label) { e.lbl = U.label(q[0], q[1], to.top, a.label, { bg: col(a.tone), size: 13, up: 20 }).hide(); to.top += 54; } }
      else if (a.do === "timer") e.timerAt = zb;
    }
    if (a.len) len = U.clamp(a.len, 0.4, 5);
    e.t0 = a.with ? prev0 : t; e.t1 = e.t0 + len; prev0 = e.t0; t = Math.max(t, e.t1); end = Math.max(end, e.t1);
    if (e.mv && a.do === "state") e.mv.states.push({ i, t: e.t0 + len * 0.4, kind: a.becomes, tone: a.tone, text: a.status });
    if (e.mv && (a.do === "appear" || a.do === "leave")) e.mv.vis.push({ i, t: e.t0 + len * 0.5, on: a.do === "appear" });
    ACTS.push(e);
  });
  durs.push(Math.max(3.4, end + 1.1)); touched.push(zs);
});
// ---------- il percorso: si disegna solo dove qualcosa passa davvero, e quello del protagonista resta tracciato
const MAIN = MOVERS[0] ? MV[MOVERS[0].id] : null, BELT = PL.travel === "belt";
if (PL.trail) {
  const seen = {};
  ACTS.forEach(e => { if (e.kind !== "move" || !e.route || e.route.L < 8) return;
    const pts = e.route.points, key = pts.map(q => Math.round(q[0]) + "," + Math.round(q[1])).join(">");
    if (!seen[key]) { seen[key] = 1;
      if (islands) for (let j = 0; j < pts.length - 1; j++) { const p = pts[j], q = pts[j + 1]; U.plate(Math.min(p[0], q[0]) - 16, Math.min(p[1], q[1]) - 16, Math.abs(p[0] - q[0]) + 32, Math.abs(p[1] - q[1]) + 32, { h: 10, pal: "grey" }); }
      if (PL.travel === "road") U.road(pts, { w: 30 });
      else if (BELT) for (let j = 0; j < pts.length - 1; j++) U.belt(pts[j], pts[j + 1], {});
    }
    if (e.mv === MAIN && !BELT) { e.hot = U.path(pts, { color: PL.travel === "road" ? "#FFFFFF" : c.accent, width: 4, dash: "none", still: true, arrow: true, opacity: 0.9 }).parentNode; e.hot.style.display = "none"; }
  });
  // le zone si numerano nell'ordine in cui il protagonista le incontra
  if (MAIN) { const order = [ZB[MAIN.m.at] || ZB[ZL[0].id]]; MAIN.moves.forEach(e => { const b = ZB[e.a.to]; if (b && !order.includes(b)) order.push(b); });
    if (order.length > 1) order.forEach((b, n) => { b.num = U.tag(b.x0 - 6, b.y0 - 6, 0, String(n + 1), { bg: c.deep, size: 15 }); if (!b.shown) b.num.hide(); }); }
}

ACTS.forEach(e => { if (!e.timerAt) return; const b = e.timerAt, p = anchor(b);      // i tempi stanno in cima alla colonna della zona
  e.meter = U.meter(p[0], p[1], b.top + 6, { w: 66, color: c.warn }).hide(); e.el = U.tag(p[0], p[1], b.top + 28, e.a.text || "", { bg: c.warn, icon: "clock", size: 13 }).hide(); });

// ---------- protagonisti: una figura per ogni aspetto che prendono
const floorKind = k => k === "person" || VEH.includes(k);
MOVERS.forEach(m => {
  const mv = MV[m.id]; let kind = m.kind, tone = m.tone || "accent", text = m.label; mv.looks = {};
  mv.states.forEach(s => { kind = s.kind || kind; tone = s.tone || tone; text = s.text || text; s.kind = kind; s.tone = tone; s.text = text;
    const key = kind + "/" + tone; if (mv.looks[key]) return; const cc = col(tone);
    mv.looks[key] = (kind === "person" ? U.person(0, 0, { pose: m.pose || "stand", role: m.role || undefined, hat: m.hat || undefined, shirt: cc, look: mv.k + 1 })
      : VEH.includes(kind) ? U.vehicle(0, 0, { kind, color: cc, dir: "x" })
      : U.ent(0, 0, 0, q => (HERO[kind] || HERO.box)(q, U.solid(cc)), { bias: 30 }).glow(true, cc)).hide(); });
  mv.lbl = U.label(0, 0, 0, m.label, { bg: c.accent, size: 14, up: 16 + (mv.k % 2) * 24 });
});

// ---------- inquadratura: un rettangolo fisso; la scena ci scorre dentro e si avvicina alla zona del passo
U.view(0, 0, VW, VH);
function fit(ids) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  ids.forEach(id => { const b = ZB[id]; if (!b) return; [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].forEach(q => { [0, 76].forEach(zz => { const p = U.P(q[0], q[1], zz); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); }); });
  const k = Math.min(1.85, (VW - 110) / (x1 - x0), (VH - 70) / (y1 - y0));
  return { k, x: VW / 2 - (x0 + x1) / 2 * k, y: VH / 2 + 14 - (y0 + y1) / 2 * k };
}
const ALL = ZL.map(z => z.id), WIDE = fit(ALL);
const CAMS = STEPS.map((st, i) => {
  const f = st.focus, ids = PL.camera === "wide" || f === "all" ? ALL : f && f.length ? [].concat(f) : [...touched[i]];
  const cam = fit(ids.length ? ids : ALL); return cam.k <= WIDE.k ? WIDE : cam;
});
// le etichette crescono meno della scena quando ci si avvicina, così non si coprono a vicenda
const SKY = [];
MOVERS.forEach(m => SKY.push(MV[m.id].lbl)); ZL.forEach(z => { if (ZB[z.id].num) SKY.push(ZB[z.id].num); });
ACTS.forEach(e => { [e.el, e.lbl, e.meter].concat(e.els || []).forEach(x => { if (x && x.layer === U.sky) SKY.push(x); }); });
let camK = 0;
const setCam = cam => { const t = `translate(${U.r1(cam.x)},${U.r1(cam.y)}) scale(${Math.round(cam.k * 1000) / 1000})`; [U.floor, U.world, U.sky].forEach(l => l.setAttribute("transform", t));
  const ls = Math.round(1.2 * Math.pow(Math.max(cam.k, 0.5), -0.75) * 100) / 100; if (ls !== camK) { camK = ls; SKY.forEach(x => x.scale(ls)); } };

const dimOthers = PL.dim !== false;
let lastI = -1, fired = {};
const once = (key, f) => { if (!fired[key]) { fired[key] = 1; f(); } };

U.steps(durs.length ? durs : [4], (i, u) => {
  if (i !== lastI) { fired = {}; lastI = i; }
  const now = u * durs[i], past = (si, t) => si < i || (si === i && now >= t);
  const prog = e => e.i < i ? 1 : e.i > i ? 0 : U.clamp((now - e.t0) / (e.t1 - e.t0));

  // camera
  const from = i ? CAMS[i - 1] : WIDE, to = CAMS[i] || WIDE, w = U.ease.inOut(U.seg(u, 0, Math.min(0.3, 1.3 / durs[i])));
  setCam({ k: U.lerp(from.k, to.k, w), x: U.lerp(from.x, to.x, w), y: U.lerp(from.y, to.y, w) });

  // zone: comparsa, colore, grafici, evidenza
  const tints = {}, modes = {}, shown = {};
  ACTS.forEach(e => { const p = prog(e); if (!e.a.at) return;
    if (e.kind === "light" && p >= 0.5) tints[e.a.at] = e.a.tone || "accent";
    if (e.kind === "chart" && p >= 0.5) modes[e.a.at] = e.a.mode;
    if (e.kind === "reveal" && p > 0) shown[e.a.at] = p; });
  ZL.forEach(z => { const b = ZB[z.id], act = touched[i].has(z.id), vis = b.shown || shown[z.id] > 0;
    if (!b.shown) { b.floors.forEach(f => { f.style.display = vis ? "" : "none"; }); b.ents.forEach(en => en.show(vis)); if (b.num) b.num.show(vis); }
    b.hl.g.style.display = act && vis ? "" : "none";
    const tn = tints[z.id]; b.tint.g.style.display = tn && vis ? "" : "none"; if (tn) { b.tint.poly.setAttribute("fill", col(tn)); b.tint.poly.setAttribute("fill-opacity", 0.2); }
    const a = (shown[z.id] != null ? shown[z.id] : 1) * (dimOthers && !act ? 0.55 : 1); b.ents.forEach(en => en.fade(a)); b.people.forEach(p2 => p2.glow(act));
    b.charts.forEach(ch => { const m = modes[z.id] || ch.mode; if (ch.cur !== m) { ch.cur = m; ch.v.mode(m); } });
  });

  // protagonisti
  MOVERS.forEach(m => {
    const mv = MV[m.id]; let st = mv.states[0], on = mv.vis[0].on;
    mv.states.forEach(s => { if (past(s.i, s.t)) st = s; }); mv.vis.forEach(v => { if (past(v.i, v.t)) on = v.on; });
    let pos = mv.start, mvg = null, k = 1;
    mv.moves.forEach(e => { if (!past(e.i, e.t0)) return; k = prog(e); mvg = e; pos = e.route.at(e.route.L * U.ease.inOut(k)); });
    const moving = mvg && k > 0 && k < 1, fl = floorKind(st.kind), key = st.kind + "/" + st.tone;
    const hz = fl ? 0 : BELT && moving ? 17 : 28 + (moving && !BELT ? Math.sin(Math.PI * k) * 22 : 0);
    Object.keys(mv.looks).forEach(q => { const h = mv.looks[q], show = on && q === key; h.show(show); if (!show) return;
      if (fl && mvg) { U.follow(h, mvg.route, mvg.route.L * U.ease.inOut(k)); if (st.kind === "person") h.walk(moving); } else h.at(pos[0], pos[1], hz); });
    mv.lbl.at(pos[0], pos[1], hz + (st.kind === "person" ? 62 : fl ? 46 : 50)).set(st.text).style({ bg: col(st.tone) }).show(on);
  });

  // azioni
  ACTS.forEach((e, n) => {
    const p = prog(e), a = e.a; if (e.hot) e.hot.style.display = p > 0 ? "" : "none";
    const nowOn = e.i === i && p > 0 && p < 1, inStep = e.i === i && p > 0;
    if (e.kind === "state" && e.i === i && p >= 0.4 && e.mv) once("s" + n, () => U.fx.burst(e.pos[0], e.pos[1], 60, { color: col(a.tone), size: 1.3 }));
    if (e.kind === "mark" && e.el) { const on = p >= 0.3; if (on && e.el.hidden && e.i === i) U.fx.burst(e.el.x, e.el.y, e.el.z + 28, { color: col(a.tone) }); e.el.show(on); }
    if (e.kind === "counter" && e.el) { e.el.show(p > 0); const v = (a.value || 0) * U.ease.out(p); e.el.set((a.value || 0) % 1 ? Math.round(v * 10) / 10 : Math.round(v), true); }
    if (e.kind === "timer" && e.el) { e.el.show(inStep); e.meter.show(inStep); e.meter.set(p); }
    if (e.kind === "say" && e.el) e.el.show(nowOn);
    if (e.kind === "badge" && e.els) e.els.forEach((bd, j) => { const on = p >= 0.3 + j * 0.15; if (on && bd.hidden) bd.pop(); else if (!on) bd.hide(); });
    if (e.kind === "stack" && e.els) e.els.forEach((it, j) => it.show(p * e.els.length > j));
    if (e.kind === "send" && e.to) { const s = ZB[a.at], q = U.ease.inOut(p), A = [s.cx, s.cy], B = [e.to.cx, e.to.cy];
      if (e.el) { e.el.show(nowOn); e.el.at(U.lerp(A[0], B[0], q), U.lerp(A[1], B[1], q), 40 + Math.sin(Math.PI * q) * 60); }
      else if (e.i === i && p >= 0.2) once("b" + n, () => U.fx.beam([A[0], A[1], 50], [B[0], B[1], 40], { color: col(a.tone) }));
      if (e.i === i && p >= 1) once("l" + n, () => U.fx.burst(B[0], B[1], 44, { color: col(a.tone) }));
      if (e.lbl) e.lbl.show(p >= 1); }
    if (e.kind === "split" && e.twin) { const q = U.ease.inOut(p), at = e.route.at(e.route.L * q); e.twin.show(p > 0).fade(0.75); e.twin.at(at[0], at[1], 22 + Math.sin(Math.PI * q) * 18 - q * 12); if (e.lbl) e.lbl.show(p >= 1); }
  });
});
U.poster = durs.slice(0, Math.floor(durs.length / 2)).reduce((s, d) => s + d, 0) + (durs[Math.floor(durs.length / 2)] || 4) * 0.8;
