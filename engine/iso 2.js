/* Unfold iso kit — gira dentro l'iframe isolato di ogni scena animata.
 * Il codice della scena (scritto dal modello) riceve `U` e compone un mondo isometrico:
 * pavimento (U.floor), entità ordinate in profondità (U.world), etichette sopra tutto (U.sky).
 * Il kit gestisce inquadratura, tempo, passi sincronizzati con le card e messaggi con la pagina. */
(function () {
"use strict";
const CFG = window.UNFOLD_FRAME || {};
const NS = "http://www.w3.org/2000/svg";
const C = Math.cos(Math.PI / 6), S = 0.5, SQ2 = Math.SQRT2;
const P = (x, y, z = 0) => [(x - y) * C, (x + y) * S - z];
const r1 = n => Math.round(n * 10) / 10;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const seg = (u, a, b) => clamp((u - a) / (b - a));
const ease = {
  linear: u => u,
  in: u => u * u * u,
  out: u => 1 - Math.pow(1 - u, 3),
  inOut: u => u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2,
  back: u => { const k = 1.70158; return 1 + (k + 1) * Math.pow(u - 1, 3) + k * Math.pow(u - 1, 2); },
  bounce: u => { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75; if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375; return n * (u -= 2.625 / d) * u + 0.984375; },
};

/* ---------- colori ---------- */
function hexToRgb(h) { h = String(h || "#000").replace("#", ""); if (h.length === 3) h = h.split("").map(c => c + c).join(""); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgbToHex(r) { return "#" + r.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join(""); }
function mix(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(A.map((v, i) => v + (B[i] - v) * t)); }
const tint = (c, t) => mix(c, "#ffffff", t), shade = (c, t) => mix(c, "#000000", t);
const lum = h => { if (!/^#[0-9a-f]{3,6}$/i.test(String(h))) return null; const [r, g, b] = hexToRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
/* tripla [top, faccia sinistra, faccia destra] di un solido di colore c */
const solid = (c, light) => light ? [tint(c, 0.72), tint(c, 0.55), tint(c, 0.38)] : [tint(c, 0.32), c, shade(c, 0.12)];

const TC = Object.assign({ accent: "#2D7DF6", deep: "#0E2A4F", ink: "#1F2328", muted: "#5F6B76", surface: "#EEF2F7", bg: "#FFFFFF", ok: "#1DA75A", warn: "#F2950A", bad: "#D9452B", accent2: null }, (CFG.theme && CFG.theme.colors) || {});
const DARK = (CFG.theme && CFG.theme.mode) === "dark";
TC.accent2 = TC.accent2 || mix(TC.accent, TC.deep, 0.45);
const c = {
  accent: TC.accent, accent2: TC.accent2, deep: TC.deep, ok: TC.ok, warn: TC.warn, bad: TC.bad,
  ink: DARK ? "#F2F5F8" : TC.ink, muted: DARK ? mix("#FFFFFF", TC.deep, 0.35) : TC.muted,
  surface: TC.surface, bg: DARK ? mix(TC.deep, "#000000", 0.55) : TC.bg,
  paper: DARK ? mix(TC.surface, "#FFFFFF", 0.22) : "#FFFFFF",
  label: DARK ? "#FFFFFF" : TC.deep, onLabel: DARK ? TC.deep : "#FFFFFF",
  glass: mix(TC.accent, "#FFFFFF", 0.62), glassDark: mix(TC.accent, TC.deep, 0.55),
  asphalt: DARK ? "#1E2226" : "#34393F", asphaltSide: DARK ? "#2A2F34" : "#4A5056",
  grass: mix(TC.ok, "#7BC47F", 0.5), leaf: mix(TC.ok, "#2F8F4E", 0.35), wood: "#B07A4F", gold: "#F4B740", skin: ["#F2D7C5", "#E1B597", "#C68E6A", "#8A5A3E"],
  hair: ["#2B2B2B", "#5A3A22", "#8C5A2B", "#1E1E1E", "#B88A4A"],
};
const W0 = c.paper;
const pal = {
  paper: [W0, mix(W0, c.surface, DARK ? 0.35 : 0.9), mix(c.surface, c.muted, DARK ? 0.05 : 0.18)],
  grey: [mix(c.surface, c.muted, 0.12), mix(c.surface, c.muted, 0.25), mix(c.surface, c.muted, 0.38)],
  soft: solid(c.accent, true), strong: solid(c.accent), alt: solid(c.accent2), altSoft: solid(c.accent2, true),
  deep: [tint(c.deep, 0.25), c.deep, shade(c.deep, 0.25)],
  ok: solid(c.ok, true), okS: solid(c.ok), warn: solid(c.warn, true), warnS: solid(c.warn), bad: solid(c.bad, true), badS: solid(c.bad),
  dark: [mix(c.asphalt, "#ffffff", 0.18), c.asphalt, shade(c.asphalt, 0.2)],
  wood: solid(c.wood), gold: solid(c.gold), grass: solid(c.grass, true), leaf: solid(c.leaf),
};
pal.white = pal.paper;
const palOf = v => Array.isArray(v) ? v : typeof v === "string" ? (pal[v] || solid(v)) : pal.paper;
const colOf = v => typeof v === "string" && c[v] ? c[v] : v;

/* ---------- SVG ---------- */
function el(tag, a, parent) { const e = document.createElementNS(NS, tag); if (a) for (const k in a) if (a[k] != null) e.setAttribute(k, a[k]); if (parent) parent.appendChild(e); return e; }
const grp = (p, cls) => el("g", cls ? { class: cls } : null, p);
const pts = arr => arr.map(q => P(q[0], q[1], q[2] || 0).map(r1).join(",")).join(" ");
function txt(p, x, y, s, a) { const t = el("text", Object.assign({ x: r1(x), y: r1(y) }, a || {}), p); t.textContent = s; return t; }
let seed = 7;
const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;

const svg = el("svg", { class: "u-iso", xmlns: NS, role: "img", "aria-label": CFG.alt || "", preserveAspectRatio: "xMidYMid meet" });
const defs = el("defs", null, svg);
const floor = grp(svg, "l-floor"), world = grp(svg, "l-world"), sky = grp(svg, "l-sky");

/* ---------- primitive ---------- */
function box(p, x, y, z, w, d, h, pl, cls) {
  pl = palOf(pl); const g = grp(p, cls);
  el("polygon", { points: pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]]), fill: pl[1] }, g);
  el("polygon", { points: pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]]), fill: pl[2] }, g);
  el("polygon", { points: pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]), fill: pl[0] }, g);
  return g;
}
const poly = (p, corners, a) => el("polygon", Object.assign({ points: pts(corners) }, a || {}), p);
function line3(p, list, a) { return el("polyline", Object.assign({ points: pts(list), fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, a || {}), p); }
/* cilindro verticale */
function cyl(p, x, y, z, r, h, pl, cls) {
  pl = palOf(pl); const g = grp(p, cls), [a, b] = P(x, y, z), rx = r * C * SQ2, ry = r * S * SQ2;
  el("path", { d: `M${r1(a - rx)} ${r1(b - h)} V${r1(b)} A${r1(rx)} ${r1(ry)} 0 0 0 ${r1(a)} ${r1(b + ry)} V${r1(b + ry - h)} Z`, fill: pl[1] }, g);
  el("path", { d: `M${r1(a)} ${r1(b + ry - h)} V${r1(b + ry)} A${r1(rx)} ${r1(ry)} 0 0 0 ${r1(a + rx)} ${r1(b)} V${r1(b - h)} Z`, fill: pl[2] }, g);
  el("ellipse", { cx: r1(a), cy: r1(b - h), rx: r1(rx), ry: r1(ry), fill: pl[0] }, g);
  return g;
}
/* disco su un piano: "xy" pavimento, "xz" parete sinistra (y costante), "yz" parete destra (x costante) */
function disc(p, plane, x, y, z, r, a) {
  const q = [];
  for (let i = 0; i < 20; i++) {
    const t = i / 20 * Math.PI * 2, u = Math.cos(t) * r, v = Math.sin(t) * r;
    q.push(plane === "xy" ? [x + u, y + v, z] : plane === "xz" ? [x + u, y, z + v] : [x, y + u, z + v]);
  }
  return poly(p, q, a);
}
function shadow(p, x, y, rx = 10, z = 0) { const [a, b] = P(x, y, z); return el("ellipse", { cx: r1(a), cy: r1(b), rx, ry: rx / 2, fill: DARK ? "rgba(0,0,0,.28)" : "rgba(14,42,79,.12)" }, p); }
/* testo su un piano: "top" (pavimento/tetto), "left" (parete con y costante), "right" (parete con x costante) */
function isoText(p, s, x, y, z, plane, a) {
  const [tx, ty] = P(x, y, z);
  const m = plane === "top" ? `matrix(${C},${S},${-C},${S},${r1(tx)},${r1(ty)})` : plane === "right" ? `matrix(${C},${-S},0,1,${r1(tx)},${r1(ty)})` : `matrix(${C},${S},0,1,${r1(tx)},${r1(ty)})`;
  const t = el("text", Object.assign({ x: 0, y: 0, transform: m, "font-weight": 600 }, a || {}), p); t.textContent = s; return t;
}

/* ---------- icone (griglia 24, tratto) ---------- */
const ICON = {
  check: "M5 12.5l4.5 4.5L19 7.5", cross: "M6 6l12 12M18 6L6 18", plus: "M12 5v14M5 12h14", minus: "M5 12h14",
  warn: "M12 4l9 16H3zM12 10v4M12 17v.5", clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2",
  euro: "M17 6.5a7 7 0 1 0 0 11M5 10.5h9M5 13.5h9", phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
  mail: "M4 6h16v12H4zM4 7l8 6l8-6", chip: "M7 7h10v10H7zM10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3",
  leaf: "M5 19C5 10 11 5 20 4c0 9-5 15-14 15M5 19l7-7", heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  home: "M4 11l8-7l8 7M6 10v10h12V10", user: "M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c1-4 4-6 8-6s7 2 8 6",
  star: "M12 3l2.7 5.6l6.1.9l-4.4 4.3l1 6.1L12 17l-5.4 2.9l1-6.1L3.2 9.5l6.1-.9z", lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  bolt: "M13 3L5 13h6l-1 8l8-10h-6z", drop: "M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z",
  recycle: "M7 9l3-5h4l2 3M17 7l1 4l-4 1M18 13l2 4l-2 3h-4M10 20l-3 1l-1-4M6 17H4l-1-3l2-4M5 11l3-1l1 3",
  camera: "M4 8h4l2-3h4l2 3h4v11H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7", bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20h4",
  doc: "M7 3h7l4 4v14H7zM14 3v4h4M9.5 12h6M9.5 15.5h6", cart: "M3 4h3l2.5 11h10L21 7H7M10 19.5h.5M17 19.5h.5",
  pin: "M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11zM12 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4", search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L20 20",
  signal: "M5 19v-3M10 19v-7M15 19V8M20 19V4", truck: "M3 6h11v10H3zM14 10h4l3 3v3h-7M7 18.5h.5M17 18.5h.5",
  arrow: "M5 12h14M13 6l6 6l-6 6", up: "M12 19V5M6 11l6-6l6 6", down: "M12 5v14M6 13l6 6l6-6", eye: "M2 12s4-7 10-7s10 7 10 7s-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6",
  sun: "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5", wifi: "M3 9a13 13 0 0 1 18 0M6 12.5a8.5 8.5 0 0 1 12 0M9 16a4 4 0 0 1 6 0M12 19.5h.01",
  gear: "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1", flag: "M5 21V4M5 4h11l-2 4l2 4H5",
};
function icon(p, name, cx, cy, s, color, w) {
  const d = ICON[name] || ICON.check, k = s / 24;
  return el("path", { d, transform: `translate(${r1(cx - s / 2)},${r1(cy - s / 2)}) scale(${r1(k * 100) / 100})`, fill: "none", stroke: colOf(color) || c.ink, "stroke-width": r1((w || 2.2) / k * 10) / 10, "stroke-linecap": "round", "stroke-linejoin": "round" }, p);
}

/* ================= entità ================= */
const ENTS = [];
/* etichette più grandi quando la scena è disegnata piccola (telefono): restano ancorate al loro punto */
let LS = 1;
function labelScale() {
  const vb = (svg.getAttribute("viewBox") || "").split(" ").map(Number);
  if (vb.length !== 4 || !vb[2]) return;
  const r = svg.getBoundingClientRect(), s = Math.min(r.width / vb[2], r.height / vb[3]);
  const k = s > 0 ? Math.round(clamp(0.85 / s, 1, 2) * 100) / 100 : 1;
  if (k === LS) return;
  LS = k;
  sky.querySelectorAll(".u-ls").forEach(n => n.setAttribute("transform", k === 1 ? "" : `scale(${k})`));
}
let sortDirty = true;
function ent(x, y, z, draw, o = {}) {
  const layer = o.layer === "sky" ? sky : o.layer === "floor" ? floor : world;
  const g = grp(layer, o.cls);
  const inner = grp(layer === sky ? grp(g, "u-ls") : g);
  if (layer === sky && LS !== 1) inner.parentNode.setAttribute("transform", `scale(${LS})`);
  const e = {
    g, inner, x, y, z: z || 0, bias: o.bias || 0, layer, hidden: false,
    at(nx, ny, nz) { this.x = nx; this.y = ny; if (nz != null) this.z = nz; this._place(); return this; },
    move(dx, dy, dz) { return this.at(this.x + dx, this.y + dy, this.z + (dz || 0)); },
    _place() { const [a, b] = P(this.x, this.y, this.z); g.setAttribute("transform", `translate(${r1(a)},${r1(b)})`); if (layer === world) sortDirty = true; },
    show(v = true) { this.hidden = !v; g.style.display = v ? "" : "none"; return this; },
    hide() { return this.show(false); },
    fade(v) { g.style.opacity = r1(clamp(v) * 100) / 100; return this; },
    dim(v = true) { g.style.opacity = v ? 0.32 : 1; return this; },
    glow(v = true, col) { g.style.filter = v ? `drop-shadow(0 0 6px ${colOf(col) || c.accent})` : ""; return this; },
    tilt(deg, ox = 0, oy = 0) { inner.setAttribute("transform", deg ? `rotate(${r1(deg)},${ox},${oy})` : ""); return this; },
    scale(k, ox = 0, oy = 0) { inner.setAttribute("transform", k === 1 ? "" : `translate(${ox},${oy}) scale(${r1(k * 100) / 100}) translate(${-ox},${-oy})`); return this; },
    lift(h) { inner.setAttribute("transform", h ? `translate(0,${r1(-h)})` : ""); return this; },
    drawFn: draw,
    redraw() { inner.textContent = ""; if (this.drawFn) this.drawFn.call(this, inner, this); return this; },
    remove() { g.remove(); const i = ENTS.indexOf(this); if (i >= 0) ENTS.splice(i, 1); },
  };
  ENTS.push(e);
  if (draw) draw.call(e, inner, e);
  e._place();
  return e;
}
function sortWorld() {
  if (!sortDirty) return;
  sortDirty = false;
  const list = ENTS.filter(e => e.layer === world);
  list.sort((a, b) => (a.x + a.y + a.z * 0.01 + a.bias) - (b.x + b.y + b.z * 0.01 + b.bias));
  for (const e of list) world.appendChild(e.g);
}

/* ---------- persone ---------- */
let personN = 0;
function drawPerson(g, o) {
  const i = o.look != null ? o.look : personN++;
  const skin = o.skin || c.skin[i % c.skin.length], hairC = o.hairColor || c.hair[(i * 3 + 1) % c.hair.length];
  const shirt = colOf(o.shirt) || [c.accent, c.accent2, c.deep, c.ok, c.warn][i % 5];
  const pants = colOf(o.pants) || (DARK ? "#3B4248" : "#2A3036");
  const sc = o.scale || 1;
  const root = grp(g); if (sc !== 1) root.setAttribute("transform", `scale(${sc})`);
  shadow(root, 0, 0, 9);
  const seated = o.pose === "sit";
  const legs = grp(root, o.still || seated ? null : "u-bob");
  const outer = grp(root, o.still ? null : "u-bob"); outer.style.animationDelay = legs.style.animationDelay = (-rnd() * 3).toFixed(2) + "s";
  const body = grp(outer); if (seated) body.setAttribute("transform", "translate(0,8)");
  const leg = (cls, x0) => { const l = grp(legs, cls); el("path", { d: seated ? `M${x0} -11 L${x0 + 2} -9 L${x0 + 2} 0` : `M${x0} -19 L${x0} 0`, stroke: pants, "stroke-width": 4.6, "stroke-linecap": "round", "stroke-linejoin": "round", fill: "none" }, l); el("path", { d: seated ? `M${x0 + 1} 0 h3.5` : `M${x0 - 1} 0 h3.5`, stroke: shade(pants, 0.3), "stroke-width": 3, "stroke-linecap": "round" }, l); return l; };
  leg("lg lg1", -3); leg("lg lg2", 3);
  const coat = o.role === "doctor" || o.role === "nurse" || o.coat;
  el("rect", { x: -7.5, y: -39, width: 15, height: 22, rx: 6.5, fill: coat ? "#FFFFFF" : shirt, stroke: coat ? mix(c.surface, c.muted, 0.3) : null, "stroke-width": coat ? 0.8 : null }, body);
  if (coat) el("rect", { x: -2.5, y: -38, width: 5, height: 12, rx: 2, fill: shirt }, body);
  if (o.vest || o.role === "operator") { el("path", { d: "M-7 -30 h14 M-7 -25 h14", stroke: "#F4E04D", "stroke-width": 1.8 }, body); }
  const armC = coat ? "#FFFFFF" : shirt;
  const arm = d => el("path", { d, stroke: armC, "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round", fill: "none" }, body);
  const hand = grp(body);
  const pose = o.pose || "stand";
  if (pose === "laptop") {
    arm("M5 -33 L12 -25 M-5 -33 L3 -24");
    el("polygon", { points: "1,-24 17,-30 23,-27 7,-21", fill: c.ink }, hand);
    el("polygon", { points: "7,-21 23,-27 22,-41 6,-35", fill: "#3A3F44" }, hand);
    el("polygon", { points: "8,-23 21,-28 20.5,-39 7.5,-34", fill: tint(c.accent, 0.25), class: "u-blink" }, hand);
  } else if (pose === "point") {
    arm("M-6 -34 Q-11 -27 -9 -20 M6 -34 L15 -44");
  } else if (pose === "wave") {
    arm("M-6 -34 Q-11 -27 -9 -20"); const w = grp(body, "u-wave"); el("path", { d: "M6 -34 L12 -44 L14 -52", stroke: armC, "stroke-width": 4, "stroke-linecap": "round", fill: "none" }, w);
  } else if (pose === "clipboard") {
    arm("M-6 -34 Q-11 -27 -9 -20 M6 -34 L11 -27");
    el("rect", { x: 8, y: -36, width: 9, height: 12, rx: 1.5, fill: "#fff", stroke: pal.grey[2] }, hand);
    el("path", { d: "M10 -31 h5 M10 -28 h4", stroke: c.accent, "stroke-width": 1.2 }, hand);
  } else if (pose === "phone") {
    arm("M-6 -34 Q-11 -27 -9 -20 M6 -34 Q12 -36 9 -46");
    el("rect", { x: 6, y: -54, width: 7, height: 11, rx: 1.6, fill: c.ink }, hand);
    el("rect", { x: 7, y: -52.5, width: 5, height: 7.5, rx: 0.8, fill: tint(c.accent, 0.3), class: "u-blink" }, hand);
  } else if (pose === "carry") {
    arm("M-6 -34 L-2 -26 M6 -34 L9 -26");
  } else if (pose === "sit") {
    arm("M-6 -34 Q-10 -28 -6 -24 M6 -34 Q10 -28 6 -24");
  } else {
    arm("M-6 -34 Q-11 -27 -9 -20 M6 -34 Q11 -27 9 -20");
  }
  el("circle", { cx: 0, cy: -46, r: 6.4, fill: skin }, body);
  const hat = o.hat || (o.role === "operator" ? "helmet" : o.role === "nurse" ? "nurse" : null);
  const hair = o.hair || ["short", "long", "short", "bun", "short"][i % 5];
  if (hair === "long" && hat !== "helmet") el("path", { d: "M-6.8 -46 a6.8 6.8 0 0 1 13.6 0 v7 q-2 1.5 -3 0 v-6 q-3.5 -2.6 -7.6 -1 v7 q-1.5 1.5 -3 0z", fill: hairC }, body);
  else if (hair !== "none") el("path", { d: "M-6.6 -46 a6.6 6.6 0 0 1 13.2 0 q-2.5 -2.6 -6.2 -1.6 q-4 1 -7 1.6z", fill: hairC }, body);
  if (hair === "bun" && !hat) el("circle", { cx: 0, cy: -54, r: 3.2, fill: hairC }, body);
  if (hat === "helmet") { el("path", { d: "M-7.4 -46 a7.4 7.4 0 0 1 14.8 0 h1.6 v1.6 h-18 v-1.6z", fill: colOf(o.hatColor) || "#F4C542" }, body); }
  else if (hat === "cap") { el("path", { d: "M-6.6 -47 a6.6 6.6 0 0 1 13.2 0 h4 v1.6 h-17.2z", fill: colOf(o.hatColor) || c.deep }, body); }
  else if (hat === "nurse") { el("rect", { x: -5, y: -55, width: 10, height: 4.4, rx: 1, fill: "#fff", stroke: pal.grey[2], "stroke-width": 0.6 }, body); el("path", { d: "M0 -54.2 v2.8 M-1.4 -52.8 h2.8", stroke: c.bad, "stroke-width": 1 }, body); }
  if (o.role === "doctor") el("path", { d: "M-3 -38 q3 8 6 0 M3 -38 v6", stroke: c.muted, "stroke-width": 0.9, fill: "none" }, body);
  return { body, hand };
}
function person(x, y, o = {}) {
  const e = ent(x, y, o.z || 0, function (g) { this.parts = drawPerson(g, o); }, { bias: o.bias });
  e.walking = false;
  e.walk = function (v = true) { this.walking = v; this.g.classList.toggle("walking", !!v); return this; };
  e.face = function (dir) { this.inner.setAttribute("transform", dir < 0 ? "scale(-1,1)" : ""); return this; };
  e.carry = function (draw) { const h = this.parts.hand; h.textContent = ""; if (draw) { const k = grp(h); k.setAttribute("transform", "translate(0,-28)"); draw(k); } return this; };
  if (o.pose === "carry" && o.item !== false) e.carry(k => box(k, -7, -7, 0, 14, 14, 11, o.item || pal.wood));
  return e;
}
function robot(x, y, o = {}) {
  return ent(x, y, o.z || 0, g => {
    shadow(g, 0, 0, 11);
    const body = grp(g, o.still ? null : "u-hover"); body.style.animationDelay = (-rnd() * 4).toFixed(2) + "s";
    const acc = colOf(o.color) || c.accent, side = mix("#FFFFFF", c.surface, 0.7);
    el("rect", { x: -16, y: -30, width: 5.5, height: 13, rx: 2.75, fill: acc }, body);
    el("rect", { x: 10.5, y: -30, width: 5.5, height: 13, rx: 2.75, fill: acc }, body);
    el("path", { d: "M-11 -31 h22 v12 a11 9 0 0 1 -22 0z", fill: "#FFFFFF" }, body);
    el("path", { d: "M1 -31 h10 v12 a11 9 0 0 1 -10 8.9z", fill: side }, body);
    el("line", { x1: 4, y1: -48, x2: 9, y2: -56, stroke: c.muted, "stroke-width": 1.5 }, body);
    el("circle", { cx: 9, cy: -57, r: 2.4, fill: acc }, body);
    el("rect", { x: -12.5, y: -50, width: 25, height: 19, rx: 9.5, fill: "#FFFFFF" }, body);
    el("path", { d: "M2 -50 h1 a9.5 9.5 0 0 1 9.5 9.5 a9.5 9.5 0 0 1 -9.5 9.5 h-1z", fill: side }, body);
    el("rect", { x: -10, y: -45, width: 20, height: 7, rx: 3.5, fill: c.ink }, body);
    el("circle", { cx: 4, cy: -41.5, r: 1.8, fill: acc, class: "u-blink" }, body);
  }, { bias: o.bias });
}

/* ---------- veicoli ---------- */
const VEH = {
  truck: { L: 66, W: 26 }, garbage: { L: 70, W: 28 }, van: { L: 50, W: 24 }, car: { L: 38, W: 20 }, bus: { L: 86, W: 26 },
  tanker: { L: 70, W: 26 }, ambulance: { L: 54, W: 25 }, bike: { L: 22, W: 6 }, forklift: { L: 30, W: 18 }, tractor: { L: 40, W: 24 },
};
function drawVehicle(g, o) {
  const kind = VEH[o.kind] ? o.kind : "truck", dim = VEH[kind];
  const dir = o.dir || "x", s = dir[0] === "-" ? -1 : 1, ax = dir.slice(-1);
  const L = dim.L * (o.length || 1), Wd = dim.W, col = colOf(o.color) || (kind === "ambulance" ? "#FFFFFF" : c.accent);
  const body = solid(col), light = solid(col, true), white = pal.paper, dark = pal.dark, glass = [c.glass, c.glassDark, mix(c.glassDark, c.deep, 0.3)];
  const parts = [];
  // u: lungo la marcia (avanti = +), v: di lato (lato visibile = +)
  const B = (u0, ul, v0, vl, z, h, pl, extra) => parts.push({ u: u0 + ul / 2, draw: k => {
    const a = s > 0 ? u0 : -(u0 + ul);
    if (ax === "x") box(k, a, v0, z, ul, vl, h, pl); else box(k, v0, a, z, vl, ul, h, pl);
    if (extra) extra(k);
  } });
  const sideFace = (u0, u1, z0, z1, a) => { // rettangolo sul fianco visibile (v = +Wd/2)
    const A = s > 0 ? u0 : -u1, Bq = s > 0 ? u1 : -u0, v = Wd / 2 + 0.2;
    const q = ax === "x" ? [[A, v, z0], [Bq, v, z0], [Bq, v, z1], [A, v, z1]] : [[v, A, z0], [v, Bq, z0], [v, Bq, z1], [v, A, z1]];
    return k => poly(k, q, a);
  };
  const frontFace = (uF, v0, v1, z0, z1, a) => { // rettangolo sul muso (visibile solo andando in + )
    if (s < 0) return () => {};
    const q = ax === "x" ? [[uF + 0.2, v0, z0], [uF + 0.2, v1, z0], [uF + 0.2, v1, z1], [uF + 0.2, v0, z1]] : [[v0, uF + 0.2, z0], [v1, uF + 0.2, z0], [v1, uF + 0.2, z1], [v0, uF + 0.2, z1]];
    return k => poly(k, q, a);
  };
  const hw = Wd / 2;
  shadow(g, 0, 0, L * 0.55);
  if (kind === "bike") {
    const k = grp(g), wheel = (u) => { const a = s * u; if (ax === "x") disc(k, "xz", a, 0, 5, 5, { fill: "none", stroke: c.ink, "stroke-width": 1.6 }); else disc(k, "yz", 0, a, 5, 5, { fill: "none", stroke: c.ink, "stroke-width": 1.6 }); };
    wheel(-8); wheel(8);
    const q = (u, z) => ax === "x" ? [s * u, 0, z] : [0, s * u, z];
    line3(k, [q(-8, 5), q(0, 12), q(8, 5), q(4, 16), q(-1, 16)], { stroke: col, "stroke-width": 2.2 });
    const rider = grp(g); rider.setAttribute("transform", "translate(0,-8)"); drawPerson(rider, Object.assign({ pose: "sit" }, o.rider || {}));
    return;
  }
  const cabFront = L / 2;
  if (kind === "car") {
    B(-L / 2, L, -hw, Wd, 4, 9, body);
    B(-L / 2 + 8, L - 18, -hw + 2, Wd - 4, 13, 9, light, k => { sideFace(-L / 2 + 10, L / 2 - 12, 14, 21, { fill: glass[1] })(k); frontFace(L / 2 - 10, -hw + 3, hw - 3, 14, 21, { fill: glass[2] })(k); });
  } else if (kind === "van" || kind === "ambulance") {
    B(-L / 2, L - 12, -hw, Wd, 4, 27, kind === "ambulance" ? white : body, k => {
      sideFace(L / 2 - 22, L / 2 - 13, 17, 27, { fill: glass[1] })(k);
      if (kind === "ambulance") { sideFace(-L / 2 + 4, L / 2 - 26, 12, 15, { fill: c.bad })(k); }
      if (o.label) { const mid = (-L / 2 + L / 2 - 26) / 2, v = hw + 0.3, A = ax === "x" ? [s > 0 ? mid - 12 : -mid - 12, v, 18] : [v, s > 0 ? mid + 12 : -mid + 12, 18]; isoText(k, o.label, A[0], A[1], A[2], ax === "x" ? "left" : "right", { "font-size": 6.5, fill: kind === "ambulance" ? c.bad : "#fff", "letter-spacing": ".5" }); }
    });
    B(L / 2 - 12, 12, -hw, Wd, 4, 15, kind === "ambulance" ? white : body, k => frontFace(L / 2, -hw + 2, hw - 2, 12, 18, { fill: glass[2] })(k));
    if (kind === "ambulance") parts.push({ u: 99, draw: k => { const q = ax === "x" ? [s * (L / 2 - 14), 0, 31] : [0, s * (L / 2 - 14), 31]; const [a, b] = P(...q); el("rect", { x: a - 4, y: b - 3, width: 8, height: 4, rx: 1.5, fill: c.bad, class: "u-blink" }, k); } });
  } else if (kind === "bus") {
    B(-L / 2, L, -hw, Wd, 4, 32, body, k => {
      for (let u = -L / 2 + 6; u < L / 2 - 10; u += 12) sideFace(u, u + 9, 18, 29, { fill: glass[1] })(k);
      frontFace(L / 2, -hw + 2, hw - 2, 16, 30, { fill: glass[2] })(k);
      sideFace(-L / 2, L / 2, 8, 10, { fill: "#FFFFFF", opacity: 0.6 })(k);
    });
  } else if (kind === "forklift") {
    B(-L / 2, L * 0.6, -hw, Wd, 4, 12, solid(colOf(o.color) || c.warn));
    B(-L / 2 + 4, L * 0.4, -hw + 3, Wd - 6, 16, 14, pal.dark, k => sideFace(-L / 2 + 6, -L / 2 + 4 + L * 0.4 - 2, 18, 28, { fill: glass[1] })(k));
    B(L * 0.1, 3, -hw + 2, Wd - 4, 2, 34, pal.dark);
    B(L * 0.1 + 3, 14, -hw + 4, Wd - 8, 3 + (o.forks || 0), 2, pal.grey);
  } else if (kind === "tractor") {
    B(-L / 2, L * 0.55, -hw, Wd, 8, 14, body);
    B(-L / 2 + 2, L * 0.38, -hw + 2, Wd - 4, 22, 16, pal.paper, k => sideFace(-L / 2 + 4, -L / 2 + L * 0.38, 24, 36, { fill: glass[1] })(k));
    B(-L / 2 + L * 0.55, L * 0.45, -hw + 4, Wd - 8, 8, 10, body);
  } else {
    // truck, garbage, tanker: telaio + cassone + cabina
    { const k = grp(g); if (ax === "x") box(k, -L / 2, -hw + 2, 5, L, Wd - 4, 5, pal.dark); else box(k, -hw + 2, -L / 2, 5, Wd - 4, L, 5, pal.dark); }
    const cabL = 18, cargoL = L - cabL - 3;
    if (kind === "tanker") {
      parts.push({ u: -L / 2 + cargoL / 2, draw: k => {
        const n = 6, u0 = -L / 2 + 2, u1 = -L / 2 + cargoL;
        for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * (s > 0 ? i / n : 1 - i / n), q = ax === "x" ? [s * u, 0, 10] : [0, s * u, 10]; disc(k, ax === "x" ? "yz" : "xz", q[0], q[1], q[2] + 11, 11.5, { fill: i === (s > 0 ? n : 0) ? body[0] : body[1] }); }
        sideFace(u0, u1, 20, 22, { fill: "#FFFFFF", opacity: 0.5 })(k);
      } });
    } else {
      B(-L / 2, cargoL, -hw, Wd, 10, kind === "garbage" ? 30 : 28, kind === "garbage" ? body : white, k => {
        if (kind === "garbage") { sideFace(-L / 2 + 3, -L / 2 + cargoL - 3, 15, 18, { fill: "#FFFFFF", opacity: 0.85 })(k); sideFace(-L / 2 + 3, -L / 2 + cargoL - 3, 21, 23, { fill: shade(col, 0.2) })(k); }
        else { sideFace(-L / 2 + 2, -L / 2 + cargoL - 2, 13, 36, { fill: body[1], opacity: 0.9 })(k); }
        if (o.label) { const lab = String(o.label).slice(0, 14), fs = Math.min(7.5, (cargoL - 8) / lab.length * 1.55), mid = -L / 2 + cargoL / 2, v = hw + 0.3, A = ax === "x" ? [s > 0 ? mid - cargoL / 2 + 4 : -mid - cargoL / 2 + 4, v, kind === "garbage" ? 28 : 26] : [v, s > 0 ? mid + cargoL / 2 - 4 : -mid + cargoL / 2 - 4, kind === "garbage" ? 28 : 26]; isoText(k, lab, A[0], A[1], A[2], ax === "x" ? "left" : "right", { "font-size": r1(fs), fill: "#FFFFFF", "letter-spacing": ".3" }); }
      });
      if (kind === "garbage") B(-L / 2 - 5, 6, -hw + 2, Wd - 4, 8, 22, pal.dark);
    }
    B(L / 2 - cabL, cabL, -hw, Wd, 10, 22, kind === "garbage" ? pal.paper : body, k => {
      frontFace(L / 2, -hw + 2, hw - 2, 20, 29, { fill: glass[2] })(k);
      sideFace(L / 2 - cabL + 3, L / 2 - 3, 21, 29, { fill: glass[1] })(k);
    });
  }
  parts.sort((a, b) => s * (a.u - b.u));
  parts.forEach(p => p.draw(grp(g)));
  // ruote sul fianco visibile
  const wheels = kind === "car" ? [-L / 2 + 8, L / 2 - 8] : kind === "bus" ? [-L / 2 + 14, L / 2 - 14] : kind === "forklift" ? [-L / 2 + 6, L * 0.05] : kind === "tractor" ? [-L / 2 + 10, L / 2 - 8] : [-L / 2 + 10, -L / 2 + 22, L / 2 - 9];
  const wr = kind === "tractor" ? 9 : kind === "car" ? 4.6 : 5.6;
  wheels.forEach((u, i) => {
    const a = s * u, r = kind === "tractor" && i === 0 ? 11 : wr;
    if (ax === "x") { disc(g, "xz", a, hw + 0.4, r, r, { fill: "#1F2327" }); disc(g, "xz", a, hw + 0.6, r, r * 0.45, { fill: "#9AA3AB" }); }
    else { disc(g, "yz", hw + 0.4, a, r, r, { fill: "#1F2327" }); disc(g, "yz", hw + 0.6, a, r, r * 0.45, { fill: "#9AA3AB" }); }
  });
}
function vehicle(x, y, o = {}) {
  const opt = Object.assign({ dir: "x" }, o);
  const e = ent(x, y, o.z || 0, function (g) { drawVehicle(g, this.opt || opt); }, { bias: o.bias });
  e.opt = opt;
  e.face = function (dir) { if (dir && dir !== this.opt.dir) { this.opt.dir = dir; this.redraw(); } return this; };
  return e;
}

