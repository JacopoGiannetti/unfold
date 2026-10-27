/* Unfold scene engine — illustrazioni isometriche animate generate da una specifica JSON.
 * Ogni scena è descritta da { template, ...parametri }; il motore impagina, anima e
 * inquadra da solo (viewBox calcolato sul contenuto), così il modello sceglie solo
 * cosa mostrare e non dove disegnarlo. */
(function () {
"use strict";
const NS = "http://www.w3.org/2000/svg";
const C = Math.cos(Math.PI / 6), S = 0.5;
const P = (x, y, z = 0) => [(x - y) * C, (x + y) * S - z];
const r1 = n => Math.round(n * 10) / 10;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const PARAMS = new URLSearchParams(location.search);
const SHOT = PARAMS.has("shot");

/* ---------- colori ---------- */
function hexToRgb(h) { h = h.replace("#", ""); if (h.length === 3) h = h.split("").map(c => c + c).join(""); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgbToHex(r) { return "#" + r.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join(""); }
function mix(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(A.map((v, i) => v + (B[i] - v) * t)); }
const tint = (c, t) => mix(c, "#ffffff", t), shade = (c, t) => mix(c, "#000000", t);
/* tripla [top, faccia sinistra, faccia destra] per un solido di colore base c */
const solid = (c, light) => light ? [tint(c, 0.72), tint(c, 0.55), tint(c, 0.38)] : [tint(c, 0.32), c, shade(c, 0.12)];

let T = null;
function theme() {
  if (T) return T;
  const node = document.getElementById("unfold-theme");
  const t = node ? JSON.parse(node.textContent) : {};
  const c = Object.assign({ accent: "#2D7DF6", deep: "#0E2A4F", ink: "#1F2328", muted: "#5F6B76", surface: "#EEF2F7", ok: "#1DA75A", warn: "#F2950A", bad: "#D9452B", accent2: null }, t.colors || {});
  c.accent2 = c.accent2 || mix(c.accent, c.deep, 0.45);
  T = {
    c,
    pal: {
      soft: solid(c.accent, true), strong: solid(c.accent), alt: solid(c.accent2, false), altSoft: solid(c.accent2, true),
      deep: [tint(c.deep, 0.25), c.deep, shade(c.deep, 0.25)],
      white: ["#FFFFFF", mix("#FFFFFF", c.surface, 0.9), mix(c.surface, c.muted, 0.18)],
      grey: [mix(c.surface, c.muted, 0.12), mix(c.surface, c.muted, 0.25), mix(c.surface, c.muted, 0.38)],
      ok: solid(c.ok, true), okS: solid(c.ok), warn: solid(c.warn, true), bad: solid(c.bad, true),
    },
    belt: "#25282C", beltSide: "#3A3F44",
    skin: ["#F2D7C5", "#E1B597", "#B9825F", "#8A5A3E"],
  };
  T.series = [T.pal.strong, T.pal.alt, T.pal.deep, T.pal.okS, solid(c.warn), T.pal.soft];
  return T;
}

/* ---------- primitive SVG ---------- */
function el(tag, a, parent) { const e = document.createElementNS(NS, tag); if (a) for (const k in a) e.setAttribute(k, a[k]); if (parent) parent.appendChild(e); return e; }
const grp = (p, cls) => el("g", cls ? { class: cls } : null, p);
const pts = arr => arr.map(q => P(q[0], q[1], q[2] || 0).map(r1).join(",")).join(" ");
function txt(p, x, y, s, a) { const t = el("text", Object.assign({ x: r1(x), y: r1(y) }, a || {}), p); t.textContent = s; return t; }
let rnd = (() => { let i = 11; return () => (i = (i * 9301 + 49297) % 233280) / 233280; })();

function box(p, x, y, z, w, d, h, pal, cls) {
  const g = grp(p, cls);
  el("polygon", { points: pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]]), fill: pal[1] }, g);
  el("polygon", { points: pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]]), fill: pal[2] }, g);
  el("polygon", { points: pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]), fill: pal[0] }, g);
  return g;
}
const poly = (p, corners, a) => el("polygon", Object.assign({ points: pts(corners) }, a), p);
function shadow(p, x, y, rx = 10) { const [a, b] = P(x, y, 0); return el("ellipse", { cx: r1(a), cy: r1(b), rx, ry: rx / 2, fill: "rgba(14,42,79,.13)" }, p); }
/* testo appoggiato su un piano: "top" (pavimento/tetto) o "side" (parete lungo x) */
function isoText(p, s, x, y, z, plane, a) {
  const [tx, ty] = P(x, y, z);
  const m = plane === "top" ? `matrix(${C},${S},${-C},${S},${r1(tx)},${r1(ty)})` : `matrix(${C},${S},0,1,${r1(tx)},${r1(ty)})`;
  const t = el("text", Object.assign({ x: 0, y: 0, transform: m }, a || {}), p); t.textContent = s; return t;
}

/* nastro trasportatore tra due punti del pavimento (qualsiasi direzione) */
function belt(p, a, b, z = 0, o = {}) {
  const th = theme(), d = o.d || 26, h = o.h || 16, g = grp(p);
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  let nx = -uy, ny = ux;
  if (nx + ny < 0) { nx = -nx; ny = -ny; }                  // lato visibile: normale verso lo spettatore
  const hw = d / 2, A = [a[0] - ux * 4, a[1] - uy * 4], B = [b[0] + ux * 4, b[1] + uy * 4];
  const c = (q, s, zz) => [q[0] + nx * hw * s, q[1] + ny * hw * s, zz];
  const frame = o.pal || th.pal.soft;
  // fianco visibile
  poly(g, [c(A, 1, z), c(B, 1, z), c(B, 1, z + h), c(A, 1, z + h)], { fill: frame[1] });
  // testata visibile
  const endQ = (ux + uy) > 0 ? B : A;
  poly(g, [c(endQ, -1, z), c(endQ, 1, z), c(endQ, 1, z + h), c(endQ, -1, z + h)], { fill: frame[2] });
  // piano
  poly(g, [c(A, -1, z + h), c(B, -1, z + h), c(B, 1, z + h), c(A, 1, z + h)], { fill: frame[0] });
  const ins = (q, s) => [q[0] + nx * (hw - 1.6) * s, q[1] + ny * (hw - 1.6) * s, z + h + 0.3];
  poly(g, [ins(A, -1), ins(B, -1), ins(B, 1), ins(A, 1)], { fill: th.belt });
  poly(g, [c(A, 1, z + h), c(B, 1, z + h), c(B, 1, z + h - 3.5), c(A, 1, z + h - 3.5)], { fill: th.beltSide });
  for (let s = 12; s < L - 4; s += 24) { const [px, py] = P(a[0] + ux * s + nx * hw, a[1] + uy * s + ny * hw, z + h - 8); el("circle", { cx: r1(px), cy: r1(py), r: 2, fill: th.c.deep, opacity: 0.45 }, g); }
  const [x1, y1] = P(a[0] + ux * 4, a[1] + uy * 4, z + h + 0.4), [x2, y2] = P(b[0] - ux * 4, b[1] - uy * 4, z + h + 0.4);
  el("line", { x1: r1(x1), y1: r1(y1), x2: r1(x2), y2: r1(y2), class: "u-flow", stroke: "#8E99A3", "stroke-width": 1.4, "stroke-linecap": "round" }, g);
  return g;
}

