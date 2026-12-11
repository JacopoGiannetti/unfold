/* Unfold visuals — grafici e schemi animati generati da una specifica JSON { kind, ... }.
 * Ogni tipo si impagina da solo alla larghezza reale del contenitore e usa i colori del tema;
 * l'animazione segue il significato: le barre crescono, le linee si tracciano, nei processi
 * un segnale percorre i passaggi nell'ordine in cui avvengono. */
(function () {
"use strict";
const NS = "http://www.w3.org/2000/svg";
const ROOT = document.documentElement;
const SHOT = new URLSearchParams(location.search).has("shot");
const OFF = ROOT.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
const LIVE = !OFF && !SHOT;
const TOKENS = ROOT.dataset.motion !== "subtle";
const LANG = ROOT.lang || "it";
const CW = 0.54; // larghezza media di un carattere rispetto alla dimensione del font
const r1 = n => Math.round(n * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const V = n => `var(--${n})`;
const SERIES = [V("accent"), V("deep"), V("deep-2"), V("accent-300"), V("muted-2"), V("accent-700")];
const TONE = { accent: V("accent"), ok: V("ok"), warn: V("warn"), bad: V("bad") };
let RAD = 6;

/* ---------- primitive ---------- */
function el(tag, a, parent) {
  const e = document.createElementNS(NS, tag);
  if (a) for (const k in a) {
    const v = a[k]; if (v == null || v === false) continue;
    if ((k === "fill" || k === "stroke") && /^(var|color-mix)\(/.test(v)) e.style.setProperty(k, v);
    else e.setAttribute(k, typeof v === "number" ? r1(v) : v);
  }
  if (parent) parent.appendChild(e);
  return e;
}
const grp = (p, cls) => el("g", cls ? { class: cls } : null, p);
function anim(e, kind, d, dur) {
  e.classList.add("va"); if (kind) e.classList.add("va-" + kind);
  e.style.setProperty("--d", r1(d || 0) + "s"); if (dur) e.style.setProperty("--dd", dur + "s");
  return e;
}
const clean = s => String(s == null ? "" : s).replace(/\*\*|[*`]/g, "").trim();
function wrap(s, size, maxW, maxLines = 3) {
  const fit = Math.max(4, Math.floor(maxW / (size * CW)));
  const out = []; let line = "";
  for (const w of clean(s).split(/\s+/).filter(Boolean)) {
    const t = line ? line + " " + w : w;
    if (t.length <= fit || !line) line = t; else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  if (out.length > maxLines) {
    out.length = maxLines;
    const l = out[maxLines - 1];
    out[maxLines - 1] = (l.length > fit - 1 ? l.slice(0, fit - 1) : l).replace(/[\s,.;:]+$/, "") + "…";
  }
  return out.length ? out : [""];
}
/* righe già spezzate, y = linea di base della prima riga */
function lines(p, x, y, arr, o = {}) {
  const size = o.size || 14, lh = o.lh || size * 1.3;
  const t = el("text", { x, y, "font-size": size, "font-weight": o.weight, "text-anchor": o.anchor, fill: o.fill, class: o.cls }, p);
  arr.forEach((l, i) => { const ts = el("tspan", { x, dy: i ? lh : 0 }, t); ts.textContent = l; });
  return t;
}
function fmt(v, unit) {
  if (v == null || isNaN(v)) return "";
  const a = Math.abs(v);
  const s = new Intl.NumberFormat(LANG, { maximumFractionDigits: a >= 100 ? 0 : a >= 10 ? 1 : 2 }).format(v);
  if (!unit) return s;
  if (/^(%|‰|°|x|×|pp|p\.p\.)$/i.test(unit)) return s + unit;
  if (/^[€$£¥]$/.test(unit)) return LANG.startsWith("en") ? unit + s : s + " " + unit;
  return s + " " + unit;
}
const signed = (v, unit) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v), unit);
function ticks(lo, hi, n = 4) {
  const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), e = raw / mag;
  const step = (e >= 7.5 ? 10 : e >= 3.5 ? 5 : e >= 1.5 ? 2 : 1) * mag, out = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.001; v += step) out.push(+v.toFixed(10));
  if (out[out.length - 1] < hi) out.push(+(out[out.length - 1] + step).toFixed(10));
  return out;
}
function legend(c, items, y) {
  let x = 0, row = 0;
  const lg = anim(grp(c.svg, "lg"), "", 0);
  for (const [label, color] of items) {
    const w = 22 + clean(label).length * (c.S - 1) * CW + 20;
    if (x && x + w > c.W) { x = 0; row++; }
    el("rect", { x, y: y + row * 24 + 1, width: 12, height: 12, rx: 3, fill: color }, lg);
    lines(lg, x + 20, y + row * 24 + 11.5, [clean(label)], { size: c.S - 1, fill: V("muted") });
    x += w;
  }
  return (row + 1) * 24;
}
function arrow(p, x, y, ang, cls) {
  const a = 9, b = 4.8, ca = Math.cos(ang), sa = Math.sin(ang);
  return el("polygon", { points: [[x, y], [x - a * ca + b * sa, y - a * sa - b * ca], [x - a * ca - b * sa, y - a * sa + b * ca]].map(q => q.map(r1).join(",")).join(" "), class: cls || "ah" }, p);
}
function chip(p, x, y, label, c, anchor) {
  const t = clean(label), w = t.length * (c.S - 2) * CW + 18, h = c.S + 10;
  const x0 = clamp(anchor === "middle" ? x - w / 2 : x, 2, c.W - w - 2);
  const g = grp(p, "chip");
  el("rect", { x: x0, y: y - h / 2, width: w, height: h, rx: h / 2 }, g);
  lines(g, x0 + w / 2, y + (c.S - 2) * 0.36, [t], { size: c.S - 2, anchor: "middle" });
  return g;
}
/* curva cubica tra due porte, con il punto medio e la direzione d'arrivo */
function curve(x1, y1, x2, y2, vertical) {
  const k = vertical ? Math.max(18, (y2 - y1) / 2) : Math.max(18, (x2 - x1) / 2);
  const c1 = vertical ? [x1, y1 + k] : [x1 + k, y1], c2 = vertical ? [x2, y2 - k] : [x2 - k, y2];
  return {
    d: `M${r1(x1)},${r1(y1)} C${r1(c1[0])},${r1(c1[1])} ${r1(c2[0])},${r1(c2[1])} ${r1(x2)},${r1(y2)}`,
    mid: [(x1 + 3 * c1[0] + 3 * c2[0] + x2) / 8, (y1 + 3 * c1[1] + 3 * c2[1] + y2) / 8],
    ang: Math.atan2(y2 - c2[1], x2 - c2[0]),
  };
}
function travel(c, path, ms) {
  if (!TOKENS || !path || !path.isConnected) return;
  const L = path.getTotalLength(); if (!L) return;
  const dot = el("circle", { r: 5.5, class: "tok" }, c.fx), t0 = performance.now();
  const f = now => {
    const u = Math.min(1, (now - t0) / ms), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, q = path.getPointAtLength(L * e);
    dot.setAttribute("cx", r1(q.x)); dot.setAttribute("cy", r1(q.y));
    if (u < 1 && dot.isConnected) requestAnimationFrame(f); else dot.remove();
  };
  requestAnimationFrame(f);
}

/* ---------- nodi (flow, swimlane, radial, tree) ---------- */
function measure(d, w, c, kind) {
  const dec = kind === "decision", tw = dec ? w * 0.6 : w - 26;
  const L = wrap(d.label, c.S, tw, 3), N = d.note ? wrap(d.note, c.S - 2, tw, 2) : [];
  const th = L.length * c.lh + (N.length ? 5 + N.length * (c.S - 2) * 1.3 : 0);
  return { L, N, th, h: dec ? Math.max(th + 44, 86) : Math.max(th + 26, 52) };
}
function drawNode(p, d, b, m, c, delay, kind) {
  kind = kind || d.kind || "step";
  const outer = grp(p, `nd k-${kind}${d.tone ? " t-" + d.tone : ""}`);
  const g = anim(grp(outer), "pop", delay);
  const { x, y, w, h } = b;
  if (kind === "decision") el("polygon", { class: "nb", points: `${r1(x + w / 2)},${r1(y)} ${r1(x + w)},${r1(y + h / 2)} ${r1(x + w / 2)},${r1(y + h)} ${r1(x)},${r1(y + h / 2)}` }, g);
  else if (kind === "data") { const k = 10; el("polygon", { class: "nb", points: `${r1(x + k)},${r1(y)} ${r1(x + w)},${r1(y)} ${r1(x + w - k)},${r1(y + h)} ${r1(x)},${r1(y + h)}` }, g); }
  else el("rect", { class: "nb", x, y, width: w, height: h, rx: kind === "start" || kind === "end" ? Math.min(h / 2, 26) : RAD }, g);
  let ty = y + (h - m.th) / 2 + c.S * 0.95;
  lines(g, x + w / 2, ty, m.L, { size: c.S, lh: c.lh, anchor: "middle", cls: "lb" });
  if (m.N.length) lines(g, x + w / 2, ty + m.L.length * c.lh + 5 - c.S * 0.1, m.N, { size: c.S - 2, anchor: "middle", cls: "nt" });
  return outer;
}

/* ================= grafici ================= */
const R = {};

R.bars = (s, c) => {
  const cats = s.categories, ser = s.series, multi = ser.length > 1, stacked = !!s.stacked && multi;
  const vals = ser.map(x => cats.map((_, i) => +(x.values[i] == null ? 0 : x.values[i])));
  const sums = cats.map((_, i) => vals.reduce((a, v) => a + v[i], 0));
  const pool = stacked ? sums : vals.flat();
  let lo = Math.min(0, ...pool), hi = Math.max(0, ...pool); if (hi === lo) hi = lo + 1;
  const order = cats.map((_, i) => i);
  if (s.sort) order.sort((a, b) => (stacked ? sums[b] - sums[a] : vals[0][b] - vals[0][a]));
  const hl = i => s.highlight != null && i === s.highlight;
  const color = (k, i) => multi ? SERIES[k % SERIES.length] : (s.highlight == null || hl(i) ? V("accent") : V("accent-300"));
  const maxLbl = Math.max(...cats.map(t => clean(t).length));
  const horiz = s.orientation === "horizontal" || (s.orientation !== "vertical" && (c.W < 600 || maxLbl > 16 || cats.length > 7));
  let y = multi ? legend(c, ser.map((x, k) => [x.name || "", SERIES[k % SERIES.length]]), 0) + 18 : 0;
  const lab = v => fmt(v, s.unit);
  if (horiz) {
    const lw = clamp(maxLbl * c.S * CW + 6, 60, c.W * (c.W < 600 ? 0.36 : 0.28));
    const vw = Math.max(...pool.map(v => lab(v).length)) * c.S * CW + 16;
    const x0 = lw + 14, pw = c.W - x0 - vw, X = v => x0 + (v - lo) / (hi - lo) * pw, z = X(0);
    const bh = multi && !stacked ? 13 : 24, inner = multi && !stacked ? ser.length * (bh + 3) - 3 : bh;
    order.forEach((i, r) => {
      const L = wrap(cats[i], c.S, lw, 2), rh = Math.max(inner, L.length * c.lh), cy = y + rh / 2;
      anim(lines(c.svg, lw, cy - (L.length - 1) * c.lh / 2 + c.S * 0.36, L, { size: c.S, lh: c.lh, anchor: "end", fill: hl(i) ? V("deep") : V("ink"), weight: hl(i) ? 700 : 500 }), "", r * 0.05);
      let acc = 0, by = cy - inner / 2;
      ser.forEach((_, k) => {
        const v = vals[k][i];
        let xa, xb;
        if (stacked) { xa = X(acc); xb = X(acc + v); acc += v; } else { xa = Math.min(z, X(v)); xb = Math.max(z, X(v)); }
        const rect = anim(el("rect", { x: xa, y: by, width: Math.max(0, xb - xa), height: bh, rx: Math.min(RAD, bh / 2), fill: color(k, i) }, c.svg), "gx", r * 0.07 + k * 0.05);
        if (!stacked && v < 0) rect.style.transformOrigin = "100% 50%";
        if (stacked && xb - xa > lab(v).length * (c.S - 2) * CW + 12)
          anim(lines(c.svg, (xa + xb) / 2, by + bh / 2 + (c.S - 2) * 0.36, [lab(v)], { size: c.S - 2, anchor: "middle", fill: k < 3 ? "#fff" : V("ink"), weight: 600 }), "", 0.6 + r * 0.07);
        if (!stacked) {
          const tx = v < 0 ? xa - 8 : xb + 8;
          anim(lines(c.svg, tx, by + bh / 2 + (c.S - (multi ? 2 : 0)) * 0.36, [lab(v)], { size: c.S - (multi ? 2 : 0), anchor: v < 0 ? "end" : "start", fill: hl(i) ? V("deep") : V("muted"), weight: 600 }), "", 0.5 + r * 0.07);
          by += bh + 3;
        }
      });
      if (stacked) anim(lines(c.svg, X(acc) + 8, cy + c.S * 0.36, [lab(acc)], { size: c.S, fill: V("deep"), weight: 700 }), "", 0.6 + r * 0.07);
      y += rh + (multi && !stacked ? 20 : 14);
    });
    if (lo < 0) el("line", { x1: z, x2: z, y1: 0, y2: y - 10, class: "axis" }, c.svg);
    return { h: y };
  }
  const n = cats.length, slot = c.W / n, k = ser.length;
  const bw = multi && !stacked ? Math.min(slot * 0.8 / k - 3, 44) : Math.min(slot * 0.56, 92);
  const gw = multi && !stacked ? k * (bw + 3) - 3 : bw;
  const top = y + c.S + 14, ph = clamp(c.W * 0.32, 190, 320), Y = v => top + (hi - v) / (hi - lo) * ph, z = Y(0);
  let maxL = 1;
  order.forEach((i, r) => {
    const gx = slot * r + (slot - gw) / 2; let acc = 0;
    ser.forEach((_, j) => {
      const v = vals[j][i];
      let ya, yb;
      if (stacked) { ya = Y(acc + v); yb = Y(acc); acc += v; } else { ya = Math.min(z, Y(v)); yb = Math.max(z, Y(v)); }
      const x = stacked || !multi ? gx : gx + j * (bw + 3);
      const rect = anim(el("rect", { x, y: ya, width: bw, height: Math.max(0, yb - ya), rx: Math.min(RAD, bw / 4), fill: color(j, i) }, c.svg), "gy", r * 0.07 + j * 0.05);
      if (!stacked && v < 0) rect.style.transformOrigin = "50% 0";
      if (!stacked && (!multi || bw >= 30)) {
        const sz = multi ? c.S - 2 : c.S;
        anim(lines(c.svg, x + bw / 2, v < 0 ? yb + sz + 6 : ya - 8, [lab(v)], { size: sz, anchor: "middle", fill: hl(i) ? V("deep") : V("muted"), weight: 600 }), "", 0.5 + r * 0.07);
      }
    });
    if (stacked) anim(lines(c.svg, gx + gw / 2, Y(acc) - 8, [lab(acc)], { size: c.S, anchor: "middle", fill: V("deep"), weight: 700 }), "", 0.6 + r * 0.07);
    const sz = n > 6 ? c.S - 1 : c.S, L = wrap(cats[i], sz, slot - 10, 3); maxL = Math.max(maxL, L.length);
    lines(c.svg, slot * r + slot / 2, top + ph + 12 + sz, L, { size: sz, anchor: "middle", fill: hl(i) ? V("deep") : V("ink"), weight: hl(i) ? 700 : 500 });
  });
  el("line", { x1: 0, x2: c.W, y1: z, y2: z, class: "axis" }, c.svg);
  return { h: top + ph + 18 + maxL * c.lh };
};

R.line = (s, c) => {
  const n = s.x.length, ser = s.series, multi = ser.length > 1;
  const all = ser.flatMap(x => x.values).filter(v => v != null);
  let lo = s.y_min != null ? s.y_min : Math.min(...all), hi = Math.max(...all);
  if (s.y_min == null) { if (lo >= 0 && lo < hi * 0.4) lo = 0; else lo -= (hi - lo) * 0.15; }
  hi += (hi - lo) * 0.06 || 1;
  const tk = ticks(lo, hi, 4); lo = tk[0]; hi = tk[tk.length - 1];
  let y = multi ? legend(c, ser.map((x, k) => [x.name || "", SERIES[k % SERIES.length]]), 0) + 14 : 0;
  const axW = Math.max(...tk.map(t => fmt(t, s.unit).length)) * (c.S - 2) * CW + 12;
  const lastW = Math.max(...ser.map(x => fmt(x.values.filter(v => v != null).slice(-1)[0], s.unit).length)) * c.S * CW + 18;
  const x0 = axW, x1 = c.W - lastW, top = y + 18, ph = clamp(c.W * 0.32, 200, 340);
  const X = i => x0 + (n === 1 ? 0 : i / (n - 1) * (x1 - x0)), Y = v => top + (hi - v) / (hi - lo) * ph;
  for (const t of tk) {
    el("line", { x1: x0, x2: x1, y1: Y(t), y2: Y(t), class: t === 0 ? "axis" : "grid" }, c.svg);
    lines(c.svg, x0 - 8, Y(t) + (c.S - 2) * 0.36, [fmt(t, s.unit)], { size: c.S - 2, anchor: "end", fill: V("muted") });
  }
  const xl = Math.max(...s.x.map(t => clean(t).length)) * (c.S - 2) * CW + 14;
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((x1 - x0) / xl))));
  s.x.forEach((t, i) => {
    if (i % every && i !== n - 1) return;
    if (i === n - 1 && i % every && X(i) - X(i - (i % every)) < xl) return;
    lines(c.svg, X(i), top + ph + 10 + c.S, [clean(t)], { size: c.S - 2, anchor: "middle", fill: V("muted") });
  });
  for (const a of s.annotations || []) {
    const ax = X(a.at);
    anim(el("line", { x1: ax, x2: ax, y1: top - 6, y2: top + ph, class: "mark" }, c.svg), "", 1.4);
    const L = wrap(a.label, c.S - 2, 150, 2), right = ax < x0 + (x1 - x0) * 0.7;
    anim(lines(c.svg, ax + (right ? 8 : -8), top + 6, L, { size: c.S - 2, anchor: right ? "start" : "end", fill: V("accent-700"), weight: 600 }), "", 1.5);
  }
  ser.forEach((x, k) => {
    const col = SERIES[k % SERIES.length], pts = [];
    let d = "", pen = false;
    x.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + r1(X(i)) + "," + r1(Y(v)); pen = true; pts.push([i, v]); });
    if (!pts.length) return;
    if ((s.area == null ? !multi : s.area) && pts.length > 1) {
      const a = el("path", { d: d + `L${r1(X(pts[pts.length - 1][0]))},${r1(Y(lo))}L${r1(X(pts[0][0]))},${r1(Y(lo))}Z`, fill: col, "fill-opacity": 0.1 }, c.svg);
      anim(a, "", 0.9);
    }
    anim(el("path", { d, fill: "none", stroke: col, "stroke-width": 3, "stroke-linejoin": "round", "stroke-linecap": "round", pathLength: 1 }, c.svg), "draw", 0.1 + k * 0.2, 1.8);
    pts.forEach(([i, v], j) => {
      const last = j === pts.length - 1;
      if (!last && n > 16) return;
      anim(el("circle", { cx: X(i), cy: Y(v), r: last ? 5.5 : 3.5, fill: last ? col : V("bg"), stroke: col, "stroke-width": 2 }, c.svg), "pop", 0.1 + k * 0.2 + 1.7 * i / Math.max(1, n - 1));
    });
    const [li, lv] = pts[pts.length - 1];
    if (LIVE && k === 0) el("circle", { cx: X(li), cy: Y(lv), r: 6, fill: col, class: "u-pulse" }, c.svg);
    anim(lines(c.svg, X(li) + 12, Y(lv) + c.S * 0.36, [fmt(lv, s.unit)], { size: c.S, fill: col, weight: 700 }), "", 1.9 + k * 0.2);
  });
  return { h: top + ph + 16 + c.S };
};

R.donut = (s, c) => {
  const parts = s.parts, tot = parts.reduce((a, p) => a + p.value, 0) || 1;
  const anyHl = parts.some(p => p.highlight), rest = [V("deep"), V("deep-2"), V("accent-300"), V("muted-2"), V("line-2"), V("accent-100")];
  const color = (p, i) => anyHl ? (p.highlight ? V("accent") : rest[i % rest.length]) : SERIES[i % SERIES.length];
  const side = c.W >= 620, Rr = side ? clamp(c.W * 0.15, 90, 150) : clamp(c.W * 0.3, 80, 130), sw = Rr * 0.34;
  const lgW = side ? Math.min(c.W - Rr * 2 - 60, 460) : c.W;
  const rows = parts.map(p => wrap(p.label, c.S, lgW - 130, 2)), rowH = rows.map(L => Math.max(30, L.length * c.lh + 12));
  const lgH = rowH.reduce((a, b) => a + b, 0);
  const H = side ? Math.max(Rr * 2 + 20, lgH) : Rr * 2 + 30 + lgH;
  const cx = side ? (c.W - (Rr * 2 + 60 + lgW)) / 2 + Rr : c.W / 2, cy = side ? H / 2 : Rr + 10, rm = Rr - sw / 2;
  el("circle", { cx, cy, r: rm, fill: "none", class: "track", "stroke-width": sw }, c.svg);
  let a = -Math.PI / 2;
  parts.forEach((p, i) => {
    const f = p.value / tot; if (f <= 0) return;
    const gap = Math.min(0.012, f * Math.PI * 0.3), a1 = a + gap, a2 = a + Math.min(f * Math.PI * 2, Math.PI * 2 - 0.002) - gap;
    const P = t => [cx + rm * Math.cos(t), cy + rm * Math.sin(t)];
    const [x1, y1] = P(a1), [x2, y2] = P(a2);
    anim(el("path", { d: `M${r1(x1)},${r1(y1)} A${r1(rm)},${r1(rm)} 0 ${a2 - a1 > Math.PI ? 1 : 0} 1 ${r1(x2)},${r1(y2)}`, fill: "none", stroke: color(p, i), "stroke-width": sw, pathLength: 1 }, c.svg), "draw", 0.15 + i * 0.22, 0.7);
    a += f * Math.PI * 2;
  });
  if (s.center) {
    const vs = clamp(Rr * 0.36, 22, 44), L = s.center.label ? wrap(s.center.label, c.S - 1, rm * 1.3, 2) : [];
    const th = vs + (L.length ? 6 + L.length * (c.S - 1) * 1.3 : 0), ty = cy - th / 2 + vs * 0.8;
    anim(lines(c.svg, cx, ty, [clean(s.center.value)], { size: vs, anchor: "middle", fill: V("deep"), weight: 600 }), "pop", 0.3);
    if (L.length) anim(lines(c.svg, cx, ty + vs * 0.2 + 6 + c.S, L, { size: c.S - 1, anchor: "middle", fill: V("muted") }), "", 0.5);
  }
  let ly = side ? (H - lgH) / 2 : Rr * 2 + 30;
  const lx = side ? cx + Rr + 60 : 0, lr = side ? lx + lgW : c.W;
  parts.forEach((p, i) => {
    const g = anim(grp(c.svg), "rise", 0.3 + i * 0.12), L = rows[i], mid = ly + rowH[i] / 2;
    el("rect", { x: lx, y: mid - 6, width: 12, height: 12, rx: 3, fill: color(p, i) }, g);
    lines(g, lx + 22, mid - (L.length - 1) * c.lh / 2 + c.S * 0.36, L, { size: c.S, lh: c.lh, fill: V("ink"), weight: p.highlight ? 700 : 500 });
    const pct = new Intl.NumberFormat(LANG, { maximumFractionDigits: p.value / tot < 0.1 ? 1 : 0 }).format(p.value / tot * 100) + "%";
    lines(g, lr, mid + c.S * 0.36, [pct], { size: c.S, anchor: "end", fill: V("deep"), weight: 700 });
    if (s.unit && s.unit !== "%") lines(g, lr - pct.length * c.S * CW - 12, mid + c.S * 0.36, [fmt(p.value, s.unit)], { size: c.S - 1, anchor: "end", fill: V("muted") });
    if (i < parts.length - 1) el("line", { x1: lx, x2: lr, y1: ly + rowH[i], y2: ly + rowH[i], class: "grid" }, g);
    ly += rowH[i];
  });
  return { h: H + 4 };
};

R.waterfall = (s, c) => {
  const items = [{ label: s.start.label, v: s.start.value, total: true }];
  let run = s.start.value;
  for (const st of s.steps) { items.push({ label: st.label, v: st.value, from: run }); run += st.value; }
  items.push({ label: s.end_label, v: run, total: true });
  const levels = [s.start.value]; let acc = s.start.value; for (const st of s.steps) { acc += st.value; levels.push(acc); }
  let lo = Math.min(0, ...levels), hi = Math.max(0, ...levels); if (hi === lo) hi = lo + 1;
  // con totali lontani dallo zero l'asse parte più in alto (segnato da un'interruzione), così le variazioni si vedono
  const mn = Math.min(...levels), cut = mn > 0 && mn > hi * 0.55;
  if (cut) lo = Math.max(0, mn - (hi - mn) * 1.4);
  const n = items.length, slot = c.W / n, bw = Math.min(slot * 0.62, 96), top = c.S + 16, ph = clamp(c.W * 0.3, 200, 320);
  const Y = v => top + (hi - v) / (hi - lo) * ph;
  let maxL = 1;
  items.forEach((it, i) => {
    const x = slot * i + (slot - bw) / 2;
    const a = it.total ? lo : it.from, b = it.total ? it.v : it.from + it.v;
    const ya = Y(Math.max(a, b)), yb = Y(Math.min(a, b));
    const fill = it.total ? V("deep") : it.v >= 0 ? V("ok") : V("bad");
    const rect = anim(el("rect", { x, y: ya, width: bw, height: Math.max(1.5, yb - ya), rx: Math.min(RAD, bw / 5), fill }, c.svg), "gy", i * 0.22);
    if (!it.total && it.v < 0) rect.style.transformOrigin = "50% 0";
    if (it.total && cut) anim(el("path", { d: `M${r1(x - 1)},${r1(yb - 14)} L${r1(x + bw + 1)},${r1(yb - 22)} L${r1(x + bw + 1)},${r1(yb - 16)} L${r1(x - 1)},${r1(yb - 8)} Z`, class: "brk" }, c.svg), "", i * 0.22 + 0.5);
    anim(lines(c.svg, x + bw / 2, ya - 8, [it.total ? fmt(it.v, s.unit) : signed(it.v, s.unit)], { size: c.S, anchor: "middle", fill: it.total ? V("deep") : it.v >= 0 ? V("ok") : V("bad"), weight: 700 }), "", i * 0.22 + 0.3);
    if (i < n - 1) {
      const lvl = Y(it.total ? it.v : it.from + it.v);
      anim(el("line", { x1: x + bw, x2: x + slot, y1: lvl, y2: lvl, class: "link" }, c.svg), "", i * 0.22 + 0.35);
    }
    const sz = n > 6 ? c.S - 1 : c.S, L = wrap(it.label, sz, slot - 8, 3); maxL = Math.max(maxL, L.length);
    lines(c.svg, x + bw / 2, top + ph + 12 + sz, L, { size: sz, anchor: "middle", fill: it.total ? V("deep") : V("ink"), weight: it.total ? 700 : 500 });
  });
  el("line", { x1: 0, x2: c.W, y1: Y(Math.max(lo, 0)), y2: Y(Math.max(lo, 0)), class: "axis" }, c.svg);
  return { h: top + ph + 18 + maxL * c.lh };
};

R.funnel = (s, c) => {
  const st = s.stages, max = Math.max(...st.map(x => x.value)) || 1;
  const lw = c.W >= 640 ? clamp(Math.max(...st.map(x => clean(x.label).length)) * c.S * CW + 10, 90, c.W * 0.26) : 0;
  const cw = c.W >= 640 ? 92 : 0, area = c.W - lw - cw - (lw ? 24 : 0), ax = lw + (lw ? 24 : 0);
  const bh = 46, gap = c.W >= 640 ? 18 : 40;
  let y = 0;
  st.forEach((x, i) => {
    const w = Math.max(area * 0.16, area * x.value / max), bx = ax + (area - w) / 2;
    if (!lw) lines(c.svg, c.W / 2, y + c.S, wrap(x.label, c.S, c.W, 1), { size: c.S, anchor: "middle", fill: V("ink"), weight: 600 });
    const by = lw ? y : y + c.S + 8;
    const fill = i === st.length - 1 ? V("deep") : `color-mix(in srgb, var(--accent) ${Math.round(100 - i * 45 / Math.max(1, st.length - 2))}%, var(--deep-2))`;
    const rect = anim(el("rect", { x: bx, y: by, width: w, height: bh, rx: RAD, fill }, c.svg), "gx", i * 0.16);
    rect.style.transformOrigin = "50% 50%";
    anim(lines(c.svg, bx + w / 2, by + bh / 2 + c.S * 0.4, [fmt(x.value, s.unit)], { size: c.S + 1, anchor: "middle", fill: "#fff", weight: 700 }), "", i * 0.16 + 0.4);
    if (lw) { const L = wrap(x.label, c.S, lw, 2); lines(c.svg, lw, by + bh / 2 - (L.length - 1) * c.lh / 2 + c.S * 0.36, L, { size: c.S, lh: c.lh, anchor: "end", fill: V("ink"), weight: 600 }); }
    if (i < st.length - 1) {
      const conv = st[i].value ? st[i + 1].value / st[i].value * 100 : 0;
      const t = "↓ " + new Intl.NumberFormat(LANG, { maximumFractionDigits: conv < 10 ? 1 : 0 }).format(conv) + "%";
      const ty = by + bh + gap / 2 + (c.S - 1) * 0.36 + (lw ? 0 : -c.S / 2 - 2);
      anim(lines(c.svg, cw ? c.W : ax + area / 2, ty, [t], { size: c.S - 1, anchor: cw ? "end" : "middle", fill: V("muted"), weight: 600 }), "", i * 0.16 + 0.5);
    }
    y = by + bh + gap;
  });
  return { h: y - gap + 4 };
};

R.progress = (s, c) => {
  const pctUnit = s.unit === "%", base = Math.max(...s.items.map(it => Math.max(it.value, it.target || 0))) * 1.1 || 1;
  const scale = s.items.map(it => it.max || (pctUnit ? 100 : it.target != null ? Math.max(it.value, it.target) * 1.15 : base));
  const two = c.W >= 900 && s.items.length >= 4, colW = two ? (c.W - 56) / 2 : c.W;
  let yCol = [0, 0];
  s.items.forEach((it, i) => {
    const col = two ? i % 2 : 0, x = col * (colW + 56), y = yCol[col], max = scale[i];
    const disp = it.display || fmt(it.value, s.unit), dw = clean(disp).length * (c.S + 4) * CW + 12;
    const L = wrap(it.label, c.S, colW - dw - 10, 2);
    const g = anim(grp(c.svg), "", i * 0.1);
    lines(g, x, y + c.S, L, { size: c.S, lh: c.lh, fill: V("ink"), weight: 600 });
    lines(g, x + colW, y + c.S + 3, [clean(disp)], { size: c.S + 4, anchor: "end", fill: V("deep"), weight: 700 });
    const ty = y + L.length * c.lh + 12, done = it.target != null && it.value >= it.target;
    el("rect", { x, y: ty, width: colW, height: 10, rx: 5, class: "track-r" }, c.svg);
    anim(el("rect", { x, y: ty, width: clamp(it.value / max, 0, 1) * colW, height: 10, rx: 5, fill: done ? V("ok") : V("accent") }, c.svg), "gx", 0.2 + i * 0.12);
    let h = ty + 10 - y;
    if (it.target != null) {
      const tx = x + clamp(it.target / max, 0, 1) * colW;
      anim(el("line", { x1: tx, x2: tx, y1: ty - 5, y2: ty + 15, class: "target" }, c.svg), "", 0.6 + i * 0.12);
      anim(lines(c.svg, tx, ty + 18 + c.S - 2, ["▲ " + fmt(it.target, s.unit)], { size: c.S - 2, anchor: tx > x + colW - 60 ? "end" : "middle", fill: V("muted") }), "", 0.7 + i * 0.12);
      h += 8 + c.S;
    }
    yCol[col] = y + h + 28;
  });
  return { h: Math.max(...yCol) - 24 };
};

R.matrix = (s, c) => {
  const yl = s.y_axis || {}, xl = s.x_axis || {};
  const x0 = 34, x1 = c.W - 4, top = 6, ph = clamp(c.W * 0.5, 280, 480), y1 = top + ph;
  const X = v => x0 + v / 100 * (x1 - x0), Y = v => y1 - v / 100 * ph, mx = (x0 + x1) / 2, my = top + ph / 2;
  // il quadrante in evidenza è quello che contiene più elementi evidenziati
  const qOf = it => (it.y >= 50 ? 0 : 2) + (it.x > 50 ? 1 : 0), hq = s.items.filter(it => it.highlight).map(qOf);
  const hot = hq.length ? [0, 1, 2, 3].sort((a, b) => hq.filter(q => q === b).length - hq.filter(q => q === a).length)[0] : -1;
  [[x0, top], [mx, top], [x0, my], [mx, my]].forEach(([qx, qy], i) =>
    el("rect", { x: qx, y: qy, width: mx - x0, height: ph / 2, class: i === hot ? "q hot" : "q" }, c.svg));
  el("line", { x1: mx, x2: mx, y1: top, y2: y1, class: "grid dash" }, c.svg);
  el("line", { x1: x0, x2: x1, y1: my, y2: my, class: "grid dash" }, c.svg);
  const placed = [], qs = c.S - 2;
  if (s.quadrants) s.quadrants.forEach((q, i) => {
    const Q = wrap(q, qs, (x1 - x0) / 2 - 28, 2), qw = Math.max(...Q.map(l => l.length)) * qs * CW * 1.1, qh = Q.length * qs * 1.3;
    const qx = i % 2 ? x1 - 14 : x0 + 14, qy = i < 2 ? top + 14 + qs : y1 - 14 - (Q.length - 1) * qs * 1.3;
    lines(c.svg, qx, qy, Q, { size: qs, anchor: i % 2 ? "end" : "start", cls: "qlab" + (i === hot ? " hot" : "") });
    placed.push({ x: i % 2 ? qx - qw : qx, y: qy - qs, w: qw, h: qh });
  });
  el("line", { x1: x0, x2: x1, y1, y2: y1, class: "axis" }, c.svg); arrow(c.svg, x1, y1, 0);
  el("line", { x1: x0, x2: x0, y1, y2: top, class: "axis" }, c.svg); arrow(c.svg, x0, top, -Math.PI / 2);
  const by = y1 + 12 + c.S - 1;
  if (xl.low) lines(c.svg, x0, by, [clean(xl.low)], { size: c.S - 1, fill: V("muted") });
  if (xl.high) lines(c.svg, x1, by, [clean(xl.high)], { size: c.S - 1, anchor: "end", fill: V("muted") });
  if (xl.label) lines(c.svg, mx, by, [clean(xl.label)], { size: c.S - 1, anchor: "middle", fill: V("deep"), weight: 600 });
  const rot = (t, y, a, o) => { const e = lines(c.svg, 0, 0, [clean(t)], Object.assign({ size: c.S - 1, anchor: a }, o)); e.setAttribute("transform", `translate(18 ${r1(y)}) rotate(-90)`); };
  if (yl.low) rot(yl.low, y1, "start", { fill: V("muted") });
  if (yl.high) rot(yl.high, top, "end", { fill: V("muted") });
  if (yl.label) rot(yl.label, my, "middle", { fill: V("deep"), weight: 600 });
  const fs = c.S - 1, flh = fs * 1.3;
  s.items.forEach(it => placed.push({ x: X(it.x) - 10, y: Y(it.y) - 10, w: 20, h: 20 }));
  const hit = b => placed.some(p => b.x < p.x + p.w && p.x < b.x + b.w && b.y < p.y + p.h && p.y < b.y + b.h);
  s.items.forEach((it, i) => {
    const cx = X(it.x), cy = Y(it.y), L = wrap(it.label, fs, c.W < 600 ? 120 : 170, 2);
    const tw = Math.max(...L.map(l => l.length)) * fs * CW * 1.08, th = L.length * flh;
    const fits = r => r ? cx + 14 + tw < x1 - 2 : cx - 14 - tw > x0 + 2;
    const box = (r, y) => ({ x: r ? cx + 13 : cx - 13 - tw, y, w: tw, h: th });
    let right = it.x < 60 ? fits(true) || !fits(false) : !fits(false) && fits(true);
    let ly = cy - th / 2;
    if (hit(box(right, ly)) && !hit(box(!right, ly)) && fits(!right)) right = !right;
    for (let t = 0, base = ly; t < 8 && hit(box(right, ly)); t++) ly = base + (t % 2 ? -1 : 1) * Math.ceil((t + 1) / 2) * (flh * 0.9);
    placed.push(box(right, ly));
    const g = anim(grp(c.svg, "mi" + (it.highlight ? " hl" : "")), "pop", 0.2 + i * 0.1);
    el("circle", { cx, cy, r: it.highlight ? 9 : 7, class: "dot" }, g);
    lines(g, cx + (right ? 14 : -14), ly + fs * 0.95, L, { size: fs, lh: flh, anchor: right ? "start" : "end", cls: "mlab" });
  });
  return { h: by + 6 };
};

/* ================= schemi ================= */
R.flow = (s, c) => {
  const N = s.nodes, n = N.length, idx = {};
  N.forEach((d, i) => { idx[d.id] = i; });
  const ed = s.edges.map(e => ({ a: idx[e.from], b: idx[e.to], label: e.label })).filter(e => e.a != null && e.b != null && e.a !== e.b);
  const out = N.map(() => []); ed.forEach((e, k) => out[e.a].push(k));
  const st = new Array(n).fill(0);
  const dfs = u => { st[u] = 1; for (const k of out[u]) { const v = ed[k].b; if (st[v] === 1) ed[k].back = true; else if (!st[v]) dfs(v); } st[u] = 2; };
  N.forEach((d, i) => { if (d.kind === "start" && !st[i]) dfs(i); });
  N.forEach((_, i) => { if (!st[i]) dfs(i); });
  const rank = new Array(n).fill(0);
  for (let it = 0; it < n; it++) for (const e of ed) if (!e.back && rank[e.b] < rank[e.a] + 1) rank[e.b] = rank[e.a] + 1;
  const RK = Math.max(...rank) + 1, cols = Array.from({ length: RK }, () => []);
  // i collegamenti che saltano colonne passano da nodi fittizi, così non attraversano altri nodi
  const items = N.map((_, i) => ({ rank: rank[i], pred: [] }));
  ed.forEach((e, k) => {
    if (e.back) return;
    let prev = e.a; e.chain = [e.a];
    for (let r = rank[e.a] + 1; r < rank[e.b]; r++) { items.push({ rank: r, pred: [prev], dummy: k }); prev = items.length - 1; e.chain.push(prev); }
    items[e.b].pred.push(prev); e.chain.push(e.b);
  });
  items.forEach((it, j) => cols[it.rank].push(j));
  const pos = new Array(items.length).fill(0);
  const bary = j => { const ps = items[j].pred; return ps.length ? ps.reduce((x, p) => x + pos[p], 0) / ps.length : 0; };
  cols.forEach((col, r) => { if (r) col.sort((a, b) => bary(a) - bary(b)); col.forEach((j, k) => { pos[j] = k - (col.length - 1) / 2; }); });
  const hasBack = ed.some(e => e.back);
  const horiz = s.direction === "right" || (s.direction !== "down" && c.W / RK >= 150);
  const box = new Array(items.length), DH = 18;
  let H;
  if (horiz) {
    const gap = clamp(c.W / RK * 0.24, 36, 70), nw = Math.min(240, (c.W - gap * (RK - 1)) / RK);
    const M = items.map((it, j) => it.dummy != null ? { h: DH } : measure(N[j], nw, c, N[j].kind));
    const colH = cols.map(col => col.reduce((a, j) => a + M[j].h, 0) + 28 * (col.length - 1));
    const inner = Math.max(...colH), x0 = (c.W - (nw * RK + gap * (RK - 1))) / 2;
    cols.forEach((col, r) => { let y = 6 + (inner - colH[r]) / 2; col.forEach(j => { box[j] = { x: x0 + r * (nw + gap), y, w: nw, h: M[j].h, m: M[j] }; y += M[j].h + 28; }); });
    H = 6 + inner + (hasBack ? 64 : 8);
  } else {
    const side = hasBack ? 46 : 0;
    const rowW = cols.map(col => {
      const k = col.filter(j => items[j].dummy == null).length, dum = col.length - k;
      return Math.min(280, (c.W - side - dum * 52 - 22 * (k - 1)) / Math.max(1, k));
    });
    const M = items.map((it, j) => it.dummy != null ? { h: DH } : measure(N[j], rowW[it.rank], c, N[j].kind));
    let y = 6;
    cols.forEach((col, r) => {
      const real = col.filter(j => items[j].dummy == null), rowH = Math.max(DH, ...real.map(j => M[j].h));
      const ws = col.map(j => items[j].dummy != null ? 30 : rowW[r]), tw = ws.reduce((a, b) => a + b, 0) + (col.length - 1) * 22;
      let x = (c.W - side - tw) / 2;
      col.forEach((j, q) => { box[j] = { x, y: y + (rowH - M[j].h) / 2, w: ws[q], h: M[j].h, m: M[j] }; x += ws[q] + 22; });
      y += rowH + 52;
    });
    H = y - 52 + 8;
  }
  const lower = Math.max(...box.map(b => b.y + b.h));
  const eg = grp(c.svg, "edges"), paths = [];
  let backK = 0;
  ed.forEach((e, k) => {
    const A = box[e.a], B = box[e.b];
    let d, mid, ang;
    if (!e.back && e.chain.length > 2) {
      const pts = e.chain.map(j => box[j]);
      d = ""; mid = null;
      for (let q = 0; q < pts.length - 1; q++) {
        const P = pts[q], Q = pts[q + 1];
        const cv = horiz ? curve(P.x + P.w, P.y + P.h / 2, Q.x, Q.y + Q.h / 2) : curve(P.x + P.w / 2, P.y + P.h, Q.x + Q.w / 2, Q.y, true);
        d += q ? cv.d.replace(/^M[^C]+/, horiz ? ` L${r1(P.x + P.w)},${r1(P.y + P.h / 2)} ` : ` L${r1(P.x + P.w / 2)},${r1(P.y + P.h)} `) : cv.d;
        ang = cv.ang;
        if (q === 1) mid = horiz ? [P.x + P.w / 2, P.y + P.h / 2] : [P.x + P.w / 2, P.y + P.h / 2];
      }
    } else if (e.back) {
      backK++;
      if (horiz) {
        const yb = lower + 26 + backK * 12, ax = A.x + A.w / 2, bx = B.x + B.w / 2;
        d = `M${r1(ax)},${r1(A.y + A.h)} C${r1(ax)},${r1(yb)} ${r1(bx)},${r1(yb)} ${r1(bx)},${r1(B.y + B.h)}`;
        mid = [(ax + bx) / 2, A.y + A.h + (yb - A.y - A.h) * 0.75 + 0]; ang = -Math.PI / 2;
      } else {
        const xr = c.W - 10 - backK * 8, ay = A.y + A.h / 2, by = B.y + B.h / 2;
        d = `M${r1(A.x + A.w)},${r1(ay)} C${r1(xr)},${r1(ay)} ${r1(xr)},${r1(by)} ${r1(B.x + B.w)},${r1(by)}`;
        mid = [A.x + A.w + (xr - A.x - A.w) * 0.75, (ay + by) / 2]; ang = Math.PI;
      }
    } else {
      const cv = horiz ? curve(A.x + A.w, A.y + A.h / 2, B.x, B.y + B.h / 2) : curve(A.x + A.w / 2, A.y + A.h, B.x + B.w / 2, B.y, true);
      d = cv.d; mid = cv.mid; ang = cv.ang;
    }
    const end = d.match(/(-?[\d.]+),(-?[\d.]+)$/);
    const p = el("path", { d, class: e.back ? "edge back" : "edge", pathLength: e.back ? null : 1 }, eg);
    anim(p, e.back ? "" : "draw", rank[e.a] * 0.32 + 0.25, 0.6);
    anim(arrow(eg, +end[1], +end[2], ang), "", rank[e.a] * 0.32 + 0.7);
    if (e.label) anim(chip(eg, mid[0], mid[1], e.label, c, "middle"), "", rank[e.a] * 0.32 + 0.7);
    paths[k] = p;
  });
  const ng = N.map((d, i) => drawNode(c.svg, d, box[i], box[i].m, c, rank[i] * 0.32, d.kind));
  return {
    h: H, steps: RK, ms: 1500,
    step(i) {
      ng.forEach((g, j) => g.classList.toggle("on", rank[j] === i));
      ed.forEach((e, k) => { if (rank[e.a] === i) travel(c, paths[k], 1100); });
    },
  };
};

R.swimlane = (s, c) => {
  const L = s.lanes, S = s.steps, n = S.length, m = L.length, box = [];
  const horiz = (c.W - 150) / n >= 118;
  const lg = grp(c.svg, "lanes");
  let H;
  if (horiz) {
    const hw = clamp(Math.max(...L.map(t => clean(t).length)) * (c.S - 1) * CW + 30, 96, Math.min(210, c.W * 0.2));
    const cw = (c.W - hw) / n, gap = clamp(cw * 0.24, 24, 46), nw = cw - gap;
    const M = S.map(d => measure(d, nw, c));
    const laneH = L.map((_, l) => Math.max(82, ...S.map((d, i) => d.lane === l ? M[i].h + 30 : 0)));
    const ly = []; let y = 0;
    L.forEach((t, l) => {
      ly[l] = y;
      el("rect", { x: 0, y, width: c.W, height: laneH[l], class: l % 2 ? "lane" : "lane alt" }, lg);
      const T = wrap(t, c.S - 1, hw - 30, 3);
      lines(lg, 16, y + laneH[l] / 2 - (T.length - 1) * (c.S - 1) * 0.65 + (c.S - 1) * 0.36, T, { size: c.S - 1, cls: "lnl" });
      y += laneH[l];
    });
    el("line", { x1: hw - 1, x2: hw - 1, y1: 0, y2: y, class: "grid" }, lg);
    ly.slice(1).forEach(v => el("line", { x1: 0, x2: c.W, y1: v, y2: v, class: "grid" }, lg));
    S.forEach((d, i) => { box[i] = { x: hw + i * cw + gap / 2, y: ly[d.lane] + (laneH[d.lane] - M[i].h) / 2, w: nw, h: M[i].h, m: M[i] }; });
    H = y;
  } else if (c.W / m < 150) {
    // schermo stretto: un passaggio per riga, il ruolo scritto sopra e rientrato per corsia
    const ind = Math.min(22, (c.W * 0.22) / Math.max(1, m - 1)), nw = c.W - ind * (m - 1);
    let y = 0;
    const M = S.map(d => measure(d, nw, c));
    S.forEach((d, i) => {
      const x = d.lane * ind;
      lines(lg, x + 2, y + c.S - 2, [clean(L[d.lane]).toUpperCase()], { size: c.S - 3, cls: "lnl", fill: SERIES[d.lane % SERIES.length] });
      y += c.S + 4;
      box[i] = { x, y, w: nw, h: M[i].h, m: M[i] };
      y += M[i].h + 26;
    });
    H = y - 20;
  } else {
    const cw = c.W / m, nw = cw - 14, hh = Math.max(...L.map(t => wrap(t, c.S - 1, nw, 2).length)) * (c.S - 1) * 1.3 + 22;
    const M = S.map(d => measure(d, nw, c));
    let y = hh + 8;
    S.forEach((d, i) => { box[i] = { x: d.lane * cw + 7, y, w: nw, h: M[i].h, m: M[i] }; y += M[i].h + 30; });
    H = y - 22;
    L.forEach((t, l) => {
      el("rect", { x: l * cw, y: 0, width: cw, height: H, class: l % 2 ? "lane" : "lane alt" }, lg);
      lines(lg, l * cw + cw / 2, 14 + c.S - 1, wrap(t, c.S - 1, nw, 2), { size: c.S - 1, anchor: "middle", cls: "lnl" });
    });
  }
  const eg = grp(c.svg, "edges"), paths = [];
  for (let i = 0; i < n - 1; i++) {
    const A = box[i], B = box[i + 1];
    const cv = horiz ? curve(A.x + A.w, A.y + A.h / 2, B.x, B.y + B.h / 2) : curve(A.x + A.w / 2, A.y + A.h, B.x + B.w / 2, B.y, true);
    paths[i] = anim(el("path", { d: cv.d, class: "edge", pathLength: 1 }, eg), "draw", i * 0.18 + 0.2, 0.5);
    const end = cv.d.match(/(-?[\d.]+),(-?[\d.]+)$/);
    anim(arrow(eg, +end[1], +end[2], cv.ang), "", i * 0.18 + 0.6);
  }
  const ng = S.map((d, i) => drawNode(c.svg, d, box[i], box[i].m, c, i * 0.18, "step"));
  return {
    h: H, steps: n, ms: 1400,
    step(i) { ng.forEach((g, j) => g.classList.toggle("on", j === i)); if (i < n - 1) travel(c, paths[i], 1000); },
  };
};

R.cycle = (s, c) => {
  const st = s.steps, n = st.length, nodes = [], paths = [];
  if (c.W < 620) {
    const x = 44; let y = 10;
    if (s.center) {
      const C = wrap(s.center, c.S + 2, c.W - 8, 2);
      anim(lines(c.svg, 0, c.S + 4, C, { size: c.S + 2, fill: V("deep"), weight: 600 }), "", 0);
      y += C.length * (c.S + 2) * 1.3 + 14;
    }
    const rows = st.map(d => ({ L: wrap(d.label, c.S, c.W - x - 40, 2), N: d.note ? wrap(d.note, c.S - 2, c.W - x - 40, 2) : [] }));
    const ys = rows.map(r => { const h = Math.max(48, r.L.length * c.lh + (r.N.length ? 4 + r.N.length * (c.S - 2) * 1.3 : 0) + 12); const cy = y + h / 2; y += h + 18; return { cy, h }; });
    rows.forEach((r, i) => {
      const g = grp(c.svg, "nd k-cyc"), gi = anim(grp(g), "pop", i * 0.18), cy = ys[i].cy;
      el("circle", { cx: x, cy, r: 18, class: "nb" }, gi);
      lines(gi, x, cy + c.S * 0.36, [String(i + 1)], { size: c.S, anchor: "middle", cls: "num" });
      const th = r.L.length * c.lh + (r.N.length ? 4 + r.N.length * (c.S - 2) * 1.3 : 0);
      lines(gi, x + 32, cy - th / 2 + c.S * 0.95, r.L, { size: c.S, lh: c.lh, cls: "lb" });
      if (r.N.length) lines(gi, x + 32, cy - th / 2 + c.S * 0.95 + r.L.length * c.lh + 4, r.N, { size: c.S - 2, cls: "nt" });
      nodes.push(g);
      const nx = (i + 1) % n, ny = ys[nx].cy;
      const d = nx ? `M${x},${r1(cy + 20)} L${x},${r1(ny - 20)}` : `M${x - 18},${r1(cy)} C${x - 44},${r1(cy)} ${x - 44},${r1(ny)} ${x - 18},${r1(ny)}`;
      paths.push(anim(el("path", { d, class: "edge", pathLength: 1 }, c.svg), "draw", i * 0.18 + 0.2, 0.5));
      anim(nx ? arrow(c.svg, x, ny - 20, Math.PI / 2) : arrow(c.svg, x - 18, ny, 0), "", i * 0.18 + 0.6);
    });
    return { h: y - 8, steps: n, ms: 1500, step(i) { nodes.forEach((g, j) => g.classList.toggle("on", j === i)); travel(c, paths[i], 1000); } };
  }
  const lw = clamp(c.W * 0.2, 130, 220), Rr = clamp(Math.min(c.W / 2 - lw - 60, 200), 110, 200), nr = 21;
  const ang = i => -Math.PI / 2 + i * 2 * Math.PI / n;
  const blocks = st.map(d => { const L = wrap(d.label, c.S, lw, 2), N = d.note ? wrap(d.note, c.S - 2, lw, 2) : []; return { L, N, h: L.length * c.lh + (N.length ? 4 + N.length * (c.S - 2) * 1.3 : 0) }; });
  const topSp = Math.max(30, ...blocks.map((b, i) => Math.sin(ang(i)) < -0.7 ? b.h + nr + 16 : 0));
  const botSp = Math.max(30, ...blocks.map((b, i) => Math.sin(ang(i)) > 0.7 ? b.h + nr + 16 : 0));
  const cx = c.W / 2, cy = topSp + Rr;
  el("circle", { cx, cy, r: Rr, class: "ring" }, c.svg);
  if (s.center) {
    const L = wrap(s.center, c.S + 3, Rr * 1.15, 3);
    anim(lines(c.svg, cx, cy - (L.length - 1) * (c.S + 3) * 0.65 + (c.S + 3) * 0.36, L, { size: c.S + 3, anchor: "middle", fill: V("deep"), weight: 600 }), "pop", 0.2);
  }
  const da = (nr + 7) / Rr;
  for (let i = 0; i < n; i++) {
    const a1 = ang(i) + da, a2 = ang(i + 1) - da;
    const p1 = [cx + Rr * Math.cos(a1), cy + Rr * Math.sin(a1)], p2 = [cx + Rr * Math.cos(a2), cy + Rr * Math.sin(a2)];
    paths.push(anim(el("path", { d: `M${r1(p1[0])},${r1(p1[1])} A${r1(Rr)},${r1(Rr)} 0 0 1 ${r1(p2[0])},${r1(p2[1])}`, class: "edge", pathLength: 1 }, c.svg), "draw", i * 0.2 + 0.25, 0.5));
    anim(arrow(c.svg, p2[0], p2[1], a2 + Math.PI / 2), "", i * 0.2 + 0.65);
  }
  st.forEach((d, i) => {
    const a = ang(i), x = cx + Rr * Math.cos(a), y = cy + Rr * Math.sin(a), b = blocks[i];
    const g = grp(c.svg, "nd k-cyc"), gi = anim(grp(g), "pop", i * 0.2);
    el("circle", { cx: x, cy: y, r: nr, class: "nb" }, gi);
    lines(gi, x, y + c.S * 0.36, [String(i + 1)], { size: c.S, anchor: "middle", cls: "num" });
    const ca = Math.cos(a), sa = Math.sin(a);
    let tx, ty, anchor;
    if (sa < -0.7) { tx = x; anchor = "middle"; ty = y - nr - 12 - b.h + c.S * 0.95; }
    else if (sa > 0.7) { tx = x; anchor = "middle"; ty = y + nr + 12 + c.S * 0.95; }
    else { anchor = ca > 0 ? "start" : "end"; tx = x + (ca > 0 ? 1 : -1) * (nr + 14); ty = y - b.h / 2 + c.S * 0.95; }
    lines(gi, tx, ty, b.L, { size: c.S, lh: c.lh, anchor, cls: "lb" });
    if (b.N.length) lines(gi, tx, ty + b.L.length * c.lh + 4, b.N, { size: c.S - 2, anchor, cls: "nt" });
    nodes.push(g);
  });
  return { h: cy + Rr + botSp, steps: n, ms: 1500, step(i) { nodes.forEach((g, j) => g.classList.toggle("on", j === i)); travel(c, paths[i], 1000); } };
};

R.tree = (s, c) => {
  const flat = [];
  const walk = (nd, depth, parent) => { const me = { nd, depth, parent, kids: [] }; flat.push(me); if (parent) parent.kids.push(me); (nd.children || []).forEach(ch => walk(ch, depth + 1, me)); return me; };
  const root = walk(s.root, 0, null);
  const leaves = flat.filter(f => !f.kids.length).length, depthMax = Math.max(...flat.map(f => f.depth));
  const kind = f => f.depth === 0 ? "start" : "step";
  if (c.W / leaves >= 118) {
    const slot = c.W / leaves, nw = Math.min(220, slot - 14);
    flat.forEach(f => { f.w = f.depth === 0 ? Math.min(320, c.W * 0.4) : nw; f.m = measure(f.nd, f.w, c); });
    const rowH = []; for (let d = 0; d <= depthMax; d++) rowH[d] = Math.max(...flat.filter(f => f.depth === d).map(f => f.m.h));
    const rowY = []; let y = 4; for (let d = 0; d <= depthMax; d++) { rowY[d] = y; y += rowH[d] + 54; }
    let li = 0;
    const place = f => { if (!f.kids.length) f.cx = (li++ + 0.5) * slot; else { f.kids.forEach(place); f.cx = (f.kids[0].cx + f.kids[f.kids.length - 1].cx) / 2; } };
    place(root);
    flat.forEach(f => { f.b = { x: f.cx - f.w / 2, y: rowY[f.depth] + (rowH[f.depth] - f.m.h) / 2, w: f.w, h: f.m.h }; });
    const eg = grp(c.svg, "edges");
    flat.forEach(f => {
      if (!f.parent) return;
      const P = f.parent.b, ym = rowY[f.depth] - 27;
      anim(el("path", { d: `M${r1(P.x + P.w / 2)},${r1(P.y + P.h)} V${r1(ym)} H${r1(f.cx)} V${r1(f.b.y)}`, class: "edge", pathLength: 1 }, eg), "draw", f.depth * 0.3 - 0.1, 0.5);
    });
    flat.forEach(f => drawNode(c.svg, f.nd, f.b, f.m, c, f.depth * 0.3, kind(f)).classList.add("d" + f.depth));
    return { h: y - 54 + 4 };
  }
  let y = 4;
  const eg = grp(c.svg, "edges");
  flat.forEach(f => {
    const x = f.depth * 26; f.m = measure(f.nd, Math.min(c.W - x, 520), c);
    f.b = { x, y, w: Math.min(c.W - x, 520), h: f.m.h }; y += f.m.h + 10;
  });
  flat.forEach(f => {
    if (!f.parent) return;
    const P = f.parent.b, px = P.x + 13, cy = f.b.y + f.b.h / 2;
    anim(el("path", { d: `M${r1(px)},${r1(P.y + P.h)} V${r1(cy)} H${r1(f.b.x)}`, class: "edge", pathLength: 1 }, eg), "draw", f.depth * 0.25, 0.5);
  });
  flat.forEach(f => drawNode(c.svg, f.nd, f.b, f.m, c, f.depth * 0.25, kind(f)).classList.add("d" + f.depth));
  return { h: y - 6 };
};

R.venn = (s, c) => {
  const n = s.sets.length, cols = [V("accent"), V("deep-2"), V("deep")];
  let r, centers;
  if (n === 2) { r = clamp(Math.min(c.W / 3.3, 200), 88, 200); centers = [[-r * 0.56, 0], [r * 0.56, 0]]; }
  else { r = clamp(Math.min(c.W / 3.5, 170), 84, 170); const d = r * 0.64; centers = [-150, -30, 90].map(a => [d * Math.cos(a * Math.PI / 180), d * Math.sin(a * Math.PI / 180)]); }
  const minY = Math.min(...centers.map(p => p[1])) - r, maxY = Math.max(...centers.map(p => p[1])) + r;
  const cx = c.W / 2, cy = -minY + 8;
  s.sets.forEach((st, i) => {
    const [dx, dy] = centers[i], g = anim(grp(c.svg), "pop", i * 0.2);
    el("circle", { cx: cx + dx, cy: cy + dy, r, fill: cols[i], "fill-opacity": 0.16, stroke: cols[i], "stroke-width": 2 }, g);
    const len = Math.hypot(dx, dy) || 1, ox = dx / len, oy = dy / len, k = n === 2 ? r * 0.5 : r * 0.55;
    const tx = cx + dx + ox * k, tyc = cy + dy + oy * k * (n === 2 ? 0 : 1);
    const L = wrap(st.label, c.S + 1, r * 0.8, 3), N = st.note ? wrap(st.note, c.S - 2, r * 0.8, 3) : [];
    const th = L.length * (c.S + 1) * 1.3 + (N.length ? 4 + N.length * (c.S - 2) * 1.3 : 0), ty = tyc - th / 2 + (c.S + 1) * 0.95;
    anim(lines(c.svg, tx, ty, L, { size: c.S + 1, anchor: "middle", fill: V("deep"), weight: 700 }), "", 0.5 + i * 0.2);
    if (N.length) anim(lines(c.svg, tx, ty + L.length * (c.S + 1) * 1.3 + 4, N, { size: c.S - 2, anchor: "middle", fill: V("muted") }), "", 0.6 + i * 0.2);
  });
  if (s.overlap) {
    const mx = cx + centers.reduce((a, p) => a + p[0], 0) / n, my = cy + centers.reduce((a, p) => a + p[1], 0) / n;
    const L = wrap(s.overlap, c.S, n === 2 ? r * 0.7 : r * 0.62, 3);
    const g = anim(grp(c.svg, "ovl"), "pop", 0.9);
    lines(g, mx, my - (L.length - 1) * c.lh / 2 + c.S * 0.36, L, { size: c.S, lh: c.lh, anchor: "middle", fill: V("accent-700"), weight: 700 });
  }
  return { h: cy + maxY + 8 };
};

R.layers = (s, c) => {
  const ly = s.layers, n = ly.length;
  if (s.shape === "pyramid") {
    const side = c.W >= 760, PW = side ? Math.min(c.W * 0.52, 560) : c.W, lh = 70, gap = 5;
    const px = side ? 0 : 0, mid = px + PW / 2;
    ly.forEach((l, i) => {
      const t = 0.2 + 0.8 * i / n, b = 0.2 + 0.8 * (i + 1) / n, y = i * (lh + gap);
      const wt = PW * t, wb = PW * b;
      const g = anim(grp(c.svg), "rise", (n - 1 - i) * 0.14);
      const mixp = Math.round(100 - i * 70 / Math.max(1, n - 1));
      el("polygon", { points: `${r1(mid - wt / 2)},${r1(y)} ${r1(mid + wt / 2)},${r1(y)} ${r1(mid + wb / 2)},${r1(y + lh)} ${r1(mid - wb / 2)},${r1(y + lh)}`, fill: l.highlight ? V("accent") : `color-mix(in srgb, var(--accent) ${mixp}%, var(--deep))` }, g);
      const L = wrap(l.label, c.S, Math.max(wt, 90) * 0.86, 2);
      lines(g, mid, y + lh / 2 - (L.length - 1) * c.lh / 2 + c.S * 0.36, L, { size: c.S, lh: c.lh, anchor: "middle", fill: "#fff", weight: 700 });
      if (side) {
        const ex = mid + (wt + wb) / 4, tx = PW + 28, txt = [...(l.items || []), l.note].filter(Boolean).join(" · ");
        if (txt) {
          el("line", { x1: ex + 6, x2: tx - 8, y1: y + lh / 2, y2: y + lh / 2, class: "link" }, g);
          const T = wrap(txt, c.S - 1, c.W - tx, 3);
          lines(g, tx, y + lh / 2 - (T.length - 1) * (c.S - 1) * 0.65 + (c.S - 1) * 0.36, T, { size: c.S - 1, fill: V("muted") });
        }
      }
    });
    return { h: n * (lh + gap) - gap + 2 };
  }
  const stack = c.W >= 640, lw = stack ? clamp(c.W * 0.28, 160, 300) : c.W - 36;
  let y = 0;
  ly.forEach((l, i) => {
    const L = wrap(l.label, c.S + 1, lw - 20, 2), N = l.note ? wrap(l.note, c.S - 2, lw - 20, 2) : [];
    const lhH = L.length * (c.S + 1) * 1.3 + (N.length ? 4 + N.length * (c.S - 2) * 1.3 : 0);
    const cx0 = stack ? lw + 18 : 22, cmax = c.W - 18, chH = c.S + 12;
    const chips = []; let x = cx0, row = 0;
    for (const it of l.items || []) {
      const w = clean(it).length * (c.S - 1) * CW + 22;
      if (x > cx0 && x + w > cmax) { x = cx0; row++; }
      chips.push({ t: clean(it), x, row, w }); x += w + 8;
    }
    const chipsH = chips.length ? (row + 1) * (chH + 8) - 8 : 0;
    const h = (stack ? Math.max(lhH, chipsH) : lhH + (chipsH ? 12 + chipsH : 0)) + 34;
    const g = anim(grp(c.svg, "ly" + (l.highlight ? " hl" : "")), "rise", (n - 1 - i) * 0.12);
    el("rect", { x: 0, y, width: c.W, height: h, rx: RAD, class: "lyb" }, g);
    el("rect", { x: 0, y, width: 5, height: h, class: "lyc" }, g);
    const ty = y + 17 + (stack ? (h - 34 - lhH) / 2 : 0) + (c.S + 1) * 0.95;
    lines(g, 22, ty, L, { size: c.S + 1, lh: (c.S + 1) * 1.3, cls: "lb" });
    if (N.length) lines(g, 22, ty + L.length * (c.S + 1) * 1.3 + 2, N, { size: c.S - 2, cls: "nt" });
    const cy0 = stack ? y + (h - chipsH) / 2 : y + 17 + lhH + 12;
    for (const ch of chips) {
      const cy = cy0 + ch.row * (chH + 8);
      el("rect", { x: ch.x, y: cy, width: ch.w, height: chH, rx: chH / 2, class: "lychip" }, g);
      lines(g, ch.x + ch.w / 2, cy + chH / 2 + (c.S - 1) * 0.36, [ch.t], { size: c.S - 1, anchor: "middle", cls: "lyct" });
    }
    y += h + 10;
  });
  return { h: y - 10 };
};

R.gantt = (s, c) => {
  const P = s.periods, T = s.tasks, np = P.length, wide = c.W >= 600;
  const groups = [...new Set(T.map(t => t.group).filter(Boolean))];
  const lw = wide ? clamp(Math.max(...T.map(t => clean(t.label).length)) * c.S * CW + 16, 100, c.W * 0.3) : 0;
  const gx = lw, gw = c.W - lw, cw = gw / np;
  let y = 0;
  if (groups.length > 1) y = legend(c, groups.map((g, i) => [g, SERIES[i % SERIES.length]]), 0) + 12;
  const hy = y, hh = c.S + 14, plen = Math.max(...P.map(p => clean(p).length)) * (c.S - 2) * CW + 8;
  const every = Math.max(1, Math.ceil(plen / cw));
  P.forEach((p, i) => {
    el("line", { x1: gx + i * cw, x2: gx + i * cw, y1: hy, y2: hy + 10000, class: "grid gcol" }, c.svg);
    if (i % every === 0) lines(c.svg, gx + i * cw + cw * every / 2, hy + c.S, [clean(p)], { size: c.S - 2, anchor: "middle", fill: V("muted"), weight: 600 });
  });
  y = hy + hh;
  el("line", { x1: gx, x2: c.W, y1: y - 4, y2: y - 4, class: "axis" }, c.svg);
  const rowH = wide ? 40 : 30 + c.lh;
  const color = t => t.tone ? TONE[t.tone] : groups.length ? SERIES[groups.indexOf(t.group) % SERIES.length] || V("accent") : s.now != null ? (t.end < s.now ? V("deep-2") : t.start > s.now ? V("accent-300") : V("accent")) : V("accent");
  T.forEach((t, i) => {
    const by = y + (wide ? rowH / 2 : c.lh + 14), x = gx + t.start * cw + 3, w = (t.end - t.start + 1) * cw - 6;
    if (wide) { const L = wrap(t.label, c.S, lw - 16, 1); lines(c.svg, 0, by + c.S * 0.36, L, { size: c.S, fill: V("ink"), weight: 500 }); }
    else lines(c.svg, Math.min(x, c.W - 120), y + c.S + 4, wrap(t.label, c.S - 1, c.W, 1), { size: c.S - 1, fill: V("ink"), weight: 600 });
    if (t.milestone) {
      const mx = gx + (t.start + 0.5) * cw;
      anim(el("polygon", { points: `${r1(mx)},${r1(by - 10)} ${r1(mx + 10)},${r1(by)} ${r1(mx)},${r1(by + 10)} ${r1(mx - 10)},${r1(by)}`, fill: t.tone ? TONE[t.tone] : V("deep") }, c.svg), "pop", 0.3 + i * 0.08 + t.start / np * 0.6);
    } else anim(el("rect", { x, y: by - 9, width: Math.max(6, w), height: 18, rx: 9, fill: color(t) }, c.svg), "gx", 0.1 + i * 0.08 + t.start / np * 0.6);
    y += rowH;
  });
  c.svg.querySelectorAll(".gcol").forEach(l => l.setAttribute("y2", r1(y)));
  if (s.now != null) {
    const nx = gx + (s.now + 0.5) * cw;
    anim(el("line", { x1: nx, x2: nx, y1: hy + hh - 4, y2: y, class: "mark now" }, c.svg), "", 1.2);
    anim(el("circle", { cx: nx, cy: hy + hh - 4, r: 5, fill: V("accent") }, c.svg), "pop", 1.2);
  }
  return { h: y + 4 };
};

R.radial = (s, c) => {
  const nd = s.nodes, n = nd.length, narrow = c.W < 620;
  const satW = narrow ? Math.min(140, c.W * 0.4) : clamp(c.W * 0.19, 130, 210);
  const M = nd.map(d => measure(d, satW, c)), sh = Math.max(...M.map(m => m.h));
  const rc = clamp(c.W * 0.075, 50, 76);
  const rx = Math.max(c.W / 2 - satW / 2 - 6, rc + satW / 2 + 24), ry = narrow ? 190 : clamp(c.W * 0.17, 140, 190);
  const cx = c.W / 2, cy = ry + sh / 2 + 6;
  const ang = i => -Math.PI / 2 + i * 2 * Math.PI / n;
  const eg = grp(c.svg, "edges"), paths = [], back = [], sats = [];
  nd.forEach((d, i) => {
    const a = ang(i), sx = cx + rx * Math.cos(a), sy = cy + ry * Math.sin(a), m = M[i];
    const dx = sx - cx, dy = sy - cy, len = Math.hypot(dx, dy) || 1;
    const t = Math.min((satW / 2 + 4) / (Math.abs(dx) || 1e-6), (m.h / 2 + 4) / (Math.abs(dy) || 1e-6), 1);
    const ex = sx - dx * t, ey = sy - dy * t, bx = cx + dx / len * (rc + 4), by = cy + dy / len * (rc + 4);
    const dash = s.links === "none";
    const p = anim(el("path", { d: `M${r1(bx)},${r1(by)} L${r1(ex)},${r1(ey)}`, class: dash ? "edge back" : "edge", pathLength: dash ? null : 1 }, eg), dash ? "" : "draw", 0.3 + i * 0.1, 0.5);
    paths.push(p);
    const la = Math.atan2(dy, dx);
    if (s.links === "out" || s.links === "both") anim(arrow(eg, ex, ey, la), "", 0.7 + i * 0.1);
    if (s.links === "in" || s.links === "both") anim(arrow(eg, bx, by, la + Math.PI), "", 0.7 + i * 0.1);
    back.push(el("path", { d: `M${r1(ex)},${r1(ey)} L${r1(bx)},${r1(by)}`, fill: "none", stroke: "none" }, eg));
    sats.push(drawNode(c.svg, d, { x: sx - satW / 2, y: sy - m.h / 2, w: satW, h: m.h }, m, c, 0.4 + i * 0.1, "step"));
  });
  const hub = grp(c.svg, "nd k-hub"), hi = anim(grp(hub), "pop", 0);
  el("circle", { cx, cy, r: rc, class: "nb" }, hi);
  const L = wrap(s.center, c.S, rc * 1.6, 3);
  lines(hi, cx, cy - (L.length - 1) * c.lh / 2 + c.S * 0.36, L, { size: c.S, lh: c.lh, anchor: "middle", cls: "lb" });
  if (LIVE) el("circle", { cx, cy, r: rc, class: "u-pulse halo" }, c.svg);
  return {
    h: cy + ry + sh / 2 + 8, steps: s.links === "none" ? 0 : n, ms: 1200,
    step(i) {
      sats.forEach((g, j) => g.classList.toggle("on", j === i));
      if (s.links === "in") travel(c, back[i], 900);
      else { travel(c, paths[i], 900); if (s.links === "both") setTimeout(() => travel(c, back[i], 900), 600); }
    },
  };
};

/* ================= runtime ================= */
const MOUNTED = [];
function widthOf(host) {
  const cs = getComputedStyle(host);
  const w = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return Math.round(clamp(w > 0 ? w : 1000, 300, 1400));
}
function draw(v) {
  const W = widthOf(v.host);
  if (v.svg && Math.abs(W - v.W) < 24) return;
  v.W = W;
  const svg = el("svg", { class: "u-vis k-" + v.spec.kind, role: "img", "aria-label": v.spec.intent || "" });
  v.host.appendChild(svg);
  const S = W < 560 ? 12.5 : 14;
  const ctx = { svg, W, S, lh: S * 1.3 };
  let out;
  try { out = v.render(v.spec, ctx) || {}; } catch (e) { console.error("unfold visual", v.spec.kind, e); svg.remove(); return; }
  ctx.fx = grp(svg, "fx");
  const h = Math.ceil(out.h || 300);
  svg.setAttribute("viewBox", `0 0 ${W} ${h}`);
  svg.style.aspectRatio = `${W} / ${h}`;
  if (v.svg) v.svg.remove();
  v.svg = svg; v.steps = out.steps || 0; v.step = out.step; v.ms = out.ms || 1500;
  if (v.played || SHOT || OFF) svg.classList.add("play");
}
function mountCustom(host) {
  const svg = host.querySelector("svg"); if (!svg) return;
  svg.classList.add("u-vis", "k-custom");
  svg.setAttribute("role", "img");
  if (!svg.getAttribute("preserveAspectRatio")) svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  const groups = {};
  svg.querySelectorAll("[data-step]").forEach(e => {
    const k = +e.getAttribute("data-step");
    (groups[k] = groups[k] || []).push(e);
    anim(e, "rise", (k - 1) * 0.35);
  });
  svg.querySelectorAll(".u-draw").forEach((e, i) => { if (!e.getAttribute("pathLength")) e.setAttribute("pathLength", "1"); anim(e, "draw", 0.2 + i * 0.12, 0.9); });
  const n = +(host.dataset.steps || 0), keys = Object.keys(groups).map(Number).sort((a, b) => a - b).slice(0, n || 0);
  const v = { host, svg, spec: { kind: "custom" }, steps: keys.length, ms: 1600, custom: true,
    step(i) { keys.forEach((k, j) => groups[k].forEach(e => e.classList.toggle("on", j === i))); } };
  if (SHOT || OFF) svg.classList.add("play");
  MOUNTED.push(v);
}
function mount(host) {
  if (host.dataset.visual === "custom") return mountCustom(host);
  let spec;
  try { spec = JSON.parse(host.querySelector("script[type='application/json']").textContent); } catch (e) { return; }
  const render = R[spec.kind]; if (!render) return;
  const v = { host, spec, render, W: 0, i: -1, timer: null };
  draw(v);
  MOUNTED.push(v);
}
function tick(v) {
  if (!v.steps || !v.step) return;
  v.i = (v.i + 1) % v.steps;
  v.step(v.i);
  v.host.dispatchEvent(new CustomEvent("unfold:step", { detail: { index: v.i } }));
}
function play(v, on) {
  if (on && !v.played) { v.played = true; requestAnimationFrame(() => v.svg && v.svg.classList.add("play")); }
  clearTimeout(v.timer); clearInterval(v.timer); v.timer = null;
  if (on && LIVE && v.steps) v.timer = setTimeout(() => { tick(v); v.timer = setInterval(() => tick(v), v.ms); }, v.warm ? 300 : 1900);
  if (on) v.warm = true;
}
function start() {
  const css = getComputedStyle(ROOT);
  RAD = clamp(parseFloat(css.getPropertyValue("--radius")) || 6, 3, 14);
  document.querySelectorAll("[data-visual]:not([data-mounted])").forEach(h => { h.dataset.mounted = "1"; mount(h); });
  if (!SHOT && !OFF) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      const v = MOUNTED.find(x => x.host === e.target); if (v) play(v, e.isIntersecting);
    }), { threshold: 0.2 });
    MOUNTED.forEach(v => io.observe(v.host));
  }
  if (window.ResizeObserver) {
    let t = null;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => MOUNTED.forEach(v => { if (!v.custom) draw(v); }), 160); });
    MOUNTED.forEach(v => { if (!v.custom) ro.observe(v.host); });
  }
  document.querySelectorAll("[data-sync]:not([data-synced])").forEach(list => {
    const host = document.getElementById(list.dataset.sync); if (!host) return;
    list.dataset.synced = "1";
    host.addEventListener("unfold:step", e => [...list.children].forEach((c, i) => c.classList.toggle("on", i === e.detail.index)));
  });
}
window.UnfoldVisuals = { start, kinds: R };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