/* ---------- edifici ---------- */
function windowsLeft(g, x0, x1, y, z0, z1, n, rows, col) { // finestre sulla parete y costante
  const w = (x1 - x0) / n, h = (z1 - z0) / rows;
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) poly(g, [[x0 + i * w + w * 0.22, y + 0.2, z0 + r * h + h * 0.28], [x0 + i * w + w * 0.78, y + 0.2, z0 + r * h + h * 0.28], [x0 + i * w + w * 0.78, y + 0.2, z0 + r * h + h * 0.8], [x0 + i * w + w * 0.22, y + 0.2, z0 + r * h + h * 0.8]], { fill: col });
}
function windowsRight(g, x, y0, y1, z0, z1, n, rows, col) { // finestre sulla parete x costante
  const w = (y1 - y0) / n, h = (z1 - z0) / rows;
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) poly(g, [[x + 0.2, y0 + i * w + w * 0.22, z0 + r * h + h * 0.28], [x + 0.2, y0 + i * w + w * 0.78, z0 + r * h + h * 0.28], [x + 0.2, y0 + i * w + w * 0.78, z0 + r * h + h * 0.8], [x + 0.2, y0 + i * w + w * 0.22, z0 + r * h + h * 0.8]], { fill: col });
}
function drawBuilding(g, o) {
  const kind = o.kind || "office";
  const def = { house: [56, 48, 30], office: [80, 64, 0], hospital: [96, 70, 0], school: [110, 64, 0], factory: [120, 80, 46], warehouse: [120, 80, 40], shop: [64, 50, 30], townhall: [100, 70, 0], tower: [56, 56, 0], barn: [70, 56, 34] }[kind] || [80, 64, 0];
  const w = o.w || def[0], d = o.d || def[1], floors = o.floors || ({ office: 3, hospital: 3, school: 2, townhall: 2, tower: 6 }[kind] || 1);
  const h = o.h || def[2] || floors * 24;
  const x0 = -w / 2, y0 = -d / 2, x1 = w / 2, y1 = d / 2;
  const trim = colOf(o.color) || (kind === "hospital" ? c.bad : kind === "house" ? c.accent : kind === "barn" ? c.bad : c.accent);
  const wall = o.pal ? palOf(o.pal) : kind === "barn" ? solid(c.bad) : pal.paper;
  const win = o.lit ? tint(c.warn, 0.45) : (kind === "office" || kind === "tower" ? c.glass : mix(c.glass, c.surface, 0.3));
  const winR = o.lit ? tint(c.warn, 0.3) : (kind === "office" || kind === "tower" ? c.glassDark : mix(c.glassDark, c.surface, 0.35));
  shadow(g, 0, 0, Math.max(w, d) * 0.75);
  box(g, x0, y0, 0, w, d, h, wall);
  if (kind === "factory" || kind === "warehouse") {
    windowsLeft(g, x0 + 4, x1 - 4, y1, h * 0.45, h * 0.85, Math.round(w / 22), 1, win);
    windowsRight(g, x1, y0 + 4, y1 - 4, h * 0.45, h * 0.85, Math.round(d / 22), 1, winR);
    // portone
    poly(g, [[x0 + w * 0.12, y1 + 0.3, 0], [x0 + w * 0.36, y1 + 0.3, 0], [x0 + w * 0.36, y1 + 0.3, h * 0.42], [x0 + w * 0.12, y1 + 0.3, h * 0.42]], { fill: pal.grey[2] });
    for (let k = 1; k < 5; k++) line3(g, [[x0 + w * 0.12, y1 + 0.4, h * 0.42 * k / 5], [x0 + w * 0.36, y1 + 0.4, h * 0.42 * k / 5]], { stroke: pal.grey[0], "stroke-width": 1 });
  } else if (kind === "house" || kind === "barn" || kind === "shop") {
    windowsLeft(g, x0 + w * 0.45, x1 - 4, y1, h * 0.25, h * 0.85, kind === "shop" ? 1 : 2, 1, win);
    windowsRight(g, x1, y0 + 4, y1 - 4, h * 0.25, h * 0.85, 2, 1, winR);
    poly(g, [[x0 + w * 0.14, y1 + 0.3, 0], [x0 + w * 0.32, y1 + 0.3, 0], [x0 + w * 0.32, y1 + 0.3, h * 0.66], [x0 + w * 0.14, y1 + 0.3, h * 0.66]], { fill: kind === "barn" ? "#FFFFFF" : shade(trim, 0.15) });
    if (kind === "shop") {
      const aw = solid(trim);
      for (let i = 0; i < 6; i++) { const xa = x0 + i * w / 6, xb = xa + w / 6; poly(g, [[xa, y1, h * 0.86], [xb, y1, h * 0.86], [xb, y1 + 10, h * 0.62], [xa, y1 + 10, h * 0.62]], { fill: i % 2 ? "#FFFFFF" : aw[1] }); }
    }
  } else {
    const rows = floors, nl = Math.max(2, Math.round(w / 18)), nr = Math.max(2, Math.round(d / 18));
    windowsLeft(g, x0 + 3, x1 - 3, y1, 4, h - 4, nl, rows, win);
    windowsRight(g, x1, y0 + 3, y1 - 3, 4, h - 4, nr, rows, winR);
    // ingresso
    poly(g, [[x0 + w * 0.42, y1 + 0.4, 0], [x0 + w * 0.58, y1 + 0.4, 0], [x0 + w * 0.58, y1 + 0.4, 16], [x0 + w * 0.42, y1 + 0.4, 16]], { fill: shade(trim, 0.1) });
    if (kind === "townhall") for (let i = 0; i < 5; i++) box(g, x0 + w * (0.14 + i * 0.18), y1 + 2, 0, 4, 4, Math.min(h, 34), pal.paper);
  }
  // tetto
  const roof = o.roof || ({ house: "gable", barn: "gable", factory: "saw", shop: "flat" }[kind] || "flat");
  if (roof === "gable") {
    const rp = solid(o.roofColor ? colOf(o.roofColor) : trim), r = Math.min(d * 0.42, 26), ov = 3;
    poly(g, [[x0 - ov, y0 - ov, h], [x1 + ov, y0 - ov, h], [x1 + ov, 0, h + r], [x0 - ov, 0, h + r]], { fill: rp[2] });
    poly(g, [[x1, y0, h], [x1, y1, h], [x1, 0, h + r]], { fill: wall[2] });
    poly(g, [[x0 - ov, y1 + ov, h], [x1 + ov, y1 + ov, h], [x1 + ov, 0, h + r], [x0 - ov, 0, h + r]], { fill: rp[1] });
    line3(g, [[x0 - ov, 0, h + r], [x1 + ov, 0, h + r]], { stroke: rp[0], "stroke-width": 1.4 });
    if (o.chimney !== false && kind === "house") box(g, x0 + w * 0.2, -d * 0.18, h + r * 0.3, 7, 7, r * 0.9, pal.grey);
  } else if (roof === "saw") {
    const n = 4, sw = w / n, rp = solid(trim, true);
    for (let i = 0; i < n; i++) {
      const xa = x0 + i * sw;
      poly(g, [[xa, y0, h], [xa + sw, y0, h], [xa + sw, y1, h], [xa, y1, h]], { fill: wall[0] });
      poly(g, [[xa, y0, h], [xa, y1, h], [xa + sw * 0.75, y1, h + 16], [xa + sw * 0.75, y0, h + 16]], { fill: rp[0] });
      poly(g, [[xa + sw * 0.75, y0, h + 16], [xa + sw * 0.75, y1, h + 16], [xa + sw, y1, h], [xa + sw, y0, h]], { fill: c.glassDark });
      poly(g, [[xa, y1, h], [xa + sw * 0.75, y1, h + 16], [xa + sw, y1, h]], { fill: wall[1] });
    }
  } else {
    box(g, x0, y0, h, w, d, 3, palOf([mix(wall[0], c.surface, 0.5), wall[1], wall[2]]));
    if (kind === "office" || kind === "hospital" || kind === "tower") box(g, x0 + w * 0.15, y0 + d * 0.15, h + 3, w * 0.22, d * 0.25, 8, pal.grey);
  }
  if (kind === "factory" || o.chimney) {
    const cx = x0 + w * 0.8, cy = y0 + d * 0.2;
    cyl(g, cx, cy, 0, 6, h + 44, pal.grey);
    const sm = grp(g, "u-smoke"); const [a, b] = P(cx, cy, h + 50);
    [[0, 0, 7], [6, -9, 9], [14, -20, 11]].forEach(([dx, dy, r], i) => { const k = el("circle", { cx: r1(a + dx), cy: r1(b + dy), r, fill: mix(c.surface, "#FFFFFF", 0.5), opacity: 0.85 }, sm); k.style.animationDelay = (-i * 0.8) + "s"; });
  }
  if (kind === "hospital" || o.icon === "cross") {
    const [a, b] = P(x1 - 2, y1 - d * 0.35, h + 22);
    el("rect", { x: a - 11, y: b - 11, width: 22, height: 22, rx: 3, fill: "#FFFFFF", stroke: pal.grey[1] }, g);
    el("path", { d: `M${r1(a)} ${r1(b - 7)} v14 M${r1(a - 7)} ${r1(b)} h14`, stroke: c.bad, "stroke-width": 4.2 }, g);
  }
  if (kind === "school" || o.flag) {
    const fx = x0 + 8, fy = y1 - 8; line3(g, [[fx, fy, h], [fx, fy, h + 40]], { stroke: c.muted, "stroke-width": 1.6 });
    const [a, b] = P(fx, fy, h + 40); el("path", { d: `M${r1(a)} ${r1(b)} l16 3 l-16 7z`, fill: colOf(o.flagColor) || c.accent, class: "u-sway" }, g);
  }
  if (o.sign) {
    const s = String(o.sign).toUpperCase().slice(0, 22), fs = Math.min(13, (w - 10) / Math.max(4, s.length) * 1.45);
    if (roof === "flat") { isoText(g, s, x0 + 6, y1 - 6, h + 3.2, "top", { "font-size": fs, fill: DARK ? c.deep : mix(trim, c.deep, 0.35), "letter-spacing": "1" }); }
    else { isoText(g, s, x0 + w * 0.42, y1 + 0.6, Math.max(8, h * 0.72), "left", { "font-size": Math.min(fs, 8.5), fill: mix(trim, c.deep, 0.4), "letter-spacing": ".6" }); }
  }
}
function building(x, y, o = {}) { return ent(x, y, 0, g => drawBuilding(g, o), { bias: o.bias }); }
function house(x, y, o = {}) { return building(x, y, Object.assign({ kind: "house" }, o)); }