/* persone e robot (disegnati sullo schermo sopra il punto isometrico) */
let skinI = 0;
function person(p, x, y, z = 0, o = {}) {
  const th = theme(), [a, b] = P(x, y, z), g = grp(p);
  shadow(g, x, y, 9);
  const body = grp(g, o.still ? null : "u-bob"); body.style.animationDelay = (-rnd() * 3).toFixed(2) + "s";
  const shirt = o.shirt || th.c.accent, skin = th.skin[skinI++ % th.skin.length];
  el("path", { d: `M${a - 3} ${b} L${a - 3} ${b - 19} M${a + 3} ${b + 1.5} L${a + 3} ${b - 19}`, stroke: th.c.ink, "stroke-width": 4.6, "stroke-linecap": "round" }, body);
  el("rect", { x: a - 7.5, y: b - 39, width: 15, height: 22, rx: 6.5, fill: shirt }, body);
  const arm = (d) => el("path", { d, stroke: shirt, "stroke-width": 4, "stroke-linecap": "round", fill: "none" }, body);
  if (o.pose === "laptop") {
    arm(`M${a + 5} ${b - 33} L${a + 12} ${b - 25} M${a - 5} ${b - 33} L${a + 3} ${b - 24}`);
    el("polygon", { points: `${a + 1},${b - 24} ${a + 17},${b - 30} ${a + 23},${b - 27} ${a + 7},${b - 21}`, fill: th.c.ink }, body);
    el("polygon", { points: `${a + 7},${b - 21} ${a + 23},${b - 27} ${a + 22},${b - 41} ${a + 6},${b - 35}`, fill: "#3A3F44" }, body);
    el("polygon", { points: `${a + 8},${b - 23} ${a + 21},${b - 28} ${a + 20.5},${b - 39} ${a + 7.5},${b - 34}`, fill: tint(th.c.accent, 0.25), class: "u-blink" }, body);
  } else if (o.pose === "point") {
    arm(`M${a - 6} ${b - 34} Q${a - 11} ${b - 27} ${a - 9} ${b - 20} M${a + 6} ${b - 34} L${a + 15} ${b - 44}`);
  } else if (o.pose === "clipboard") {
    arm(`M${a - 6} ${b - 34} Q${a - 11} ${b - 27} ${a - 9} ${b - 20} M${a + 6} ${b - 34} L${a + 11} ${b - 27}`);
    el("rect", { x: a + 8, y: b - 36, width: 9, height: 12, rx: 1.5, fill: "#fff", stroke: th.pal.grey[2] }, body);
    el("path", { d: `M${a + 10} ${b - 31} h5 M${a + 10} ${b - 28} h4`, stroke: th.c.accent, "stroke-width": 1.2 }, body);
  } else {
    arm(`M${a - 6} ${b - 34} Q${a - 11} ${b - 27} ${a - 9} ${b - 20} M${a + 6} ${b - 34} Q${a + 11} ${b - 27} ${a + 9} ${b - 20}`);
  }
  el("circle", { cx: a, cy: b - 46, r: 6.4, fill: skin }, body);
  el("path", { d: `M${a - 6.6} ${b - 46} a6.6 6.6 0 0 1 13.2 0 q-2.5 -2.6 -6.2 -1.6 q-4 1 -7 1.6z`, fill: th.c.ink }, body);
  return g;
}
function robot(p, x, y, z = 0, o = {}) {
  const th = theme(), [a, b] = P(x, y, z), g = grp(p);
  shadow(g, x, y, 11);
  const body = grp(g, o.still ? null : "u-hover"); body.style.animationDelay = (-rnd() * 4).toFixed(2) + "s";
  const acc = o.acc || th.c.accent, side = mix("#FFFFFF", th.c.surface, 0.7);
  el("rect", { x: a - 16, y: b - 30, width: 5.5, height: 13, rx: 2.75, fill: acc }, body);
  el("rect", { x: a + 10.5, y: b - 30, width: 5.5, height: 13, rx: 2.75, fill: acc }, body);
  el("path", { d: `M${a - 11} ${b - 31} h22 v12 a11 9 0 0 1 -22 0z`, fill: "#FFFFFF" }, body);
  el("path", { d: `M${a + 1} ${b - 31} h10 v12 a11 9 0 0 1 -10 8.9z`, fill: side }, body);
  el("line", { x1: a + 4, y1: b - 48, x2: a + 9, y2: b - 56, stroke: th.c.muted, "stroke-width": 1.5 }, body);
  el("circle", { cx: a + 9, cy: b - 57, r: 2.4, fill: acc }, body);
  el("rect", { x: a - 12.5, y: b - 50, width: 25, height: 19, rx: 9.5, fill: "#FFFFFF" }, body);
  el("path", { d: `M${a + 2} ${b - 50} h1 a9.5 9.5 0 0 1 9.5 9.5 a9.5 9.5 0 0 1 -9.5 9.5 h-1z`, fill: side }, body);
  el("rect", { x: a - 10, y: b - 45, width: 20, height: 7, rx: 3.5, fill: th.c.ink }, body);
  el("circle", { cx: a + 4, cy: b - 41.5, r: 1.8, fill: acc, class: "u-blink" }, body);
  return g;
}
function actor(p, kind, x, y, z, o = {}) {
  const [k, pose] = String(kind || "person").split(":");
  return k === "robot" ? robot(p, x, y, z, o) : person(p, x, y, z, Object.assign({ pose }, o));
}
function bubble(p, sx, sy, s, o = {}) {
  const th = theme(), g = grp(p, "u-pop"); if (o.delay != null) g.style.animationDelay = o.delay + "s";
  const w = Math.max(26, s.length * 7.2 + 16);
  el("path", { d: `M${sx} ${sy} h${w} a4 4 0 0 1 4 4 v16 a4 4 0 0 1 -4 4 h${-w + 14} l-8 7 l1 -7 h-7 a4 4 0 0 1 -4 -4 v-16 a4 4 0 0 1 4 -4z`, fill: "#fff", stroke: th.pal.grey[0] }, g);
  txt(g, sx + w / 2 + 2, sy + 16.5, s, { "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: o.c || th.c.accent });
  return g;
}
function chip(p, sx, sy, s, o = {}) {
  const th = theme(), g = grp(p), fs = o.fs || 11, h = o.h || 24, w = s.length * fs * 0.7 + 24;
  const x0 = o.anchor === "end" ? sx - w : o.anchor === "start" ? sx : sx - w / 2;
  el("rect", { x: r1(x0), y: r1(sy - h / 2), width: r1(w), height: h, rx: h / 2, fill: o.bg || th.c.deep }, g);
  txt(g, x0 + w / 2, sy + fs * 0.36, s, { "text-anchor": "middle", class: "u-lbl", fill: o.fg || "#fff", "font-size": fs });
  return g;
}
function pin(p, x, y, z, up, s, o = {}) {
  const th = theme(), [a, b] = P(x, y, z), g = grp(p, "u-float"); g.style.animationDelay = (-rnd() * 3).toFixed(2) + "s";
  const lc = o.line || th.c.deep;
  el("line", { x1: a, y1: b, x2: a, y2: b - up, stroke: lc, "stroke-width": 1 }, g);
  el("circle", { cx: a, cy: b, r: 2.6, fill: lc }, g);
  chip(g, a, b - up - 12, s, o);
  return g;
}
function cloud(p, x, y, z, s = 1) {
  const th = theme(), [a, b] = P(x, y, z), g = grp(p);
  const blobs = [[-44, 8, 24], [-18, -10, 30], [16, -18, 34], [46, -2, 26], [62, 16, 18], [-2, 14, 30], [30, 16, 24], [-36, 22, 16]];
  [[10, 9, tint(th.c.accent, 0.35)], [5, 4.5, tint(th.c.accent, 0.6)], [0, 0, tint(th.c.accent, 0.9)]].forEach(([dx, dy, fill]) => {
    const k = grp(g); blobs.forEach(([cx, cy, r]) => el("circle", { cx: r1(a + (cx + dx) * s), cy: r1(b + (cy + dy) * s), r: r * s, fill }, k));
  });
  return g;
}
function crate(p, s = 13, pal) { const g = grp(p); box(g, -s / 2, -s / 2, 0, s, s, s * 0.78, pal || theme().pal.soft); return g; }
function bulb(p) {
  const th = theme(), g = grp(p);
  el("circle", { cx: 0, cy: -11, r: 12, fill: th.c.warn, opacity: 0.18 }, g);
  el("circle", { cx: 0, cy: -11, r: 7, fill: tint(th.c.warn, 0.3) }, g);
  el("rect", { x: -3, y: -5, width: 6, height: 5, rx: 1, fill: th.c.muted }, g);
  return g;
}
function paper(p) {
  const th = theme(), g = grp(p);
  poly(g, [[-7, -9, 0.5], [7, -9, 0.5], [7, 9, 0.5], [-7, 9, 0.5]], { fill: "#fff", stroke: th.pal.grey[2], "stroke-width": 0.8 });
  [-4, 0, 4].forEach(k => poly(g, [[-4, k, 0.8], [4, k, 0.8], [4, k + 1.4, 0.8], [-4, k + 1.4, 0.8]], { fill: th.c.accent, opacity: 0.6 }));
  return g;
}
function check(p, sx, sy, r = 6, fill) {
  const g = grp(p); el("circle", { cx: sx, cy: sy, r, fill: fill || theme().c.ok }, g);
  el("path", { d: `M${sx - r * 0.45} ${sy} l${r * 0.32} ${r * 0.34} l${r * 0.6} ${-r * 0.66}`, stroke: "#fff", "stroke-width": 1.8, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
  return g;
}
/* gate di controllo a cavallo del nastro. Il fronte va disegnato sopra i colli. */
function gate(back, front, at, axis, z, d, h, pal) {
  const th = theme(); pal = pal || th.pal.deep;
  const [x, y] = at, hw = d / 2;
  let lamp, beam;
  if (axis === "x") {
    box(back, x - 4, y - hw - 10, z, 8, 8, h, pal);
    const f = grp(front);
    beam = poly(f, [[x, y - hw - 2, z + 2], [x, y + hw + 2, z + 2], [x, y + hw + 2, z + h], [x, y - hw - 2, z + h]], { fill: th.c.accent, opacity: 0.1 });
    box(f, x - 4, y + hw + 2, z, 8, 8, h, pal);
    box(f, x - 7, y - hw - 12, z + h, 14, d + 24, 9, th.pal.strong);
  } else {
    box(back, x - hw - 10, y - 4, z, 8, 8, h, pal);
    const f = grp(front);
    beam = poly(f, [[x - hw - 2, y, z + 2], [x + hw + 2, y, z + 2], [x + hw + 2, y, z + h], [x - hw - 2, y, z + h]], { fill: th.c.accent, opacity: 0.1 });
    box(f, x + hw + 2, y - 4, z, 8, 8, h, pal);
    box(f, x - hw - 12, y - 7, z + h, d + 24, 14, 9, th.pal.strong);
  }
  const [la, lb] = P(x, y, z + h + 9);
  el("ellipse", { cx: r1(la), cy: r1(lb), rx: 5, ry: 2.6, fill: th.c.deep }, front);
  lamp = el("circle", { cx: r1(la), cy: r1(lb - 4), r: 4, fill: th.pal.grey[2] }, front);
  return { lamp, beam, top: [x, y, z + h + 9] };
}
/* braccio robotico a due segmenti (cinematica inversa sullo schermo) */
function arm(p, x, y, z, o = {}) {
  const th = theme(), [a, b] = P(x, y, z), g = grp(p);
  shadow(g, x, y, 20);
  el("ellipse", { cx: a, cy: b, rx: 19, ry: 10, fill: shade(th.c.deep, 0.2) }, g);
  el("rect", { x: a - 19, y: b - 12, width: 38, height: 12, fill: th.c.deep }, g);
  el("ellipse", { cx: a, cy: b - 12, rx: 19, ry: 10, fill: th.c.accent2 }, g);
  const s1 = el("line", { stroke: th.c.accent, "stroke-width": 11, "stroke-linecap": "round" }, g);
  const s2 = el("line", { stroke: tint(th.c.accent, 0.35), "stroke-width": 8, "stroke-linecap": "round" }, g);
  el("circle", { cx: a, cy: b - 18, r: 7, fill: th.c.deep }, g);
  const j1 = el("circle", { r: 5.5, fill: th.c.deep }, g), hd = el("path", { fill: th.c.ink }, g);
  const L1 = o.L1 || 54, L2 = o.L2 || 48, bx = a, by = b - 18;
  return (tx, ty) => {
    let dx = tx - bx, dy = ty - by, dd = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1), L1 + L2 - 1);
    const phi = Math.atan2(dy, dx), al = Math.acos((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd)), t1 = phi + (o.flip ? al : -al);
    const ex = bx + L1 * Math.cos(t1), ey = by + L1 * Math.sin(t1), hx = bx + Math.cos(phi) * dd, hy = by + Math.sin(phi) * dd;
    [["x1", bx], ["y1", by], ["x2", ex], ["y2", ey]].forEach(([k, v]) => s1.setAttribute(k, r1(v)));
    [["x1", ex], ["y1", ey], ["x2", hx], ["y2", hy - 6]].forEach(([k, v]) => s2.setAttribute(k, r1(v)));
    j1.setAttribute("cx", r1(ex)); j1.setAttribute("cy", r1(ey));
    hd.setAttribute("d", `M${r1(hx - 7)} ${r1(hy - 8)} h14 v4 h-3 v5 h-2 v-5 h-4 v5 h-2 v-5 h-3z`);
  };
}
function shelf(p, x, y, w, d, H, levels, kind, pal) {
  const th = theme(), g = grp(p);
  box(g, x, y, 0, w, 5, H, th.pal.white);
  box(g, x, y, 0, 6, d, H, th.pal.grey);
  for (let l = 0; l < levels; l++) {
    const z = 6 + l * (H - 10) / levels;
    box(g, x, y, z - 4, w, d, 4, th.pal.grey);
    const n = Math.max(3, Math.floor((w - 28) / 26));
    for (let k = 0; k < n; k++) {
      const ix = x + 14 + k * ((w - 28) / n);
      if (kind === "books") box(g, ix, y + 8, z, 6, d - 22, 20 - ((k * 7 + l * 3) % 6), (k + l) % 2 ? pal.strong : pal.soft);
      else box(g, ix, y + 10, z, 14, d - 26, 14, (k + l) % 3 ? pal.soft : pal.strong);
    }
  }
  box(g, x, y, H - 4, w, d, 5, th.pal.grey);
  box(g, x + w - 6, y, 0, 6, d, H, th.pal.grey);
  return g;
}

/* ---------- percorsi e flussi ---------- */
function route(points) {
  const segs = []; let L = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0));
    segs.push({ a, b, l, L0: L }); L += l;
  }
  return {
    L, segs,
    at(s) {
      s = Math.max(0, Math.min(L, s));
      let k = segs.length - 1;
      for (let i = 0; i < segs.length; i++) if (s <= segs[i].L0 + segs[i].l) { k = i; break; }
      const g = segs[k], u = g.l ? (s - g.L0) / g.l : 0;
      return [g.a[0] + (g.b[0] - g.a[0]) * u, g.a[1] + (g.b[1] - g.a[1]) * u, (g.a[2] || 0) + ((g.b[2] || 0) - (g.a[2] || 0)) * u];
    },
  };
}
function stream(sc, layer, o) {
  const n = o.count || Math.ceil(o.route.L / o.gap) + 1, period = n * o.gap, items = [];
  for (let i = 0; i < n; i++) items.push({ i, G: grp(layer), phase: i * o.gap, k: -1 });
  sc.upd.push(t => {
    for (const it of items) {
      const raw = t * o.speed + it.phase, cyc = Math.floor(raw / period), id = cyc * n + it.i;
      if (cyc !== it.k) { it.k = cyc; it.id = id; it.R = o.routeFor ? o.routeFor(id) : o.route; it.G.textContent = ""; it.parts = o.make(it.G, id); }
      const s = raw % period; it.s = s;
      if (s > it.R.L) { it.G.style.display = "none"; it.live = false; continue; }
      it.G.style.display = ""; it.live = true;
      const q = it.R.at(s), [a, b] = P(q[0], q[1], q[2]); it.q = q;
      const extra = o.update ? o.update(it, s, q, t) || "" : "";
      it.G.setAttribute("transform", `translate(${r1(a)},${r1(b)})${extra}`);
      const f = o.fade == null ? 14 : o.fade;
      it.G.style.opacity = f ? Math.max(0, Math.min(1, s / f, (it.R.L - s) / f)) : 1;
    }
  });
  return items;
}

