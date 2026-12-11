// Brief: a wine estate sells through four channels (export 46%, restaurants 27%, wine shops 17%, cellar door 10%).
// Show the numbers as real objects: each channel is a loading bay whose stack of crates grows to its share,
// and a van leaves the export bay. No steps: a single build-up, then the loop restarts.

const data = [
  { name: "Export", v: 46, col: U.c.accent },
  { name: "Ristoranti", v: 27, col: U.c.accent2 },
  { name: "Enoteche", v: 17, col: U.c.deep },
  { name: "Cantina", v: 10, col: U.c.muted },
];
U.ground(-40, -40, 470, 250);
U.building(-120, 70, { kind: "barn", w: 80, d: 90, sign: "Cantina" });
U.road([[-60, 230], [520, 230]], { w: 36 });
const bays = data.map((d, i) => {
  const x = 30 + i * 100, y = 40;
  U.plate(x - 36, y - 36, 72, 72, { h: 6, pal: U.solid(d.col, true) });
  U.floorText(x - 30, y + 46, d.name, { size: 12, color: d.col });
  // one crate = 2 %, stacked 3 wide x 3 deep, grows with time
  const crates = [];
  for (let k = 0; k < Math.round(d.v / 2); k++) {
    const cx = x - 20 + (k % 3) * 20, cy = y - 20 + (Math.floor(k / 3) % 3) * 20, cz = Math.floor(k / 9) * 15;
    crates.push(U.crate(cx, cy, { z: cz, size: 18, pal: U.solid(d.col) }));
  }
  const cnt = U.counter(x, y, 60 + Math.ceil(d.v / 18) * 15, { suffix: " %", w: 70, float: true });
  return { d, crates, cnt, x, y };
});
const van = U.vehicle(30, 230, { kind: "van", color: U.c.accent, label: "EXPORT" });
const R = U.route([[30, 150], [30, 230], [560, 230]]);
const crown = U.label(30, 40, 150, "Il primo canale", { bg: U.c.accent, icon: "star" });

U.on(t => {
  const T = t % 12; // 0-6 build-up, 6-10 hold + van leaves, 10-12 fade out
  bays.forEach((b, i) => {
    const grow = U.ease.out(U.seg(T, 0.4 + i * 0.5, 4.5 + i * 0.5));
    const n = Math.round(grow * b.crates.length);
    b.crates.forEach((c, k) => { c.show(k < n); c.lift(k === n - 1 ? 6 * (1 - grow) : 0); });
    b.cnt.set(Math.round(grow * b.d.v));
    b.cnt.fade(T > 10.5 ? 1 - U.seg(T, 10.5, 11.6) : 1);
  });
  crown.show(T > 5 && T < 10.5);
  const go = U.seg(T, 6.5, 10.5);
  U.follow(van, R, R.L * U.ease.in(go)); van.show(go > 0 && go < 1);
});
U.poster = 7;