/* ---------- natura e oggetti ---------- */
function tree(x, y, o = {}) {
  return ent(x, y, 0, g => {
    const s = o.size || 1, kind = o.kind || "round", col = colOf(o.color) || c.leaf;
    shadow(g, 0, 0, 12 * s);
    el("rect", { x: -1.8 * s, y: -14 * s, width: 3.6 * s, height: 14 * s, rx: 1.5, fill: c.wood }, g);
    const crown = grp(g, o.still ? null : "u-sway");
    if (kind === "pine") { [[0, 14, 22], [1, 11, 32], [2, 8, 41]].forEach(([i, r, top]) => el("path", { d: `M${-r * s} ${-(top - 12) * s} L0 ${-(top + 4) * s} L${r * s} ${-(top - 12) * s}z`, fill: i % 2 ? col : tint(col, 0.15) }, crown)); }
    else { el("circle", { cx: 0, cy: -24 * s, r: 12 * s, fill: col }, crown); el("circle", { cx: 3.5 * s, cy: -27 * s, r: 7.5 * s, fill: tint(col, 0.2) }, crown); el("circle", { cx: -4 * s, cy: -20 * s, r: 5 * s, fill: shade(col, 0.08) }, crown); }
  }, { bias: o.bias });
}
function bush(x, y, o = {}) { return ent(x, y, 0, g => { const s = o.size || 1, col = colOf(o.color) || c.leaf; shadow(g, 0, 0, 9 * s); el("circle", { cx: -4 * s, cy: -5 * s, r: 6 * s, fill: col }, g); el("circle", { cx: 4 * s, cy: -6 * s, r: 7 * s, fill: tint(col, 0.15) }, g); }); }
function bin(x, y, o = {}) {
  const e = ent(x, y, o.z || 0, function (g) {
    const col = colOf(o.color) || c.accent, s = o.size || 1, w = 14 * s, h = 20 * s;
    shadow(g, 0, 0, 9 * s);
    box(g, -w / 2, -w / 2, 2 * s, w, w, h, solid(col));
    disc(g, "xz", -w / 2 + 3 * s, w / 2 + 0.3, 2.6 * s, 2.4 * s, { fill: "#1F2327" });
    const lid = grp(g); this.lid = lid;
    box(lid, -w / 2 - 1, -w / 2 - 1, 2 * s + h, w + 2, w + 2, 2.4 * s, solid(shade(col, 0.15)));
    if (o.chip) { const [a, b] = P(-w / 2 + w * 0.55, w / 2 + 0.3, h * 0.55); this.chipEl = el("rect", { x: a - 2.6, y: b - 2.6, width: 5.2, height: 5.2, rx: 1, fill: "#F4C542", stroke: shade("#F4C542", 0.35), "stroke-width": 0.6 }, g); }
    if (o.label) isoText(g, String(o.label).slice(0, 4), -w / 2 + 2, w / 2 + 0.4, h * 0.25, "left", { "font-size": 4.5 * s, fill: "#fff" });
  }, { bias: o.bias });
  e.open = function (v = true) { this.lid.setAttribute("transform", v ? "translate(0,-6) rotate(-28)" : ""); return this; };
  return e;
}
function crate(x, y, o = {}) { return ent(x, y, o.z || 0, g => { const s = o.size || 14; box(g, -s / 2, -s / 2, 0, s, s, s * (o.flat ? 0.4 : 0.78), palOf(o.pal || o.color || "soft")); if (o.tape) poly(g, [[-s / 2, -1, s * 0.78 + 0.2], [s / 2, -1, s * 0.78 + 0.2], [s / 2, 1, s * 0.78 + 0.2], [-s / 2, 1, s * 0.78 + 0.2]], { fill: shade(palOf(o.pal || "wood")[0], 0.2) }); }, { bias: o.bias }); }
function parcel(x, y, o = {}) { return crate(x, y, Object.assign({ pal: "wood", tape: true, size: 14 }, o)); }
function pallet(x, y, o = {}) {
  return ent(x, y, o.z || 0, g => {
    const n = o.n == null ? 4 : o.n, w = 34;
    shadow(g, 0, 0, 22);
    box(g, -w / 2, -w / 2, 0, w, w, 4, pal.wood);
    for (let i = 0; i < n; i++) { const ix = i % 2, iy = Math.floor(i / 2) % 2, iz = Math.floor(i / 4); box(g, -w / 2 + 2 + ix * 15.5, -w / 2 + 2 + iy * 15.5, 4 + iz * 12, 14, 14, 12, palOf(o.pal || "wood")); }
  }, { bias: o.bias });
}
function barrel(x, y, o = {}) { return ent(x, y, o.z || 0, g => { shadow(g, 0, 0, 9); cyl(g, 0, 0, 0, 7 * (o.size || 1), 18 * (o.size || 1), palOf(o.pal || o.color || "strong")); }, { bias: o.bias }); }
function tank(x, y, o = {}) {
  return ent(x, y, 0, g => {
    const r = o.r || 18, h = o.h || 46, pl = palOf(o.pal || o.color || "paper");
    shadow(g, 0, 0, r * 1.5);
    cyl(g, 0, 0, 0, r, h, pl);
    const [a, b] = P(0, 0, h); el("path", { d: `M${r1(a - r * C * SQ2)} ${r1(b)} A${r1(r * C * SQ2)} ${r1(r * 0.9)} 0 0 1 ${r1(a + r * C * SQ2)} ${r1(b)}`, fill: pl[0] }, g);
    if (o.fill != null) { const k = clamp(o.fill), [fa, fb] = P(0, 0, 4); el("rect", { x: fa + r * 0.9, y: fb - (h - 8) * k, width: 3, height: (h - 8) * k, fill: colOf(o.fillColor) || c.accent, rx: 1.5 }, g); }
    if (o.label) { const [la, lb] = P(0, r, h * 0.55); txt(g, la - 6, lb, o.label, { "font-size": 8, "font-weight": 700, fill: c.deep, "text-anchor": "middle" }); }
  }, { bias: o.bias });
}
function coins(x, y, o = {}) {
  return ent(x, y, o.z || 0, g => { const n = o.n || 4; shadow(g, 0, 0, 8); for (let i = 0; i < n; i++) cyl(g, 0, 0, i * 3, 6, 3, pal.gold); }, { bias: o.bias });
}
function desk(x, y, o = {}) {
  return ent(x, y, 0, g => {
    const w = o.w || 34, d = o.d || 18;
    shadow(g, 0, 0, w * 0.6);
    box(g, -w / 2, -d / 2, 0, 3, 3, 14, pal.grey); box(g, w / 2 - 3, d / 2 - 3, 0, 3, 3, 14, pal.grey); box(g, -w / 2, d / 2 - 3, 0, 3, 3, 14, pal.grey); box(g, w / 2 - 3, -d / 2, 0, 3, 3, 14, pal.grey);
    box(g, -w / 2, -d / 2, 14, w, d, 2.5, pal.paper);
    if (o.screen !== false) { box(g, -4, -d / 2 + 2, 16.5, 8, 3, 2, pal.dark); box(g, -10, -d / 2 + 2.5, 18.5, 20, 1.5, 13, pal.dark); poly(g, [[-9, -d / 2 + 4.1, 19.5], [9, -d / 2 + 4.1, 19.5], [9, -d / 2 + 4.1, 30.5], [-9, -d / 2 + 4.1, 30.5]], { fill: tint(c.accent, 0.3), class: "u-blink" }); }
  }, { bias: o.bias });
}
function screen(x, y, o = {}) { // schermo/totem in piedi, faccia sinistra
  const e = ent(x, y, 0, function (g) {
    const w = o.w || 26, h = o.h || 20, z = o.stand === false ? (o.z || 0) : 22;
    if (o.stand !== false) { shadow(g, 0, 0, 10); box(g, -2, -2, 0, 4, 4, z, pal.grey); }
    box(g, -w / 2, -2, z, w, 3, h, pal.dark);
    this.face = poly(g, [[-w / 2 + 1.5, 1.2, z + 1.5], [w / 2 - 1.5, 1.2, z + 1.5], [w / 2 - 1.5, 1.2, z + h - 1.5], [-w / 2 + 1.5, 1.2, z + h - 1.5]], { fill: colOf(o.color) || tint(c.accent, 0.35) });
    if (o.text) isoText(g, String(o.text).slice(0, 12), -w / 2 + 3, 1.4, z + h / 2 - 2, "left", { "font-size": Math.min(7, (w - 4) / String(o.text).length * 1.6), fill: c.deep });
  }, { bias: o.bias });
  e.color = function (col) { this.face.setAttribute("fill", colOf(col)); return this; };
  return e;
}
function server(x, y, o = {}) {
  return ent(x, y, 0, g => {
    const h = o.h || 50; shadow(g, 0, 0, 14);
    box(g, -10, -10, 0, 20, 20, h, pal.deep);
    for (let z = 8; z < h - 4; z += 9) { poly(g, [[-8, 10.2, z], [8, 10.2, z], [8, 10.2, z + 5], [-8, 10.2, z + 5]], { fill: shade(c.deep, 0.35) }); const [a, b] = P(6, 10.3, z + 2.5); el("circle", { cx: r1(a), cy: r1(b), r: 1.2, fill: c.ok, class: "u-blink", style: `animation-delay:${(-rnd() * 4).toFixed(2)}s` }, g); }
  }, { bias: o.bias });
}
function bed(x, y, o = {}) {
  return ent(x, y, 0, g => { shadow(g, 0, 0, 20); box(g, -20, -10, 0, 40, 20, 9, pal.grey); box(g, -19, -9, 9, 38, 18, 4, pal.paper); box(g, 10, -8, 13, 8, 16, 3, solid(c.surface)); box(g, -19, -10, 9, 22, 20, 3, palOf(o.color || "soft")); }, { bias: o.bias });
}
function sign(x, y, o = {}) { // cartello su due pali, testo sulla faccia sinistra
  return ent(x, y, 0, g => {
    const s = String(o.text || "").slice(0, 18), w = o.w || Math.max(30, s.length * 5.6 + 10), h = o.h || 15, z = o.z || 20;
    shadow(g, 0, 0, w * 0.4);
    box(g, -w / 2 + 3, -1, 0, 2, 2, z, pal.grey); box(g, w / 2 - 5, -1, 0, 2, 2, z, pal.grey);
    box(g, -w / 2, -2, z, w, 3, h, palOf(o.pal || o.color || "strong"));
    isoText(g, s, -w / 2 + 4, 1.2, z + h / 2 - 2.5, "left", { "font-size": 7.5, fill: "#FFFFFF", "letter-spacing": ".4" });
  }, { bias: o.bias });
}
function lamp(x, y, o = {}) { return ent(x, y, 0, g => { shadow(g, 0, 0, 5); cyl(g, 0, 0, 0, 1.4, 44, pal.grey); const [a, b] = P(0, 0, 44); el("path", { d: `M${a} ${b} q6 -4 12 0`, stroke: pal.grey[2], "stroke-width": 2.4, fill: "none" }, g); el("circle", { cx: a + 12, cy: b + 2, r: 2.6, fill: tint(c.warn, 0.4) }, g); }); }
function cone(x, y) { return ent(x, y, 0, g => { shadow(g, 0, 0, 5); el("path", { d: "M-5 0 L0 -14 L5 0z", fill: c.warn }, g); el("path", { d: "M-3.2 -5 h6.4", stroke: "#fff", "stroke-width": 2 }, g); }); }
function flag(x, y, o = {}) { return ent(x, y, 0, g => { shadow(g, 0, 0, 4); el("path", { d: "M0 0 V-40", stroke: c.muted, "stroke-width": 1.6 }, g); el("path", { d: "M0 -40 l18 4 l-18 8z", fill: colOf(o.color) || c.accent, class: "u-sway" }, g); }); }
function fence(list, o = {}) { // staccionata bassa sul pavimento
  const g = grp(floor); const h = o.h || 9;
  for (let i = 0; i < list.length - 1; i++) { const a = list[i], b = list[i + 1]; poly(g, [[a[0], a[1], h], [b[0], b[1], h], [b[0], b[1], h - 2.2], [a[0], a[1], h - 2.2]], { fill: pal.wood[0] }); }
  list.forEach(q => line3(g, [[q[0], q[1], 0], [q[0], q[1], h + 1]], { stroke: pal.wood[1], "stroke-width": 2 }));
  return g;
}