/* ================= TEMPLATE ================= */
const TPL = {};

/* pipeline: una linea di stazioni che trasforma l'oggetto passo dopo passo */
TPL.pipeline = (sc, spec) => {
  const th = theme(), svg = sc.svg;
  const L = { floor: grp(svg), back: grp(svg), mid: grp(svg), items: grp(svg), front: grp(svg), top: grp(svg) };
  const st = (spec.stations || []).slice(0, 7), n = st.length;
  const GAP = spec.spacing || 175, LEAD = spec.start === "source" ? 70 : 110, TAIL = spec.end && spec.end !== "none" ? 120 : 70;
  const Ltot = LEAD + Math.max(0, n - 1) * GAP + TAIL;
  const turn = !!spec.turn && n >= 3;
  const len1 = turn ? LEAD + Math.ceil(n / 2 - 1) * GAP + GAP * 0.55 : Ltot, len2 = Ltot - len1;
  const at = s => s <= len1 ? [s, 0] : [len1, -(s - len1)];
  const axisAt = s => s <= len1 ? "x" : "y";
  const D = 26, BZ = 16;
  const sPos = st.map((_, i) => LEAD + i * GAP);
  const side = (s, k) => { const [x, y] = at(s); return axisAt(s) === "x" ? [x, y + k] : [x + k, y]; };

  // zone a pavimento (solo primo tratto)
  (spec.zones || []).forEach((z, zi) => {
    const a = Math.max(0, (sPos[z.from] ?? 0) - GAP / 2 + 6), b = Math.min(len1, (sPos[z.to] ?? sPos[n - 1]) + GAP / 2 - 6);
    const style = z.style || ["dashed", "soft", "solid"][zi % 3];
    const attrs = style === "dashed" ? { fill: "none", stroke: th.pal.grey[2], "stroke-width": 2, "stroke-dasharray": "6 8" }
      : style === "soft" ? { fill: mix(th.c.accent, "#ffffff", 0.95), stroke: tint(th.c.accent, 0.35), "stroke-width": 2, "stroke-dasharray": "10 6" }
      : { fill: mix(th.c.accent, "#ffffff", 0.88), stroke: th.c.accent, "stroke-width": 2 };
    poly(L.floor, [[a, -100, 0], [b, -100, 0], [b, 100, 0], [a, 100, 0]], attrs);
    if (z.label) isoText(L.floor, z.label.toUpperCase(), a + 12, 92, 0, "top", { "font-size": 15, "font-weight": 600, fill: style === "solid" ? th.c.deep : style === "soft" ? th.c.accent : th.c.muted, "letter-spacing": "2" });
  });
  if (spec.area) poly(L.floor, [[-30, -85, 0], [Math.min(len1, sPos[Math.min(n - 1, 1)] + GAP / 2), -85, 0], [Math.min(len1, sPos[Math.min(n - 1, 1)] + GAP / 2), 100, 0], [-30, 100, 0]], { fill: "none", stroke: th.c.warn, "stroke-width": 3, class: "u-ants", "stroke-linejoin": "round" });

  // sala di controllo
  if (spec.hq) {
    const bx = Math.max(40, len1 * 0.3), by = -300, bw = 190, bd = 80, bh = 118;
    box(L.back, bx, by, 0, bw, bd, bh, th.pal.soft);
    const win = [[bx + 18, by + bd, 26], [bx + bw - 18, by + bd, 26], [bx + bw - 18, by + bd, 92], [bx + 18, by + bd, 92]];
    const id = "w" + Math.random().toString(36).slice(2, 8);
    poly(el("clipPath", { id }, el("defs", null, svg)), win, {});
    poly(L.back, win, { fill: th.c.surface });
    const ins = grp(L.back); ins.setAttribute("clip-path", `url(#${id})`);
    person(ins, bx + 60, by + 50, 0, { pose: "laptop", shirt: th.c.ink }); person(ins, bx + 95, by + 40, 0); robot(ins, bx + 140, by + 48, 0);
    poly(L.back, [[bx + 18, by + bd, 26], [bx + bw - 18, by + bd, 26], [bx + bw - 18, by + bd, 30], [bx + 18, by + bd, 30]], { fill: th.pal.soft[2] });
    const lab = String(spec.hq.label || "").toUpperCase().slice(0, 14), fs = Math.min(26, 170 / Math.max(6, lab.length) * 1.55);
    isoText(L.back, lab, bx + 14, by + 52, bh, "top", { "font-size": fs, "font-weight": 700, fill: th.pal.soft[2], "letter-spacing": "1" });
    isoText(L.back, lab, bx + 14, by + 52, bh + 3, "top", { "font-size": fs, "font-weight": 700, fill: "#FFFFFF", "letter-spacing": "1" });
    const end = at(Ltot), [c1x, c1y] = P(bx + bw, by + 40, 14), [c2x, c2y] = P(end[0], end[1] - 40, 30);
    el("path", { d: `M${r1(c1x)} ${r1(c1y)} C ${r1(c1x + 80)} ${r1(c1y - 30)}, ${r1(c2x - 40)} ${r1(c2y - 60)}, ${r1(c2x - 6)} ${r1(c2y - 8)}`, fill: "none", stroke: th.c.warn, "stroke-width": 3, "stroke-linecap": "round" }, L.back);
  }
  // binario sopraelevato (memoria/contesto condiviso)
  let glowUpd = null;
  if (spec.overhead) {
    const zr = 200, y0 = -110;
    box(L.back, -90, y0, 0, 10, 10, zr, th.pal.deep); box(L.back, len1 - 10, y0, 0, 10, 10, zr, th.pal.deep);
    box(L.back, -94, y0 - 4, zr, len1 + 88, 18, 14, th.pal.alt);
    isoText(L.back, String(spec.overhead.label || ""), 20, y0 + 14, zr + 2, "side", { "font-size": 11, "font-weight": 600, fill: "#FFFFFF", "letter-spacing": "1.2" });
    const g0 = P(-90, y0 + 14, zr + 7), g1 = P(len1 - 10, y0 + 14, zr + 7), glow = el("circle", { r: 7, fill: tint(th.c.accent, 0.6) }, L.back);
    glowUpd = t => { const u = (t * 0.25) % 1; glow.setAttribute("cx", r1(g0[0] + (g1[0] - g0[0]) * u)); glow.setAttribute("cy", r1(g0[1] + (g1[1] - g0[1]) * u)); };
  }
  // sorgente
  if (spec.start === "source") {
    box(L.back, -84, -28, 0, 56, 56, 40, th.pal.deep);
    if (spec.source_label) isoText(L.back, String(spec.source_label).toUpperCase().slice(0, 8), -76, 10, 40, "top", { "font-size": 12, "font-weight": 700, fill: tint(th.c.accent, 0.3), "letter-spacing": "2" });
    person(L.front, -66, 70, 0, { pose: "laptop" });
  }

  // attori dietro la linea
  const actorsBack = [], actorsFront = [];
  st.forEach((s, i) => {
    const acts = (s.actors || (s.kind === "filter" ? [] : ["person", "robot"])).slice(0, 3);
    acts.forEach((k, j) => {
      const front = j === 1 && acts.length > 1 && s.kind !== "filter";
      const off = (j - (acts.length - 1) / 2) * 44;
      (front ? actorsFront : actorsBack).push({ k, s: sPos[i] + (front ? 10 : off), i, j });
    });
  });
  actorsBack.forEach(a => { const q = side(a.s, -54); actor(L.back, a.k, q[0], q[1], 0, { shirt: a.j % 2 ? th.c.accent2 : th.c.accent }); });

  // nastri
  belt(L.mid, [0, 0], [len1, 0], 0, { d: D, h: BZ });
  if (turn) belt(L.mid, [len1, 0], [len1, -len2], 0, { d: D, h: BZ });

  // fine linea
  const endP = at(Ltot);
  if (spec.end === "cloud") { cloud(L.back, endP[0] + (turn ? 0 : 60), endP[1] - (turn ? 60 : 0), 26, 1.2); }
  if (spec.end === "store") { box(L.back, endP[0] + 4, endP[1] - 40, 0, 64, 80, 58, th.pal.white); box(L.back, endP[0] + 4, endP[1] - 40, 58, 64, 80, 5, th.pal.strong); }
  if (spec.end === "pile") {
    const pg = grp(L.back), cols = [th.pal.soft, th.pal.warn, th.pal.bad, th.pal.grey];
    for (let i = 0; i < 11; i++) {
      const px = endP[0] + 60 + (rnd() - 0.5) * 70, py = (rnd() - 0.5) * 70, pz = i > 6 ? 10 : 0, g = grp(pg), [a, b] = P(px, py, pz);
      g.setAttribute("transform", `translate(${r1(a)},${r1(b)}) rotate(${r1((rnd() - 0.5) * 50)})`); box(g, -7, -7, 0, 14, 14, 11, cols[i % 4]);
    }
  }

  // stazioni
  const gates = [], arms = [];
  st.forEach((s, i) => {
    const sp = sPos[i], [x, y] = at(sp), ax = axisAt(sp), kind = s.kind || "work";
    s._c = s.color === "ok" ? th.pal.okS : s.color === "warn" ? solid(th.c.warn) : th.series[i % 4];
    if (kind === "gate" || kind === "press") gates[i] = gate(L.mid, L.front, [x, y], ax, 0, D, kind === "press" ? 72 : 64, kind === "press" ? th.pal.deep : undefined);
    if (kind === "press") { const f = grp(L.front); if (ax === "x") box(f, x - 9, y - D / 2 - 13, 72, 18, D + 26, 12, s._c); else box(f, x - D / 2 - 13, y - 9, 72, D + 26, 18, 12, s._c); }
    if (kind === "filter") {
      const bq = side(sp, 58), aq = side(sp, -64);
      box(L.front, bq[0] - 26, bq[1] - 4, 0, 52, 46, 22, th.pal.grey);
      poly(L.front, [[bq[0] - 22, bq[1], 22.2], [bq[0] + 22, bq[1], 22.2], [bq[0] + 22, bq[1] + 38, 22.2], [bq[0] - 22, bq[1] + 38, 22.2]], { fill: th.c.muted });
      arms[i] = { aim: arm(L.back, aq[0], aq[1], 0), rest: P(aq[0], aq[1] + 40, 70) };
    }
    if (kind === "inspect") {
      const pq = side(sp, 64); person(L.front, pq[0], pq[1], 0, { pose: "point" });
      const [ma, mb] = P(x, y, 40), lens = grp(L.front);
      el("line", { x1: ma + 10, y1: mb + 10, x2: ma + 22, y2: mb + 26, stroke: th.c.deep, "stroke-width": 4, "stroke-linecap": "round" }, lens);
      gates[i] = { lens: el("circle", { cx: ma, cy: mb, r: 14, fill: "rgba(255,255,255,.45)", stroke: th.c.deep, "stroke-width": 3 }, lens) };
    }
    if (s.artifact) {
      const top = grp(L.top, "u-float"); top.style.animationDelay = (-i * 0.6) + "s";
      const [da, db] = P(x, y, 128), w = s.artifact.length * 8 + 44;
      el("line", { x1: da, y1: db + 20, x2: P(x, y, 92)[0], y2: P(x, y, 92)[1], stroke: s._c[1], "stroke-width": 1, "stroke-dasharray": "2 4" }, top);
      el("rect", { x: da - w / 2, y: db - 18, width: w, height: 38, rx: 4, fill: "#FFFFFF", stroke: th.pal.grey[0] }, top);
      el("path", { d: `M${da - w / 2 + 12} ${db - 9} h11 l5 5 v15 h-16z`, fill: s._c[1] }, top);
      txt(top, da - w / 2 + 36, db + 5, s.artifact, { "font-size": 14, "font-weight": 600, fill: th.c.deep });
      if (s.label) txt(top, da, db - 26, String(s.label).toUpperCase(), { "text-anchor": "middle", class: "u-lbl", fill: s._c[1], "font-size": 10.5 });
    } else if (s.label) {
      const hz = kind === "gate" ? 74 : kind === "press" ? 84 : 30;
      pin(L.top, x, y, hz, kind === "filter" ? 70 : 42, s.label, { bg: i % 2 ? th.c.accent : th.c.deep });
    }
    if (s.say) { const q = side(sp, -54), [a, b] = P(q[0], q[1], 0); bubble(L.back, a - 6, b - 94, String(s.say).slice(0, 14), { delay: -i * 1.1 }); }
  });
  actorsFront.forEach(a => { const q = side(a.s, 62); actor(L.front, a.k, q[0], q[1], 0, { shirt: th.c.accent2 }); });
  if (spec.end_label && spec.end && spec.end !== "none") {
    if (spec.end === "pile") { const [wa, wb] = P(endP[0] + 60, 0, 70), w = grp(L.top, "u-float"); el("path", { d: `M${wa} ${wb - 16} l15 26 h-30z`, fill: th.c.warn }, w); txt(w, wa, wb + 6, "!", { "text-anchor": "middle", "font-size": 15, "font-weight": 700, fill: "#fff" }); chip(w, wa + 22, wb - 3, spec.end_label, { anchor: "start", bg: "#FFFFFF", fg: th.c.muted }); }
    else pin(L.top, endP[0] + (turn || spec.end === "store" ? 30 : 60), endP[1] - (turn ? 60 : 0), 76, 36, spec.end_label, { bg: "#FFFFFF", fg: th.c.deep });
  }

  // flusso
  const chaosUntil = spec.chaos_until == null ? -1 : spec.chaos_until >= n ? Ltot + 100 : sPos[spec.chaos_until];
  const pts3 = [[4, 0, BZ]];
  if (spec.start === "source") pts3.unshift([-56, 0, 46], [-56, 0, 60], [-6, 0, 30]);
  pts3.push([len1, 0, BZ]); if (turn) pts3.push([len1, -len2, BZ]);
  if (spec.end === "pile") pts3.push([len1 + 22, 0, 12], [len1 + 44, 0, 0]);
  const main = route(pts3);
  const rejectBy = {}; st.forEach((s, i) => { if ((s.kind || "") === "filter") rejectBy[i] = s.reject_every || 4; });
  const rejRoutes = {};
  Object.keys(rejectBy).forEach(i => {
    const sp = sPos[i], bq = side(sp, 58), pre = pts3.filter(q => q[1] === 0 && q[0] < Math.min(sp, len1) - 0.1);
    if (sp > len1) pre.push([len1, 0, BZ]);
    rejRoutes[i] = route([...pre, [...at(sp), BZ], [bq[0], bq[1] - 8, 30], [bq[0], bq[1] + 18, 18]]);
  });
  const sAt = q => { // distanza lungo la linea per un punto del nastro
    if (q[1] <= -0.01 && turn) return len1 - q[1];
    return q[0];
  };
  const isRej = id => { for (const i in rejectBy) if (id % rejectBy[i] === rejectBy[i] - 2) return +i; return -1; };
  const items = stream(sc, L.items, {
    route: main, gap: spec.gap || 76, speed: spec.speed || 38, fade: 14,
    routeFor: id => { const k = isRej(id); return k >= 0 ? rejRoutes[k] : main; },
    make(g, id) {
      const parts = { bulb: spec.start === "idea" ? bulb(g) : null, doc: spec.start === "doc" ? paper(g) : null };
      parts.base = crate(g, 15, th.pal.white);
      parts.messy = crate(g, 15, [th.pal.soft, th.pal.warn, th.pal.bad, th.pal.grey][id % 4]);
      parts.done = crate(g, 15, th.pal.strong);
      parts.rej = crate(g, 15, th.pal.warn);
      parts.sheets = st.map((s, i) => { if ((s.kind || "") !== "press" && !s.artifact) return null; const k = grp(g); box(k, -7, -7, 12 + i * 3.2, 14, 14, 2.6, s._c); return k; });
      parts.ring = el("circle", { cx: 0, cy: -6, r: 13, fill: "none", stroke: th.c.accent, "stroke-width": 2 }, g);
      parts.ok = check(g, 0, -24 - parts.sheets.filter(Boolean).length * 3, 5.5);
      parts.sampled = id % 3 === 0; parts.rejected = isRej(id) >= 0;
      return parts;
    },
    update(it, s, q, t) {
      const p = it.parts, sl = q[2] > BZ + 0.5 && q[0] < 0 ? -1 : sAt(q);
      const passed = i => sl >= sPos[i];
      const firstS = n ? sPos[0] : 0, verified = st.some((x, i) => (x.kind === "gate" || x.check) && passed(i));
      if (p.bulb) p.bulb.style.display = sl < firstS ? "" : "none";
      if (p.doc) p.doc.style.display = sl < firstS ? "" : "none";
      const hasStart = !!(p.bulb || p.doc);
      const chaos = sl < chaosUntil;
      p.messy.style.display = chaos && !(hasStart && sl < firstS) ? "" : "none";
      p.rej.style.display = p.rejected && sl >= 0 && st.some((x, i) => x.kind === "filter" && sl > sPos[i] - GAP * 0.8) ? "" : "none";
      const showBase = !chaos && !(hasStart && sl < firstS) && p.rej.style.display === "none";
      p.done.style.display = showBase && verified ? "" : "none";
      p.base.style.display = showBase && !verified ? "" : "none";
      p.sheets.forEach((k, i) => k && (k.style.display = passed(i) ? "" : "none"));
      p.ok.style.display = verified && !p.rejected ? "" : "none";
      const insp = st.findIndex(x => x.kind === "inspect");
      p.ring.style.display = insp >= 0 && p.sampled && sl > sPos[insp] - 30 && !verified ? "" : "none";
      if (chaos) return ` translate(0,${r1(Math.sin(t * 7 + it.id) * 1.5)}) rotate(${r1(Math.sin(t * 6 + it.id * 2) * 9)})`;
      if (spec.end === "pile" && q[0] > len1) return ` rotate(${r1((q[0] - len1) * 2.2)})`;
      return "";
    },
  });
  // stato delle stazioni: luci, braccio, sincronizzazione con le card
  let last = -2;
  sc.upd.push(t => {
    if (glowUpd) glowUpd(t);
    const hit = new Array(n).fill(false); let active = -1;
    for (const it of items) {
      if (!it.live) continue;
      const q = it.q, sl = q[2] > BZ + 0.5 && q[0] < 0 ? -1 : sAt(q);
      st.forEach((s, i) => { if (Math.abs(sl - sPos[i]) < 12) { hit[i] = true; active = i; } });
      Object.keys(arms).forEach(i => { if (it.parts.rejected && sl > sPos[i] - 46 && sl < sPos[i] + 4 && Math.abs(q[2] - BZ) < 1) arms[i].target = P(q[0], q[1], q[2]); });
    }
    gates.forEach((g, i) => {
      if (!g) return;
      if (g.lamp) { g.lamp.setAttribute("fill", hit[i] ? (st[i]._c[1] || th.c.ok) : th.pal.grey[2]); g.beam.setAttribute("opacity", hit[i] ? 0.34 : 0.1); if (st[i].kind === "gate") g.lamp.setAttribute("fill", hit[i] ? th.c.ok : th.pal.grey[2]); }
      if (g.lens) g.lens.setAttribute("stroke", hit[i] ? th.c.accent : th.c.deep);
    });
    Object.values(arms).forEach(a => { if (a.target) { a.aim(a.target[0] - 4, a.target[1] - 10); a.target = null; } else a.aim(a.rest[0], a.rest[1] + Math.sin(t * 2) * 6); });
    if (active >= 0 && active !== last) { last = active; sc.host.dispatchEvent(new CustomEvent("unfold:step", { bubbles: true, detail: { index: active } })); }
  });
};

