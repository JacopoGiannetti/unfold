/* Scena "laboratorio" del sito Unfold.
 * Pochi elementi, grandi e ben distanziati; una zona per passaggio. La pagina accende le zone
 * man mano che si scorre (evento "unfold:focus" con detail.upto, -1 = tutto acceso). */
(function () {
"use strict";
const K = window.Unfold.kit;
const { P, r1, el, grp, txt, box, poly, belt, person, robot, bubble, crate, check, gate, route, stream, theme, tint } = K;
const BIG = 1.9;          // scala di persone e robot
const BD = 54, BH = 30;   // larghezza e altezza dei nastri

/* disegna qualcosa ingrandito attorno al suo punto di appoggio */
function big(layer, x, y, z, draw, s = BIG) {
  const [a, b] = P(x, y, z), g = grp(layer);
  g.setAttribute("transform", `translate(${r1(a)},${r1(b)}) scale(${s}) translate(${r1(-a)},${r1(-b)})`);
  draw(g);
  return g;
}
function docCard(g, kind, color) {
  el("rect", { x: -14, y: -36, width: 28, height: 35, rx: 3, fill: "#fff", stroke: "#C9D2DC", "stroke-width": 1.2 }, g);
  el("rect", { x: -14, y: -36, width: 28, height: 10, rx: 3, fill: color }, g);
  txt(g, 0, -28.2, kind, { "text-anchor": "middle", "font-size": 7.5, "font-weight": 700, fill: "#fff" });
  [-20, -14, -8].forEach(yy => el("rect", { x: -9, y: yy, width: 18, height: 2.4, rx: 1.2, fill: "#C9D2DC" }, g));
}

window.Unfold.templates.lab = (sc) => {
  const th = theme(), c = th.c, svg = sc.svg;
  const L = { area: grp(svg), back: grp(svg), belt: grp(svg), items: grp(svg), front: grp(svg), top: grp(svg) };
  const Z = 6, zones = [...Array(Z)].map(() => ({}));
  for (const k of Object.keys(L)) zones.forEach(z => { z[k] = grp(L[k], "u-zone"); });
  const strip = (z, a, b) => belt(z.belt, a, b, 0, { d: BD, h: BH });

  /* 1 · i tuoi file entrano, il Lettore li legge */
  const z0 = zones[0];
  poly(z0.area, [[-170, -130, 0], [250, -130, 0], [250, 120, 0], [-170, 120, 0]], { fill: "none", stroke: c.warn, "stroke-width": 4, class: "u-ants", "stroke-linejoin": "round", opacity: 0.8 });
  box(z0.back, -100, -44, 0, 80, 88, 84, th.pal.deep);
  poly(z0.back, [[-92, -36, 84.3], [-28, -36, 84.3], [-28, 36, 84.3], [-92, 36, 84.3]], { fill: c.accent });
  big(z0.front, -120, 92, 0, g => person(g, -120, 92, 0, { pose: "laptop" }));
  big(z0.back, 130, -96, 0, g => robot(g, 130, -96, 0));
  const [ea, eb] = P(130, -96, 0), [b1a, b1b] = P(112, 0, BH + 4), [b2a, b2b] = P(148, 0, BH + 4);
  const beam = el("polygon", { points: `${r1(ea + 7)},${r1(eb - 70)} ${r1(b1a)},${r1(b1b)} ${r1(b2a)},${r1(b2b)}`, fill: c.accent, opacity: 0 }, z0.back);
  strip(z0, [0, 0], [235, 0]);

  /* 2 · il Ricercatore raccoglie esempi dal web */
  const z1 = zones[1];
  const screens = grp(z1.back, "u-float");
  [250, 316, 382].forEach((x, k) => {
    const col = [c.accent, c.accent2, c.ok][k];
    box(screens, x, -352, 60, 54, 6, 72, th.pal.deep);
    const f = -346;
    poly(screens, [[x + 3, f, 63], [x + 51, f, 63], [x + 51, f, 129], [x + 3, f, 129]], { fill: "#fff" });
    poly(screens, [[x + 3, f, 119], [x + 51, f, 119], [x + 51, f, 129], [x + 3, f, 129]], { fill: col });
    poly(screens, [[x + 9, f, 74], [x + 29, f, 74], [x + 29, f, 108], [x + 9, f, 108]], { fill: tint(col, 0.55) });
    [102, 92, 82].forEach(z => poly(screens, [[x + 33, f, z], [x + 45, f, z], [x + 45, f, z + 3], [x + 33, f, z + 3]], { fill: th.pal.grey[2] }));
  });
  big(z1.back, 320, -270, 0, g => robot(g, 320, -270, 0, { acc: c.accent2 }));
  const card = grp(z1.top);
  el("rect", { x: -18, y: -13, width: 36, height: 25, rx: 3, fill: "#fff", stroke: th.pal.grey[1] }, card);
  el("rect", { x: -18, y: -13, width: 36, height: 6, rx: 3, fill: c.accent }, card);
  el("rect", { x: -12, y: -3, width: 14, height: 9, fill: tint(c.accent2, 0.5) }, card);
  el("rect", { x: 5, y: -3, width: 8, height: 2, fill: th.pal.grey[2] }, card);
  el("rect", { x: 5, y: 2, width: 8, height: 2, fill: th.pal.grey[2] }, card);
  card.style.opacity = 0;

  /* 3 · il Designer applica il brand */
  const z2 = zones[2];
  box(z2.back, 280, -190, 0, 76, 6, 112, th.pal.white);
  [c.accent, c.deep, c.accent2, c.ok, c.warn].forEach((col, k) => { const [a, b] = P(292 + k * 13, -184, 86); el("circle", { cx: r1(a), cy: r1(b), r: 6.5, fill: col, class: "u-pulse-soft" }, z2.back); });
  { const [a, b] = P(298, -184, 50); txt(z2.back, a, b, "Aa", { "font-size": 26, "font-weight": 600, fill: c.deep }); }
  big(z2.back, 400, -100, 0, g => robot(g, 400, -100, 0, { acc: c.accent }));
  strip(z2, [255, 0], [470, 0]);

  /* 4 · il Regista scrive la storia */
  const z3 = zones[3];
  strip(z3, [490, 0], [688, 0]);
  const G4 = gate(z3.belt, z3.front, [580, 0], "x", 0, BD, 116, th.pal.deep);
  big(z3.back, 530, -100, 0, g => robot(g, 530, -100, 0));

  /* 5 · il Revisore controlla */
  const z4 = zones[4];
  strip(z4, [688, -20], [688, -175]);
  const G5 = gate(z4.belt, z4.front, [688, -100], "y", 0, BD, 110);
  big(z4.front, 840, -50, 0, g => {
    robot(g, 840, -50, 0, { acc: c.ok });
    bubble(g, P(840, -50)[0] - 6, P(840, -50)[1] - 92, "ok!", { c: c.ok, delay: -0.8 });
  });

  /* 6 · esce dashboard.html */
  const z5 = zones[5];
  strip(z5, [688, -195], [688, -360]);
  const mx = 618, my = -420, mf = my + 24;
  box(z5.back, mx, my, 0, 140, 24, 190, th.pal.deep);
  const scr = [[mx + 10, mf, 18], [mx + 130, mf, 18], [mx + 130, mf, 178], [mx + 10, mf, 178]];
  poly(z5.back, scr, { fill: "#fff" });
  poly(z5.back, [[mx + 10, mf, 164], [mx + 130, mf, 164], [mx + 130, mf, 178], [mx + 10, mf, 178]], { fill: c.accent });
  [[146, 60], [134, 42]].forEach(([z, w]) => poly(z5.back, [[mx + 22, mf, z], [mx + 22 + w, mf, z], [mx + 22 + w, mf, z + 6], [mx + 22, mf, z + 6]], { fill: c.deep }));
  const bars = [0, 1, 2].map(k => poly(z5.back, [], { fill: [c.accent, c.accent2, tint(c.accent, 0.4)][k] }));
  const [ra, rb] = P(mx + 104, mf, 80);
  el("circle", { cx: r1(ra), cy: r1(rb), r: 20, fill: "none", stroke: th.pal.grey[1], "stroke-width": 6 }, z5.back);
  const ring = el("circle", { cx: r1(ra), cy: r1(rb), r: 20, fill: "none", stroke: c.accent, "stroke-width": 6, "stroke-dasharray": "126", "stroke-dashoffset": "126", transform: `rotate(-90 ${r1(ra)} ${r1(rb)})` }, z5.back);
  const glow = poly(z5.back, scr, { fill: c.accent, opacity: 0 });
  big(z5.front, 830, -290, 0, g => {
    person(g, 830, -290, 0, { pose: "point", shirt: c.deep });
    bubble(g, P(830, -290)[0] - 4, P(830, -290)[1] - 90, "wow!", { c: c.accent, delay: -2 });
  });

  // flusso: file → contenuti → brand → storia → verificato → schermo
  const KINDS = [["PDF", c.bad], ["PPT", c.warn], ["DOC", c.accent2], ["TXT", c.muted]];
  const top = BH;
  const zoneOf = q => q[1] < -0.5 ? (q[1] > -185 ? 4 : 5) : q[0] < 245 ? 0 : q[0] < 480 ? 2 : 3;
  const R = route([[-60, 0, 210], [-60, 0, 86], [-14, 0, top], [688, 0, top], [688, -350, top]]);
  const flow = stream(sc, L.items, {
    route: R, gap: 150, speed: 58, fade: 14,
    make(g, id) {
      const doc = big(g, 0, 0, 0, k => docCard(k, ...KINDS[id % 4]), 1.35);
      const base = crate(g, 32, th.pal.white);
      const s1 = grp(g); box(s1, -13, -13, 25.2, 26, 26, 4.5, th.pal.strong);
      const s2 = grp(g); box(s2, -13, -13, 30, 26, 26, 4.5, th.pal.deep);
      const done = crate(g, 32, th.pal.strong);
      const ok = check(g, 0, -48, 10);
      return { doc, base, s1, s2, done, ok };
    },
    update(it, s, q, t) {
      const p = it.parts, onB = q[1] < -0.5, x = onB ? 2000 : q[0], verified = onB && q[1] < -100;
      it.G.style.visibility = q[0] < -24 && q[2] < 86 ? "hidden" : "visible";   // dentro la tramoggia
      it.G.classList.toggle("u-dim", sc.upto >= 0 && zoneOf(q) > sc.upto);
      p.doc.style.display = x < 130 ? "" : "none";
      p.base.style.display = x >= 130 && !verified ? "" : "none";
      p.s1.style.display = x >= 400 && !verified ? "" : "none";
      p.s2.style.display = x >= 580 && !verified ? "" : "none";
      p.done.style.display = p.ok.style.display = verified ? "" : "none";
      return q[2] > top + 1 ? ` rotate(${r1(Math.sin(t * 4 + it.id) * 14)})` : "";
    },
  });

  // messa a fuoco: accende le zone fino a "upto"
  sc.upto = -1;
  sc.host.addEventListener("unfold:focus", e => {
    sc.upto = e.detail.upto;
    zones.forEach((z, i) => Object.values(z).forEach(g => g.classList.toggle("off", sc.upto >= 0 && i > sc.upto)));
  });

  sc.upd.push(t => {
    let near1 = false, g4 = false, g5 = false, arrive = 0;
    for (const it of flow) {
      if (!it.live) continue;
      const q = it.q, onB = q[1] < -0.5;
      if (!onB && Math.abs(q[0] - 130) < 24 && q[2] <= top + 1) near1 = true;
      if (!onB && Math.abs(q[0] - 580) < 18) g4 = true;
      if (onB && Math.abs(q[1] + 100) < 18) g5 = true;
      if (onB && q[1] < -300) arrive = Math.max(arrive, (-300 - q[1]) / 50);
    }
    beam.setAttribute("opacity", near1 ? 0.24 : 0);
    G4.lamp.setAttribute("fill", g4 ? c.accent : th.pal.grey[2]); G4.beam.setAttribute("opacity", g4 ? 0.34 : 0.1);
    G5.lamp.setAttribute("fill", g5 ? c.ok : th.pal.grey[2]); G5.beam.setAttribute("opacity", g5 ? 0.34 : 0.1);
    glow.setAttribute("opacity", r1(Math.min(1, arrive) * 0.18));
    // il Ricercatore manda un esempio al Designer ogni pochi secondi
    const T = 3.6, u = (t % T) / T, e = u < 0.65 ? u / 0.65 : 1, ee = e * e * (3 - 2 * e);
    const A = P(316, -346, 100), B = P(318, -184, 104);
    card.setAttribute("transform", `translate(${r1(A[0] + (B[0] - A[0]) * ee)},${r1(A[1] + (B[1] - A[1]) * ee - Math.sin(Math.PI * ee) * 70)}) scale(${r1(0.8 + 0.4 * Math.sin(Math.PI * ee))})`);
    card.style.opacity = u < 0.65 ? Math.min(1, u * 8) : Math.max(0, 1 - (u - 0.65) * 6);
    [0, 1, 2].forEach(i => {
      const h = 22 + (Math.sin(t * 1.3 + i * 1.7) * 0.5 + 0.5) * 50, x0 = mx + 24 + i * 20;
      bars[i].setAttribute("points", K.pts([[x0, mf, 36], [x0 + 14, mf, 36], [x0 + 14, mf, 36 + h], [x0, mf, 36 + h]]));
    });
    ring.setAttribute("stroke-dashoffset", r1(126 - (Math.sin(t * 0.8) * 0.5 + 0.5) * 96));
  });
};
})();