/* ---------- oggetti "in schermo" (icone leggibili ancorate al mondo) ---------- */
function doc(x, y, z, o = {}) {
  const e = ent(x, y, z || 0, function (g) {
    const s = o.size || 1, col = colOf(o.color) || c.accent;
    const k = grp(g); k.setAttribute("transform", `scale(${s})`);
    el("path", { d: "M-8 -22 h11 l5 5 v17 h-16z", fill: "#FFFFFF", stroke: pal.grey[2], "stroke-width": 0.8 }, k);
    el("path", { d: "M3 -22 v5 h5", fill: pal.grey[0], stroke: pal.grey[2], "stroke-width": 0.8 }, k);
    el("path", { d: "M-5 -14 h10 M-5 -10 h10 M-5 -6 h7", stroke: col, "stroke-width": 1.6, "stroke-linecap": "round" }, k);
    if (o.icon) { el("circle", { cx: 7, cy: -2, r: 5.5, fill: colOf(o.iconColor) || c.ok }, k); icon(k, o.icon, 7, -2, 7, "#fff", 2.8); }
  }, { bias: o.bias == null ? 0.5 : o.bias });
  return e;
}
function phone(x, y, z, o = {}) {
  const e = ent(x, y, z || 0, function (g) {
    const k = grp(g); k.setAttribute("transform", `scale(${o.size || 1})`);
    el("rect", { x: -8, y: -30, width: 16, height: 28, rx: 3.4, fill: c.ink }, k);
    this.scr = el("rect", { x: -6.5, y: -27, width: 13, height: 21, rx: 1.4, fill: colOf(o.color) || tint(c.accent, 0.25) }, k);
    if (o.icon) icon(k, o.icon, 0, -16.5, 9, "#fff", 2.6);
  }, { bias: o.bias == null ? 0.5 : o.bias });
  e.color = function (col) { this.scr.setAttribute("fill", colOf(col)); return this; };
  return e;
}