/* loop: un ciclo continuo attorno a un agente centrale, con persone sopra */
TPL.loop = (sc, spec) => {
  const th = theme(), svg = sc.svg;
  const back = grp(svg), ring = grp(svg), items = grp(svg), front = grp(svg), top = grp(svg);
  const names = (spec.stations || []).slice(0, 8), N = names.length || 6, R = 120;
  const rx = R * C * Math.SQRT2, ry = R * S * Math.SQRT2, [cx, cy] = P(0, 0, 0);
  const ang = i => -Math.PI * 0.75 + Math.PI / N + i * (Math.PI * 2 / N);
  const stn = names.map((n, i) => ({ n, x: Math.cos(ang(i)) * (R + 52), y: Math.sin(ang(i)) * (R + 52) }));
  const draw = (s, layer) => { box(layer, s.x - 14, s.y - 14, 0, 28, 28, 18, th.pal.white); const [a, b] = P(s.x, s.y, 18); chip(layer, a, b - 18, s.n, { bg: mix(th.c.accent, "#fff", 0.88), fg: th.c.deep, h: 20, fs: 10 }); };
  stn.forEach(s => { if (P(s.x, s.y)[1] < cy) draw(s, back); });
  el("ellipse", { cx, cy: cy + 5, rx, ry, fill: "none", stroke: tint(th.c.accent, 0.3), "stroke-width": 26 }, ring);
  el("ellipse", { cx, cy, rx, ry, fill: "none", stroke: th.belt, "stroke-width": 22 }, ring);
  el("ellipse", { cx, cy, rx, ry, fill: "none", stroke: "#8E99A3", "stroke-width": 1.4, class: "u-flow", style: "animation-duration:.35s" }, ring);
  box(ring, -24, -24, 0, 48, 48, 18, th.pal.strong);
  robot(ring, 0, 0, 18, { acc: "#FFFFFF" });
  const [ra, rb] = P(0, 0, 18);
  if (spec.center_label) chip(ring, ra, rb + 30, spec.center_label, { bg: th.c.accent, h: 20, fs: 10 });
  const K = 9, pk = [];
  for (let i = 0; i < K; i++) pk.push(crate(items, 12, i % 3 ? th.pal.soft : th.pal.strong));
  sc.upd.push(t => {
    pk.forEach((g, i) => {
      const a = t * (spec.speed || 0.9) + i * (Math.PI * 2 / K), [x, y] = P(Math.cos(a) * R, Math.sin(a) * R, 2);
      g.setAttribute("transform", `translate(${r1(x)},${r1(y + 3)})`);
      const want = y > cy ? front : items; if (g.parentNode !== want) want.appendChild(g);
    });
    const k = Math.floor(((t * (spec.speed || 0.9)) / (Math.PI * 2 / N)) % N);
    if (k !== sc._lk) { sc._lk = k; sc.host.dispatchEvent(new CustomEvent("unfold:step", { bubbles: true, detail: { index: k } })); }
  });
  stn.forEach(s => { if (P(s.x, s.y)[1] >= cy) draw(s, top); });
  const ov = Math.min(3, spec.overseers ?? 2);
  if (ov > 0) {
    const deck = grp(top, "u-hover");
    box(deck, -60, -60, 175, 70, 60, 7, th.pal.white);
    for (let i = 0; i < ov; i++) person(deck, -46 + i * 26, -22 - i * 8, 182, { pose: i === 1 ? "laptop" : "point", still: true, shirt: i % 2 ? th.c.accent : th.c.deep });
    const [da, db] = P(10, 0, 175);
    el("line", { x1: da, y1: db, x2: cx, y2: cy - 70, stroke: th.c.accent, "stroke-width": 1.2, "stroke-dasharray": "3 5", class: "u-flow" }, top);
    if (spec.overseers_label) { const [la, lb] = P(-25, -30, 240); chip(top, la, lb, spec.overseers_label, { bg: "#FFFFFF", fg: th.c.deep, h: 20, fs: 10 }); }
  }
};

/* hub: un coordinatore al centro che delega a più agenti in parallelo */
TPL.hub = (sc, spec) => {
  const th = theme(), svg = sc.svg;
  const lay = { back: grp(svg), backItems: grp(svg), center: grp(svg), front: grp(svg), frontItems: grp(svg), frontBots: grp(svg), top: grp(svg) };
  const spokes = (spec.spokes || [{}, {}, {}, {}]).slice(0, 6), N = spokes.length;
  const R0 = 32, R1 = 158;
  spokes.forEach((sp, i) => {
    const a = -Math.PI * 0.75 + (i + 0.5) * (Math.PI * 2 / N), ux = Math.cos(a), uy = Math.sin(a);
    const isFront = (ux + uy) > 0.05;
    const bl = isFront ? lay.front : lay.back, il = isFront ? lay.frontItems : lay.backItems, bot = isFront ? lay.frontBots : lay.back;
    belt(bl, [ux * R0, uy * R0], [ux * (R1 - 18), uy * (R1 - 18)], 0, { h: 12 });
    actor(bot, sp.actor || "robot", ux * (R1 + 10), uy * (R1 + 10), 0);
    if (sp.label) { const [a2, b2] = P(ux * (R1 + 10), uy * (R1 + 10), 0); chip(lay.top, a2, b2 + 18, sp.label, { bg: "#FFFFFF", fg: th.c.deep, h: 20, fs: 10 }); }
    const R = route([[ux * 30, uy * 30, 12], [ux * (R1 - 22), uy * (R1 - 22), 12], [ux * 30, uy * 30, 12]]);
    stream(sc, il, {
      route: R, count: 2, gap: R.L / 2 + 14, speed: 38 + i * 4, fade: 8,
      make(g) { const task = crate(g, 12, th.pal.soft), back = grp(g); crate(back, 12, th.pal.ok); if (spec.back_tag) txt(back, 0, -16, spec.back_tag, { "text-anchor": "middle", "font-size": 9, "font-weight": 700, fill: th.c.ok }); return { task, back }; },
      update(it, s) { const b = s > R.L / 2; it.parts.task.style.display = b ? "none" : ""; it.parts.back.style.display = b ? "" : "none"; },
    });
  });
  box(lay.center, -26, -26, 0, 52, 52, 14, th.pal.strong);
  actor(lay.center, spec.center_actor || "person:laptop", 0, 0, 14, { shirt: th.c.deep });
  const [ca, cb] = P(0, 0, 14);
  el("ellipse", { cx: ca, cy: cb, rx: 40, ry: 20, fill: "none", stroke: th.c.accent, "stroke-width": 1.5, class: "u-pulse" }, lay.center);
  if (spec.center_label) chip(lay.top, ca, cb + 32, spec.center_label, { bg: th.c.deep, h: 22, fs: 10 });
};