/* ---------- pavimento ---------- */
function zone(x, y, w, d, o = {}) {
  const g = grp(floor), style = o.style || "soft", col = colOf(o.color) || c.accent;
  const a = style === "dashed" ? { fill: "none", stroke: mix(col, c.surface, 0.35), "stroke-width": 2, "stroke-dasharray": "6 8" }
    : style === "solid" ? { fill: mix(col, c.bg, 0.86), stroke: col, "stroke-width": 2 }
    : style === "fill" ? { fill: mix(col, c.bg, 0.72) }
    : style === "ants" ? { fill: "none", stroke: col, "stroke-width": 3, class: "u-ants" }
    : { fill: mix(col, c.bg, 0.93), stroke: mix(col, c.bg, 0.6), "stroke-width": 2, "stroke-dasharray": "10 6" };
  const p = poly(g, [[x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0]], Object.assign({ "stroke-linejoin": "round" }, a));
  if (o.label) isoText(g, String(o.label).toUpperCase(), x + 10, y + d - 10, 0, "top", { "font-size": o.size || 13, fill: style === "dashed" ? c.muted : mix(col, c.deep, 0.3), "letter-spacing": "2" });
  return { g, poly: p, color(col2) { p.setAttribute("fill", mix(colOf(col2), c.bg, 0.86)); p.setAttribute("stroke", colOf(col2)); } };
}
function plate(x, y, w, d, o = {}) { const g = grp(floor); box(g, x, y, -(o.h || 10), w, d, o.h || 10, palOf(o.pal || (DARK ? "grey" : "paper"))); if (o.label) isoText(g, String(o.label).toUpperCase(), x + 10, y + d - 10, 0.3, "top", { "font-size": 12, fill: c.muted, "letter-spacing": "2" }); return g; }
function ground(x, y, w, d, o = {}) { return plate(x, y, w, d, Object.assign({ h: 12, pal: DARK ? "grey" : [mix(c.surface, "#FFFFFF", 0.55), mix(c.surface, c.muted, 0.12), mix(c.surface, c.muted, 0.22)] }, o)); }
function lawn(x, y, w, d) { const g = grp(floor); poly(g, [[x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0]], { fill: mix(c.grass, c.bg, 0.55) }); return g; }
function road(list, o = {}) {
  const g = grp(floor), w = o.w || 34, hw = w / 2, col = o.color || c.asphalt;
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i], b = list[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * hw, ny = dx / L * hw, ex = dx / L * hw, ey = dy / L * hw;
    poly(g, [[a[0] - ex + nx, a[1] - ey + ny, 0], [b[0] + ex + nx, b[1] + ey + ny, 0], [b[0] + ex - nx, b[1] + ey - ny, 0], [a[0] - ex - nx, a[1] - ey - ny, 0]], { fill: col });
  }
  if (o.lines !== false) line3(g, list.map(q => [q[0], q[1], 0.2]), { stroke: "#FFFFFF", "stroke-width": 1.6, "stroke-dasharray": "8 10", opacity: 0.75 });
  return g;
}
function path(list, o = {}) {
  const g = grp(o.layer === "sky" ? sky : floor), col = colOf(o.color) || c.accent;
  const l = line3(g, list.map(q => [q[0], q[1], q[2] || 0]), { stroke: col, "stroke-width": o.width || 2.5, "stroke-dasharray": o.dash || "8 7", class: o.still ? null : "u-ants", opacity: o.opacity == null ? 0.65 : o.opacity });
  if (o.arrow) { const a = list[list.length - 2], b = list[list.length - 1], [x1, y1] = P(a[0], a[1], a[2] || 0), [x2, y2] = P(b[0], b[1], b[2] || 0), an = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI; el("path", { d: "M-7 -5 L1 0 L-7 5", fill: "none", stroke: col, "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round", transform: `translate(${r1(x2)},${r1(y2)}) rotate(${r1(an)})`, opacity: 0.9 }, g); }
  return l;
}
function water(x, y, w, d) { const g = grp(floor); poly(g, [[x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0]], { fill: mix(c.accent, c.bg, 0.75) }); for (let i = 1; i < 4; i++) line3(g, [[x + w * 0.2, y + d * i / 4, 0], [x + w * 0.5, y + d * i / 4, 0]], { stroke: "#FFFFFF", "stroke-width": 1.4, opacity: 0.7, class: "u-flow" }); return g; }

/* nastro trasportatore (dal kit originale) */
function belt(a, b, o = {}) {
  const g = grp(o.layer === "world" ? world : floor), z = o.z || 0, d = o.d || 26, h = o.h || 16;
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  let nx = -uy, ny = ux; if (nx + ny < 0) { nx = -nx; ny = -ny; }
  const hw = d / 2, A = [a[0] - ux * 4, a[1] - uy * 4], Bq = [b[0] + ux * 4, b[1] + uy * 4];
  const q = (p, s, zz) => [p[0] + nx * hw * s, p[1] + ny * hw * s, zz];
  const frame = palOf(o.pal || "soft");
  poly(g, [q(A, 1, z), q(Bq, 1, z), q(Bq, 1, z + h), q(A, 1, z + h)], { fill: frame[1] });
  const endQ = (ux + uy) > 0 ? Bq : A;
  poly(g, [q(endQ, -1, z), q(endQ, 1, z), q(endQ, 1, z + h), q(endQ, -1, z + h)], { fill: frame[2] });
  poly(g, [q(A, -1, z + h), q(Bq, -1, z + h), q(Bq, 1, z + h), q(A, 1, z + h)], { fill: frame[0] });
  const ins = (p, s) => [p[0] + nx * (hw - 1.6) * s, p[1] + ny * (hw - 1.6) * s, z + h + 0.3];
  poly(g, [ins(A, -1), ins(Bq, -1), ins(Bq, 1), ins(A, 1)], { fill: "#25282C" });
  poly(g, [q(A, 1, z + h), q(Bq, 1, z + h), q(Bq, 1, z + h - 3.5), q(A, 1, z + h - 3.5)], { fill: "#3A3F44" });
  for (let s2 = 12; s2 < L - 4; s2 += 24) { const [px, py] = P(a[0] + ux * s2 + nx * hw, a[1] + uy * s2 + ny * hw, z + h - 8); el("circle", { cx: r1(px), cy: r1(py), r: 2, fill: c.deep, opacity: 0.45 }, g); }
  const [x1, y1] = P(a[0] + ux * 4, a[1] + uy * 4, z + h + 0.4), [x2, y2] = P(b[0] - ux * 4, b[1] - uy * 4, z + h + 0.4);
  el("line", { x1: r1(x1), y1: r1(y1), x2: r1(x2), y2: r1(y2), class: "u-flow", stroke: "#8E99A3", "stroke-width": 1.4, "stroke-linecap": "round" }, g);
  return { g, top: z + h };
}
/* portale di controllo a cavallo di un nastro: parte dietro e davanti agli oggetti */
function gate(x, y, o = {}) {
  const axis = o.axis || "x", d = o.d || 26, h = o.h || 64, pl = palOf(o.pal || "deep"), hw = d / 2;
  const parts = {};
  const back = ent(x, y, 0, g => { if (axis === "x") box(g, -4, -hw - 10, 0, 8, 8, h, pl); else box(g, -hw - 10, -4, 0, 8, 8, h, pl); }, { bias: -40 });
  const front = ent(x, y, 0, g => {
    if (axis === "x") { parts.beam = poly(g, [[0, -hw - 2, 2], [0, hw + 2, 2], [0, hw + 2, h], [0, -hw - 2, h]], { fill: c.accent, opacity: 0.1 }); box(g, -4, hw + 2, 0, 8, 8, h, pl); box(g, -7, -hw - 12, h, 14, d + 24, 9, palOf(o.top || "strong")); }
    else { parts.beam = poly(g, [[-hw - 2, 0, 2], [hw + 2, 0, 2], [hw + 2, 0, h], [-hw - 2, 0, h]], { fill: c.accent, opacity: 0.1 }); box(g, hw + 2, -4, 0, 8, 8, h, pl); box(g, -hw - 12, -7, h, d + 24, 14, 9, palOf(o.top || "strong")); }
    const [la, lb] = P(0, 0, h + 9); el("ellipse", { cx: r1(la), cy: r1(lb), rx: 5, ry: 2.6, fill: c.deep }, g);
    parts.lamp = el("circle", { cx: r1(la), cy: r1(lb - 4), r: 4, fill: pal.grey[2] }, g);
  }, { bias: 40 });
  return { back, front, top: [x, y, h + 9], set(on, col) { parts.lamp.setAttribute("fill", on ? (colOf(col) || c.ok) : pal.grey[2]); parts.beam.setAttribute("opacity", on ? 0.34 : 0.1); if (on && col) parts.beam.setAttribute("fill", colOf(col)); } };
}
function cloud(x, y, z, o = {}) {
  return ent(x, y, z || 0, g => {
    const s = o.size || 1, blobs = [[-44, 8, 24], [-18, -10, 30], [16, -18, 34], [46, -2, 26], [62, 16, 18], [-2, 14, 30], [30, 16, 24], [-36, 22, 16]];
    [[10, 9, tint(c.accent, 0.35)], [5, 4.5, tint(c.accent, 0.6)], [0, 0, tint(c.accent, 0.9)]].forEach(([dx, dy, fill]) => { const k = grp(g); blobs.forEach(([cx, cy, r]) => el("circle", { cx: r1((cx + dx) * s), cy: r1((cy + dy) * s), r: r * s, fill }, k)); });
  }, { layer: o.layer, bias: o.bias });
}
/* braccio robotico: restituisce {ent, aim(x,y,z)} */
function arm(x, y, o = {}) {
  const parts = {};
  const e = ent(x, y, 0, g => {
    shadow(g, 0, 0, 20);
    el("ellipse", { cx: 0, cy: 0, rx: 19, ry: 10, fill: shade(c.deep, 0.2) }, g);
    el("rect", { x: -19, y: -12, width: 38, height: 12, fill: c.deep }, g);
    el("ellipse", { cx: 0, cy: -12, rx: 19, ry: 10, fill: c.accent2 }, g);
    parts.s1 = el("line", { stroke: c.accent, "stroke-width": 11, "stroke-linecap": "round" }, g);
    parts.s2 = el("line", { stroke: tint(c.accent, 0.35), "stroke-width": 8, "stroke-linecap": "round" }, g);
    el("circle", { cx: 0, cy: -18, r: 7, fill: c.deep }, g);
    parts.j1 = el("circle", { r: 5.5, fill: c.deep }, g); parts.hd = el("path", { fill: c.ink }, g);
  }, { bias: o.bias });
  const L1 = o.L1 || 54, L2 = o.L2 || 48;
  e.aim = function (tx, ty, tz) {
    const [ox, oy] = P(this.x, this.y, this.z), [px, py] = P(tx, ty, tz || 0), bx = 0, by = -18;
    let dx = px - ox - bx, dy = py - oy - by; const dd = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1), L1 + L2 - 1);
    const phi = Math.atan2(dy, dx), al = Math.acos((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd)), t1 = phi + (o.flip ? al : -al);
    const ex = bx + L1 * Math.cos(t1), ey = by + L1 * Math.sin(t1), hx = bx + Math.cos(phi) * dd, hy = by + Math.sin(phi) * dd;
    [["x1", bx], ["y1", by], ["x2", ex], ["y2", ey]].forEach(([k, v]) => parts.s1.setAttribute(k, r1(v)));
    [["x1", ex], ["y1", ey], ["x2", hx], ["y2", hy - 6]].forEach(([k, v]) => parts.s2.setAttribute(k, r1(v)));
    parts.j1.setAttribute("cx", r1(ex)); parts.j1.setAttribute("cy", r1(ey));
    parts.hd.setAttribute("d", `M${r1(hx - 7)} ${r1(hy - 8)} h14 v4 h-3 v5 h-2 v-5 h-4 v5 h-2 v-5 h-3z`);
    return this;
  };
  e.aim(x + 30, y + 30, 40);
  return e;
}
function shelf(x, y, o = {}) {
  return ent(x, y, 0, g => {
    const w = o.w || 120, d = o.d || 36, H = o.h || 90, levels = o.levels || 3, x0 = -w / 2, y0 = -d / 2;
    const fill = o.fill == null ? 1 : o.fill, pl = palOf(o.pal || "soft"), pl2 = palOf(o.pal2 || "strong");
    box(g, x0, y0, 0, w, 5, H, pal.paper); box(g, x0, y0, 0, 6, d, H, pal.grey);
    for (let l = 0; l < levels; l++) {
      const z = 6 + l * (H - 10) / levels; box(g, x0, y0, z - 4, w, d, 4, pal.grey);
      const n = Math.max(3, Math.floor((w - 28) / 26));
      for (let k = 0; k < n; k++) { if ((l * n + k) / (levels * n) >= fill) continue; const ix = x0 + 14 + k * ((w - 28) / n); if (o.kind === "books") box(g, ix, y0 + 8, z, 6, d - 22, 20 - ((k * 7 + l * 3) % 6), (k + l) % 2 ? pl2 : pl); else box(g, ix, y0 + 10, z, 14, d - 26, 14, (k + l) % 3 ? pl : pl2); }
    }
    box(g, x0, y0, H - 4, w, d, 5, pal.grey); box(g, x0 + w - 6, y0, 0, 6, d, H, pal.grey);
  }, { bias: o.bias });
}