/* stairs: processo sequenziale lento, una fase alla volta */
TPL.stairs = (sc, spec) => {
  const th = theme(), svg = sc.svg, back = grp(svg), items = grp(svg);
  const names = (spec.steps || []).slice(0, 8), N = names.length || 5, H = i => (N - i) * 16 + 8;
  names.forEach((nm, i) => {
    box(back, i * 58, 0, 0, 52, 52, H(i), i % 2 ? th.pal.grey : th.pal.white);
    isoText(back, String(nm).toUpperCase().slice(0, 10), i * 58 + 6, 47, H(i), "top", { "font-size": 9.5, "font-weight": 600, fill: th.c.muted, "letter-spacing": "1" });
  });
  const pk = crate(items, 16, th.pal.grey), hour = grp(items);
  el("path", { d: "M-6 -46 h12 l-12 14 h12z", fill: "none", stroke: th.c.muted, "stroke-width": 1.6, "stroke-linejoin": "round" }, hour);
  sc.upd.push(t => {
    const Tt = spec.step_seconds || 2.6, k = Math.floor(t / Tt) % (N + 1), u = (t % Tt) / Tt;
    let x, z, hop = 0;
    if (k >= N - 1) { x = (N - 1) * 58 + 26; z = H(N - 1); }
    else { const m = u < 0.72 ? 0 : (u - 0.72) / 0.28, e = m * m * (3 - 2 * m); x = k * 58 + 26 + 58 * e; z = H(k) + (H(k + 1) - H(k)) * e; hop = Math.sin(Math.PI * e) * 22; }
    const [a, b] = P(x, 26, z + hop);
    pk.setAttribute("transform", `translate(${r1(a)},${r1(b)})`);
    hour.setAttribute("transform", `translate(${r1(a)},${r1(b)}) rotate(${(Math.floor(t / 1.3) % 2) * 180},0,-39)`);
    const op = k >= N ? Math.max(0, 1 - u * 2) : 1; pk.style.opacity = op; hour.style.opacity = op;
    if (k !== sc._lk && k < N) { sc._lk = k; sc.host.dispatchEvent(new CustomEvent("unfold:step", { bubbles: true, detail: { index: k } })); }
  });
};