/* ---------- etichette e indicatori (strato sky) ---------- */
function chipShape(g, sx, sy, s, o = {}) {
  const fs = o.size || 11, h = o.h || Math.round(fs * 2.1), ic = o.icon ? fs + 4 : 0;
  /* testo leggibile anche quando la scena sceglie lo sfondo ma non il colore del testo */
  const L = o.bg ? lum(colOf(o.bg)) : null;
  if (L != null && DARK && L < 0.2) o = Object.assign({}, o, { bg: c.label, fg: c.onLabel });
  else if (L != null && !o.fg) o = Object.assign({}, o, { fg: L > 0.6 ? (DARK ? c.onLabel : c.deep) : "#FFFFFF" });
  const t = txt(g, 0, 0, s, { "font-size": fs, "font-weight": 600, "text-anchor": "middle", class: o.caps === false ? null : "u-lbl", fill: colOf(o.fg) || c.onLabel });
  const w = Math.max(h, (s.length * fs * (o.caps === false ? 0.58 : 0.68)) + 22 + ic);
  const x0 = o.anchor === "start" ? sx : o.anchor === "end" ? sx - w : sx - w / 2;
  const r = el("rect", { x: r1(x0), y: r1(sy - h / 2), width: r1(w), height: h, rx: h / 2, fill: colOf(o.bg) || c.label, stroke: o.border ? colOf(o.border) : null }, null);
  g.insertBefore(r, t);
  t.setAttribute("x", r1(x0 + w / 2 + ic / 2)); t.setAttribute("y", r1(sy + fs * 0.36));
  if (o.icon) icon(g, o.icon, x0 + 11 + fs * 0.25, sy, fs + 1, colOf(o.fg) || c.onLabel, 2.4);
  return { rect: r, text: t, w };
}
function label(x, y, z, s, o = {}) {
  const e = ent(x, y, z || 0, null, { layer: "sky" });
  e.opt = Object.assign({}, o, { text: s });
  const delay = (-rnd() * 3).toFixed(2) + "s";
  e.drawFn = function (g) {
    const oo = this.opt, up = oo.up == null ? 34 : oo.up, k = grp(g, oo.float === false ? null : "u-float"); k.style.animationDelay = delay;
    const lc = colOf(oo.line) || (oo.bg ? colOf(oo.bg) : c.label);
    if (up > 0) { el("line", { x1: 0, y1: 0, x2: 0, y2: -up, stroke: lc, "stroke-width": 1 }, k); el("circle", { cx: 0, cy: 0, r: 2.4, fill: lc }, k); }
    this.chip = chipShape(k, 0, -up - (oo.size || 11) * 1.05, String(oo.text), oo);
  };
  e.set = function (s2) { if (String(s2) !== String(this.opt.text)) { this.opt.text = s2; this.redraw(); } return this; };
  e.style = function (o2) { Object.assign(this.opt, o2); return this.redraw(); };
  return e.redraw();
}
function tag(x, y, z, s, o = {}) { return label(x, y, z, s, Object.assign({ up: 0, float: false }, o)); }
function bubble(x, y, z, s, o = {}) {
  const e = ent(x, y, z || 0, null, { layer: "sky" });
  e.text = String(s);
  e.drawFn = function (g) {
    if (!this.text) return;
    const fs = o.size || 12, w = Math.max(26, this.text.length * fs * 0.56 + 18), h = fs + 13, sx = -10, sy = -(o.up == null ? 70 : o.up) - h;
    const k = grp(g, o.pop ? "u-pop" : null);
    el("path", { d: `M${sx} ${sy} h${r1(w)} a5 5 0 0 1 5 5 v${h - 10} a5 5 0 0 1 -5 5 h${r1(-w + 16)} l-8 7 l1 -7 h-8 a5 5 0 0 1 -5 -5 v${-(h - 10)} a5 5 0 0 1 5 -5z`, fill: colOf(o.bg) || "#FFFFFF", stroke: o.bg ? null : pal.grey[1] }, k);
    txt(k, sx + w / 2 + 2.5, sy + h / 2 + fs * 0.36, this.text, { "text-anchor": "middle", "font-size": fs, "font-weight": 600, fill: colOf(o.fg) || colOf(o.color) || c.accent });
  };
  e.say = function (s2) { if (String(s2) !== this.text) { this.text = String(s2); this.redraw(); } return this.show(true); };
  return e.redraw();
}
function counter(x, y, z, o = {}) {
  const e = ent(x, y, z || 0, function (g) {
    const k = grp(g, o.float ? "u-float" : null), h = o.label ? 46 : 34, up = o.up == null ? 0 : o.up, fs = o.size || 18;
    if (up > 0) el("line", { x1: 0, y1: 0, x2: 0, y2: -up, stroke: pal.grey[2], "stroke-width": 1, "stroke-dasharray": "2 3" }, k);
    const y0 = -up - h, pad = o.icon ? 34 : 14;
    const lw = o.label ? String(o.label).length * 9.5 * 0.78 : 0;
    this.box = el("rect", { y: y0, height: h, rx: 8, fill: colOf(o.bg) || c.paper, stroke: o.bg ? null : pal.grey[1] }, k);
    this.dot = o.icon ? el("circle", { cy: y0 + h / 2, r: 10, fill: colOf(o.color) || c.accent }, k) : null;
    this.ic = o.icon ? grp(k) : null;
    this.num = txt(k, 0, y0 + (o.label ? 22 : 23), "", { "font-size": fs, "font-weight": 700, fill: colOf(o.fg) || colOf(o.color) || c.label, "text-anchor": o.icon ? "start" : "middle", style: "font-variant-numeric:tabular-nums" });
    this.lbl = o.label ? txt(k, 0, y0 + 37, String(o.label), { "font-size": 9.5, "font-weight": 600, fill: c.muted, "text-anchor": o.icon ? "start" : "middle", class: "u-lbl" }) : null;
    /* la card cresce con il testo (mai più stretta), così numeri e didascalie non escono dal bordo */
    this.fit = function (s) {
      const need = Math.ceil(pad + Math.max(lw, s.length * fs * 0.62) + 14);
      const w = Math.max(o.w || 0, need, this.w || 0);
      if (w === this.w) return; this.w = w;
      this.box.setAttribute("x", r1(-w / 2)); this.box.setAttribute("width", w);
      const tx = o.icon ? -w / 2 + 34 : 0;
      this.num.setAttribute("x", r1(tx)); if (this.lbl) this.lbl.setAttribute("x", r1(tx));
      if (o.icon) { this.dot.setAttribute("cx", r1(-w / 2 + 17)); this.ic.textContent = ""; icon(this.ic, o.icon, -w / 2 + 17, y0 + h / 2, 12, "#fff", 2.6); }
    };
    this.w = 0;
  }, { layer: "sky" });
  e.value = o.value || 0; e.shown = e.value; e.target = e.value;
  const fmtN = v => fmt(v, { dec: o.dec || 0 });
  const str = v => (o.prefix || "") + fmtN(v) + (o.suffix || "");
  e.render = function () { const s = str(this.shown), s2 = str(this.target); this.fit(s.length > s2.length ? s : s2); this.num.textContent = s; };
  e.set = function (v, now) { this.target = v; if (now) this.shown = v; this.value = v; if (now) this.render(); return this; };
  e.add = function (dv) { return this.set(this.target + dv); };
  e.tick = function (dt) { if (this.shown !== this.target) { const d = this.target - this.shown, st = Math.max(Math.abs(d) * Math.min(1, dt * 7), (o.dec ? 0.01 : 0.5) * dt * 30); this.shown = Math.abs(d) <= st ? this.target : this.shown + Math.sign(d) * st; this.render(); } };
  e.render(); TICKERS.push(e);
  return e;
}
function meter(x, y, z, o = {}) {
  const e = ent(x, y, z || 0, function (g) {
    const w = o.w || 40, h = o.h || 6;
    el("rect", { x: -w / 2 - 2, y: -h / 2 - 2, width: w + 4, height: h + 4, rx: (h + 4) / 2, fill: c.paper, stroke: pal.grey[1] }, g);
    this.bar = el("rect", { x: -w / 2, y: -h / 2, width: 0, height: h, rx: h / 2, fill: colOf(o.color) || c.accent }, g);
    this.w = w;
  }, { layer: "sky" });
  e.set = function (v, col) { this.bar.setAttribute("width", r1(this.w * clamp(v))); if (col) this.bar.setAttribute("fill", colOf(col)); return this; };
  e.set(o.value || 0);
  return e;
}
function badge(x, y, z, name, o = {}) {
  const e = ent(x, y, z || 0, function (g) {
    const r = o.r || 9, k = grp(g); this.k = k;
    el("circle", { cx: 0, cy: 0, r: r + 2, fill: c.paper }, k);
    this.dot = el("circle", { cx: 0, cy: 0, r, fill: colOf(o.color) || c.ok }, k);
    this.ic = icon(k, name, 0, 0, r * 1.25, "#fff", 2.8);
  }, { layer: o.layer || "sky" });
  e.color = function (col) { this.dot.setAttribute("fill", colOf(col)); return this; };
  e.icon = function (n) { this.ic.setAttribute("d", ICON[n] || ICON.check); return this; };
  e.pop = function () { this.k.classList.remove("u-popin"); void this.k.getBBox; requestAnimationFrame(() => this.k.classList.add("u-popin")); return this.show(); };
  return e;
}
function ring(x, y, o = {}) {
  return ent(x, y, o.z || 0, g => { const r = o.r || 24, col = colOf(o.color) || c.accent; el("ellipse", { cx: 0, cy: 0, rx: r, ry: r / 2, fill: mix(col, c.bg, 0.8), opacity: 0.6 }, g); el("ellipse", { cx: 0, cy: 0, rx: r, ry: r / 2, fill: "none", stroke: col, "stroke-width": 2, class: "u-pulse" }, g); }, { layer: "floor" });
}
function text(x, y, z, s, o = {}) {
  return ent(x, y, z || 0, g => { txt(g, 0, 0, String(s), { "font-size": o.size || 12, "font-weight": o.weight || 600, fill: colOf(o.color) || c.muted, "text-anchor": o.anchor || "middle", class: o.caps ? "u-lbl" : null }); }, { layer: o.layer || "sky" });
}
/* testo grande appoggiato al pavimento (nomi delle aree) */
function floorText(x, y, s, o = {}) { return isoText(floor, o.caps === false ? String(s) : String(s).toUpperCase(), x, y, o.z || 0, o.plane || "top", { "font-size": o.size || 14, fill: colOf(o.color) || c.muted, "letter-spacing": o.caps === false ? "0" : "2" }); }

/* ---------- effetti a tempo ---------- */
const FX = [];
const fx = {
  pop(x, y, z, s, o = {}) { // testo che sale e svanisce (+1, €4, ✓)
    const e = ent(x, y, z || 0, g => { chipShape(g, 0, 0, String(s), Object.assign({ caps: false, size: 11, bg: o.bg || c.paper, fg: o.color || c.accent, border: o.bg ? null : pal.grey[1] }, o)); }, { layer: "sky" });
    FX.push({ t0: null, dur: o.dur || 1.4, f(u) { e.lift(ease.out(u) * (o.rise || 34)); e.fade(u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3); }, end() { e.remove(); } });
    return e;
  },
  burst(x, y, z, o = {}) { // anello che si espande
    const e = ent(x, y, z || 0, g => { el("ellipse", { cx: 0, cy: 0, rx: 10, ry: 5, fill: "none", stroke: colOf(o.color) || c.accent, "stroke-width": 2.4 }, g); }, { layer: o.layer || "sky" });
    FX.push({ t0: null, dur: o.dur || 0.8, f(u) { e.scale(1 + u * (o.size || 2.6)); e.fade(1 - u); }, end() { e.remove(); } });
    return e;
  },
  beam(a, b, o = {}) { // raggio/segnale tra due punti [x,y,z]
    const g = grp(sky), l = line3(g, [a, b], { stroke: colOf(o.color) || c.accent, "stroke-width": o.width || 2.2, "stroke-dasharray": "4 5", class: "u-flow" });
    FX.push({ t0: null, dur: o.dur || 0.9, f(u) { l.style.opacity = u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8; }, end() { g.remove(); } });
    return l;
  },
  fly(a, b, draw, o = {}) { // oggetto che vola da a a b con un arco
    const e = ent(a[0], a[1], a[2] || 0, draw, { layer: o.layer || "sky" });
    const h = o.arc == null ? 60 : o.arc;
    FX.push({ t0: null, dur: o.dur || 1.2, f(u) { const k = ease.inOut(u); e.at(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2] || 0, b[2] || 0, k) + Math.sin(Math.PI * k) * h); }, end() { if (o.keep) return; e.remove(); if (o.done) o.done(); } });
    return e;
  },
};