/* exchange: depositi condivisi e progetti che depositano/prelevano */
TPL.exchange = (sc, spec) => {
  const th = theme(), svg = sc.svg;
  const floor = grp(svg), back = grp(svg), items = grp(svg), front = grp(svg), top = grp(svg);
  const stores = (spec.stores || [{ label: "" }]).slice(0, 3), clients = (spec.clients || [{}, {}, {}]).slice(0, 4);
  const SX = i => i * 250, CX = j => -60 + j * 230;
  stores.forEach((s, i) => {
    const pal = i % 2 ? { soft: th.pal.altSoft, strong: th.pal.alt } : { soft: th.pal.soft, strong: th.pal.strong };
    shelf(back, SX(i) - 10, -200, 190, 44, 120, 3, s.kind === "books" ? "books" : "boxes", pal);
    if (s.label) pin(top, SX(i) + 85, -178, 120, 36, s.label, { bg: i % 2 ? th.c.accent2 : th.c.accent });
  });
  const flows = (spec.flows || []).slice(0, 5), cols = [th.c.accent, th.c.ok, th.c.accent2, th.c.warn, th.c.deep], pals = [th.pal.soft, th.pal.ok, th.pal.alt, th.pal.warn, th.pal.deep];
  const node = ref => { const k = String(ref || "c0"), i = parseInt(k.slice(1)) || 0; return k[0] === "s" ? { x: SX(Math.min(i, stores.length - 1)) + 75, y: -150, store: true } : { x: CX(Math.min(i, clients.length - 1)) + 30, y: 90, store: false }; };
  flows.forEach((f, k) => {
    const A = node(f.from), B = node(f.to), mid = -40 - k * 22, dx = (k % 2 ? 14 : -14) * Math.floor(k / 2 + 1);
    const ptsF = [[A.x + dx, A.y, 0], [A.x + dx, mid, 0], [B.x + dx, mid, 0], [B.x + dx, B.y, 0]];
    el("polyline", { points: pts(ptsF), fill: "none", stroke: cols[k], "stroke-width": 2.5, "stroke-dasharray": "8 7", class: "u-ants", opacity: 0.55, "stroke-linejoin": "round" }, floor);
    const R = route(ptsF);
    stream(sc, items, { route: R, gap: 70, speed: 36, fade: 14, make(g) { return { c: k === 2 ? (() => { const q = grp(g); box(q, -3, -9, 0, 6, 18, 16, pals[k]); return q; })() : crate(g, 13, pals[k]) }; } });
    if (f.label) { const [a, b] = P(B.x + dx, (mid + B.y) / 2, 0); chip(top, a + 16, b, f.label, { anchor: "start", bg: "#FFFFFF", fg: cols[k] }); }
  });
  clients.forEach((c, j) => {
    const x = CX(j);
    box(front, x - 30 + 30, 90, 0, 60, 60, 42, th.pal.white);
    box(front, x - 30 + 30, 90, 42, 60, 60, 4, th.pal.soft);
    if (c.label) pin(top, x + 30, 120, 46, 26, c.label, { bg: "#FFFFFF", fg: th.c.deep });
    actor(front, j % 2 ? "robot" : "person:laptop", x + 10, 190, 0);
  });
};

/* dialog: due attori che si scambiano messaggi, uno alla volta */
TPL.dialog = (sc, spec) => {
  const th = theme(), svg = sc.svg, mid = grp(svg), front = grp(svg);
  const Lp = spec.left || {}, Rp = spec.right || {};
  actor(mid, Lp.actor || "person:laptop", -50, 20, 0);
  actor(mid, Rp.actor || "robot", 60, -20, 0);
  const A = P(-36, 20, 56), B = P(52, -20, 66);
  el("path", { d: `M${r1(A[0])} ${r1(A[1])} Q ${r1((A[0] + B[0]) / 2)} ${r1(A[1] - 70)} ${r1(B[0])} ${r1(B[1])}`, fill: "none", stroke: th.pal.grey[2], "stroke-width": 1.5, "stroke-dasharray": "3 6", class: "u-flow" }, mid);
  const card = grp(front), msg = grp(card), code = grp(card);
  el("rect", { x: -13, y: -9, width: 26, height: 18, rx: 3, fill: th.c.accent }, msg); el("path", { d: "M-13 -7 l13 9 l13 -9", stroke: "#fff", "stroke-width": 1.6, fill: "none" }, msg);
  el("rect", { x: -13, y: -9, width: 26, height: 18, rx: 3, fill: th.c.deep }, code); txt(code, 0, 4.5, "</>", { "text-anchor": "middle", "font-size": 11, "font-weight": 700, fill: "#fff" });
  const [la, lb] = P(-50, 20, 0), [ra, rb] = P(60, -20, 0);
  if (Lp.label) chip(front, la, lb + 22, Lp.label, { bg: "#FFFFFF", fg: th.c.deep, h: 20, fs: 9 });
  if (Rp.label) chip(front, ra, rb + 22, Rp.label, { bg: "#FFFFFF", fg: th.c.deep, h: 20, fs: 9 });
  const lab = txt(front, 0, 104, "", { "text-anchor": "middle", class: "u-lbl", fill: th.c.muted, "font-size": 9 });
  sc.upd.push(t => {
    const Tt = 2.4, k = Math.floor(t / Tt), u = (t % Tt) / Tt, e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const fwd = k % 2 === 0, s0 = fwd ? A : B, s1 = fwd ? B : A;
    card.setAttribute("transform", `translate(${r1(s0[0] + (s1[0] - s0[0]) * e)},${r1(s0[1] + (s1[1] - s0[1]) * e - Math.sin(Math.PI * e) * 35)})`);
    msg.style.display = fwd ? "" : "none"; code.style.display = fwd ? "none" : "";
    lab.textContent = fwd ? (spec.forward || "→") : (spec.back || "←");
  });
};

/* ================= runtime ================= */
const SCENES = [];
let vis = null;
function observe() {
  vis = vis || new IntersectionObserver(es => es.forEach(e => {
    const sc = SCENES.find(s => s.host === e.target); if (!sc) return;
    sc.on = e.isIntersecting && !REDUCED; sc.svg.classList.toggle("play", sc.on);
  }), { threshold: 0.05 });
  SCENES.forEach(sc => { if (sc.watched) return; sc.watched = true; vis.observe(sc.host); if (SHOT) { sc.on = true; sc.svg.classList.add("play"); } });
}
function mount(host) {
  let spec; try { spec = JSON.parse(host.querySelector("script[type='application/json']").textContent); } catch (e) { return; }
  const tpl = TPL[spec.template]; if (!tpl) return;
  const svg = el("svg", { class: "u-scene", role: "img", "aria-label": spec.alt || "", preserveAspectRatio: "xMidYMid meet" });
  host.appendChild(svg);
  const sc = { svg, host, upd: [], t: SHOT ? 6 : 0, on: false };
  tpl(sc, spec);
  sc.upd.forEach(f => f(sc.t));
  // inquadratura automatica sul contenuto
  try {
    const bb = svg.getBBox(), pad = 26, top = 34;
    svg.setAttribute("viewBox", `${r1(bb.x - pad)} ${r1(bb.y - top)} ${r1(bb.width + pad * 2)} ${r1(bb.height + top + pad)}`);
    const ratio = (bb.height + top + pad) / (bb.width + pad * 2);
    svg.style.aspectRatio = `${r1(bb.width + pad * 2)} / ${r1(bb.height + top + pad)}`;
    host.style.setProperty("--scene-ratio", ratio);
    svg.style.maxWidth = Math.round((bb.width + pad * 2) * (spec.max_scale || 1.5)) + "px";
  } catch (e) { /* getBBox non disponibile */ }
  SCENES.push(sc);
}
let loop = false;
function start() {
  document.querySelectorAll("[data-scene]:not([data-mounted])").forEach(h => { h.dataset.mounted = "1"; mount(h); });
  observe();
  // card e passi sincronizzati con la scena
  document.querySelectorAll("[data-sync]:not([data-synced])").forEach(list => {
    const host = document.getElementById(list.dataset.sync); if (!host) return;
    list.dataset.synced = "1";
    host.addEventListener("unfold:step", e => [...list.children].forEach((c, i) => c.classList.toggle("on", i === e.detail.index)));
  });
  if (loop) return; loop = true;
  let prev = performance.now();
  const frame = now => {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    for (const sc of SCENES) if (sc.on && sc.host.isConnected) { sc.t += dt; for (const f of sc.upd) f(sc.t); }
    requestAnimationFrame(frame);
  };
  if (!REDUCED && document.documentElement.dataset.motion !== "off") requestAnimationFrame(frame);
}
window.Unfold = {
  start, templates: TPL,
  kit: { P, C, S, r1, el, grp, pts, txt, box, poly, shadow, isoText, belt, person, robot, actor, bubble, chip, pin, cloud, crate, bulb, paper, check, gate, arm, shelf, route, stream, theme, mix, tint, shade, solid },
};
if (!window.UNFOLD_MANUAL) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start(); }
})();