/* ---------- percorsi e flussi ---------- */
function route(list, o = {}) {
  const segs = []; let L = 0;
  for (let i = 0; i < list.length - 1; i++) { const a = list[i], b = list[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)); segs.push({ a, b, l, L0: L }); L += l; }
  const R = {
    L, points: list, segs,
    at(s) {
      if (o.loop) s = ((s % L) + L) % L; s = clamp(s, 0, L);
      let k = segs.length - 1; for (let i = 0; i < segs.length; i++) if (s <= segs[i].L0 + segs[i].l) { k = i; break; }
      const g = segs[k], u = g.l ? (s - g.L0) / g.l : 0;
      return [g.a[0] + (g.b[0] - g.a[0]) * u, g.a[1] + (g.b[1] - g.a[1]) * u, (g.a[2] || 0) + ((g.b[2] || 0) - (g.a[2] || 0)) * u];
    },
    dirAt(s) {
      if (o.loop) s = ((s % L) + L) % L; s = clamp(s, 0, L);
      let k = segs.length - 1; for (let i = 0; i < segs.length; i++) if (s <= segs[i].L0 + segs[i].l) { k = i; break; }
      const g = segs[k]; return [g.b[0] - g.a[0], g.b[1] - g.a[1]];
    },
    u(s) { return L ? clamp(s / L) : 0; },
  };
  ROUTES.push(R);
  return R;
}
const ROUTES = [];
/* posiziona un'entità lungo un percorso alla distanza s e la orienta */
function follow(e, R, s) {
  const q = R.at(s); e.at(q[0], q[1], q[2]);
  const [dx, dy] = R.dirAt(s);
  if (e.opt && e.opt.kind && VEH[e.opt.kind] !== undefined) { const ax = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "x" : "-x") : (dy >= 0 ? "y" : "-y"); e.face(ax); }
  else if (e.face) { const sx = (dx - dy) * C; if (Math.abs(sx) > 0.01) e.face(sx < 0 ? -1 : 1); }
  return q;
}
/* flusso continuo di oggetti lungo un percorso: make(g, i) disegna l'oggetto n. i, update(item, s, t) opzionale */
function flow(R, o = {}) {
  const gap = o.gap || 60, n = o.count || Math.ceil(R.L / gap) + 1, period = n * gap, speed = o.speed || 40, items = [];
  for (let i = 0; i < n; i++) items.push({ i, phase: i * gap, k: -1, e: ent(0, 0, 0, null, { layer: o.layer, bias: o.bias || 0.3 }) });
  on(t => {
    for (const it of items) {
      const raw = t * speed + it.phase, cyc = Math.floor(raw / period), id = cyc * n + it.i;
      if (cyc !== it.k) { it.k = cyc; it.id = id; it.e.inner.textContent = ""; it.parts = o.make ? o.make(it.e.inner, id) : box(it.e.inner, -6, -6, 0, 12, 12, 9, pal.soft); }
      const s = raw % period; it.s = s;
      if (s > R.L) { it.e.show(false); it.live = false; continue; }
      it.e.show(true); it.live = true;
      const q = R.at(s); it.e.at(q[0], q[1], q[2]); it.q = q;
      const f = o.fade == null ? 14 : o.fade;
      it.e.fade(f ? Math.min(1, s / f, (R.L - s) / f) : 1);
      if (o.update) o.update(it, s, t);
    }
  });
  return items;
}

/* ================= tempo ================= */
const UPD = [], TICKERS = [];
let T = 0, playing = false, errored = false, stepEmitted = -1;
const emittedSteps = new Set();
function on(f) { const h = { f, off() { const i = UPD.indexOf(h); if (i >= 0) UPD.splice(i, 1); } }; UPD.push(h); return h; }
function every(sec, f, offset = 0) { let last = -1; return on(t => { const k = Math.floor((t - offset) / sec); if (t >= offset && k !== last) { last = k; f(k, t); } }); }
const STEPS = [];
/* timeline narrativa: durs = durata di ogni passo (s). fn(i, u, t, cycle) a ogni frame. Il primo timeline guida le card. */
function steps(durs, fn) {
  const D = durs.map(d => Math.max(0.3, +d || 2)), total = D.reduce((a, b) => a + b, 0), starts = [];
  D.reduce((a, d, i) => (starts[i] = a, a + d), 0);
  const tl = { n: D.length, i: 0, u: 0, off: 0, total, starts, durs: D, last: -1 };
  tl.goto = i => { const want = starts[clamp(i, 0, D.length - 1)] + 0.001; tl.off = want - (((T) % total) + total) % total; };
  tl.at = t => { const tt = (((t + tl.off) % total) + total) % total; let i = 0; while (i < D.length - 1 && tt >= starts[i + 1]) i++; return { i, u: clamp((tt - starts[i]) / D[i]), k: Math.floor((t + tl.off) / total) }; };
  STEPS.push(tl);
  on(t => {
    const { i, u, k } = tl.at(t); tl.i = i; tl.u = u;
    if (i !== tl.last) { tl.last = i; if (STEPS[0] === tl) emitStep(i); }
    fn(i, u, t, k);
  });
  return tl;
}
function emitStep(i) { stepEmitted = i; emittedSteps.add(i); send({ type: "step", i }); }

/* ================= runtime ================= */
function send(m) { try { parent.postMessage(Object.assign({ u: "scene", id: CFG.id }, m), "*"); } catch (e) { /* nessun genitore */ } }
function fail(err) {
  if (errored) return; errored = true;
  const msg = (err && (err.stack || err.message)) || String(err);
  send({ type: "error", msg: String(msg).slice(0, 1200) });
}
window.addEventListener("error", e => fail(e.error || e.message));
function tick(dt) {
  T += dt;
  for (let i = 0; i < FX.length; i++) { const f = FX[i]; if (f.t0 == null) f.t0 = T - dt; const u = (T - f.t0) / f.dur; if (u >= 1) { f.f(1); f.end(); FX.splice(i--, 1); } else f.f(u); }
  for (const h of UPD.slice()) { try { h.f(T, dt); } catch (e) { h.off(); fail(e); } }
  for (const k of TICKERS) k.tick(dt);
}
function measure() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of [floor, world, sky]) {
    let bb; try { bb = l.getBBox(); } catch (e) { continue; }
    if (!bb.width && !bb.height) continue;
    x0 = Math.min(x0, bb.x); y0 = Math.min(y0, bb.y); x1 = Math.max(x1, bb.x + bb.width); y1 = Math.max(y1, bb.y + bb.height);
  }
  return isFinite(x0) ? [x0, y0, x1, y1] : null;
}
/* inquadratura: tutto ciò che compare durante un giro completo dell'animazione, più i percorsi */
function frame() {
  let box = measure();
  if (!box) return null;
  const cycle = Math.min(40, STEPS[0] ? STEPS[0].total : (U.loop || 12));
  for (let k = 0; k < cycle / 0.5; k++) {
    simulate(0.5);
    const b = measure(); if (b) box = [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])];
  }
  let [x0, y0, x1, y1] = box;
  for (const R of ROUTES) for (const q of R.points) { const [a, b] = P(q[0], q[1], q[2] || 0); x0 = Math.min(x0, a - 30); x1 = Math.max(x1, a + 30); y0 = Math.min(y0, b - 56); y1 = Math.max(y1, b + 14); }
  for (const q of EXTRA) { const [a, b] = P(q[0], q[1], q[2] || 0); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  if (VIEW) { [x0, y0, x1, y1] = [VIEW[0], VIEW[1], VIEW[0] + VIEW[2], VIEW[1] + VIEW[3]]; }
  const pad = 20, vb = [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2].map(r1);
  svg.setAttribute("viewBox", vb.join(" "));
  return vb;
}
const EXTRA = []; let VIEW = null;
let rafOn = false, prev = 0;
function loop(now) {
  if (!playing) { rafOn = false; return; }
  const dt = Math.min(0.05, (now - prev) / 1000 || 0); prev = now;
  tick(dt); sortWorld();
  requestAnimationFrame(loop);
}
function play(v) {
  if (EXPORT) { svg.classList.add("play"); return; }   // in esportazione il tempo lo muove solo chi registra
  playing = !!v && !STILL;
  svg.classList.toggle("play", playing || SHOT);
  if (playing && !rafOn) { rafOn = true; prev = performance.now(); requestAnimationFrame(loop); }
}
const SHOT = !!CFG.shot, STILL = !!CFG.still, EXPORT = !!CFG.export;
/* esportazione video: ogni fotogramma è un passo di tempo esatto, anche per le animazioni CSS */
const animStart = new WeakMap();
function freezeCss() {
  for (const a of document.getAnimations()) {
    if (!animStart.has(a)) { animStart.set(a, T); a.pause(); }
    try { a.currentTime = Math.max(0, (T - animStart.get(a)) * 1000); } catch (e) { /* animazione già conclusa */ }
  }
}
window.__unfoldExport = {
  info() { const s = STEPS[0]; return { total: s ? s.total : (U.loop || 12), steps: s ? s.n : 0, starts: s ? s.starts : [], durs: s ? s.durs : [], errored }; },
  start() { svg.classList.add("play"); if (STEPS[0]) STEPS[0].goto(0); tick(0.001); sortWorld(); freezeCss(); return T; },
  step(dt) { tick(dt); sortWorld(); freezeCss(); const s = STEPS[0]; return { t: T, i: s ? s.i : -1, u: s ? s.u : 0 }; },
};
/* controllo automatico dell'impaginazione: etichette (strato sky) che si coprono o escono dalla scena */
function visible(n) {
  for (let k = n; k && k !== svg; k = k.parentNode) {
    const cs = getComputedStyle(k);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.25) return false;
  }
  return true;
}
function layoutSample(lay) {
  const box = svg.getBoundingClientRect(); if (!box.width) return;
  const items = [];
  for (const e of ENTS) {
    if (!e.g || e.hidden || e.g.parentNode !== sky || !visible(e.g)) continue;
    const r = e.g.getBoundingClientRect(), name = (e.g.textContent || "").trim().replace(/\s+/g, " ").slice(0, 32);
    if (r.width < 4 || r.height < 4 || !name) continue;
    items.push({ r, name });
    const out = Math.max(0, box.left - r.left) + Math.max(0, r.right - box.right) + Math.max(0, box.top - r.top) + Math.max(0, r.bottom - box.bottom);
    if (out > 6 && !lay.off.has(name)) lay.off.set(name, { label: name, t: Math.round(T) });
  }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i].r, b = items[j].r;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w <= 0 || h <= 0) continue;
    if (w * h < 0.15 * Math.min(a.width * a.height, b.width * b.height)) continue;
    const key = [items[i].name, items[j].name].sort().join(" | ");
    const o = lay.overlaps.get(key) || { labels: [items[i].name, items[j].name], t: Math.round(T), n: 0 };
    o.n++; lay.overlaps.set(key, o);
  }
}
function simulate(sec) { const n = Math.ceil(sec * 30); for (let i = 0; i < n; i++) tick(1 / 30); sortWorld(); }

window.addEventListener("message", e => {
  const m = e.data || {}; if (m.u !== "host") return;
  if ("play" in m) play(m.play);
  if (m.goto != null && STEPS[0]) { STEPS[0].goto(m.goto); if (!playing) { tick(0.001); sortWorld(); } }
  if (m.advance) { simulate(m.advance); send({ type: "advanced", t: T }); }
  if (m.check) {
    const t0 = T, lay = { overlaps: new Map(), off: new Map() };
    for (let s = 0; s < m.check; s++) { simulate(1); layoutSample(lay); }
    send({ type: "report", t: T - t0, errors: errored, steps: [...emittedSteps].sort((a, b) => a - b), stepsTotal: STEPS[0] ? STEPS[0].n : 0, nodes: svg.getElementsByTagName("*").length, ents: ENTS.length,
      overlaps: [...lay.overlaps.values()].sort((a, b) => b.n - a.n).slice(0, 6), offstage: [...lay.off.values()].slice(0, 6) });
  }
});

function run(scene) {
  document.body.appendChild(svg);
  try { scene(U); } catch (e) { fail(e); return; }
  tick(0); sortWorld();
  let tries = 0;
  const settle = () => {
    // l'inquadratura richiede il layout: se il documento non è ancora misurabile riprova
    let vb = frame();
    if (!vb && tries++ < 30) { setTimeout(settle, 40); return; }
    if (!vb) { vb = [0, 0, 600, 400]; svg.setAttribute("viewBox", vb.join(" ")); }
    const maxScale = CFG.maxScale || 1.7;
    svg.style.maxWidth = Math.round(vb[2] * maxScale) + "px";
    send({ type: "size", w: vb[2], h: vb[3], maxScale });
    labelScale(); addEventListener("resize", labelScale);
    const poster = U.poster != null ? U.poster : 4;
    if (SHOT || STILL) { simulate(poster); svg.classList.add("play"); }
    send({ type: "ready", steps: STEPS[0] ? STEPS[0].n : 0 });
    if (CFG.autoplay) play(true);
  };
  if (document.readyState === "complete") setTimeout(settle, 0); else addEventListener("load", () => setTimeout(settle, 0));
}

function fmt(v, o = {}) {
  const dec = o.dec || 0;
  try { return new Intl.NumberFormat(CFG.lang || "it", { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v); } catch (e) { return v.toFixed(dec); }
}

const U = {
  P, C, S, r1, clamp, lerp, seg, ease, mix, tint, shade, solid, c, pal, dark: DARK, rnd,
  svg, defs, floor, world, sky, el, grp, txt, pts, poly, line3, box, cyl, disc, shadow, isoText, icon, icons: Object.keys(ICON),
  ent, person, robot, vehicle, building, house, tree, bush, bin, crate, parcel, pallet, barrel, tank, coins, desk, screen, server, bed, sign, lamp, cone, flag, fence, doc, phone, cloud, arm, shelf, gate, belt,
  zone, plate, ground, lawn, road, path, water, label, tag, bubble, counter, meter, badge, ring, text, floorText, fx,
  route, follow, flow, on, every, steps, fmt,
  include(...list) { list.forEach(q => EXTRA.push(q)); }, view(x, y, w, h) { VIEW = [x, y, w, h]; },
  poster: null, get t() { return T; },
};
window.U = U;
window.__unfoldRun = run;
})();
