// Brief: an emergency room. Patients arrive, the triage nurse gives each one a colour code;
// red goes straight to the doctor, green waits its turn. Steps: Arrivo · Triage · Codice rosso · Attesa.

// --- scenery: one ground plate, four floor zones that read left to right like the process
U.ground(-30, -60, 560, 330);
U.zone(-10, 150, 100, 100, { label: "Ingresso", style: "dashed" });
U.zone(100, 150, 120, 100, { label: "Triage" });
U.zone(240, 150, 270, 100, { label: "Attesa", style: "dashed" });
U.zone(240, -40, 270, 170, { label: "Visita", style: "solid" });
U.building(80, 20, { kind: "hospital", w: 130, d: 80, floors: 3, sign: "Pronto soccorso" });
U.tree(-10, 60); U.tree(-14, 110, { size: 0.8 }); U.bush(30, 130);
U.desk(160, 182, { w: 44 });
const nurse = U.person(160, 160, { role: "nurse", pose: "laptop" });
U.bed(330, 10); U.bed(430, 10, { color: "okS" });
const doctor = U.person(372, 52, { role: "doctor", pose: "clipboard" });
const chairs = [0, 1, 2, 3].map(i => { const x = 300 + i * 44; U.ent(x, 228, 0, g => { U.box(g, -11, -12, 11, 22, 3, 16, "grey"); U.box(g, -11, -9, 0, 22, 18, 11, "grey"); }, { bias: -1 }); return x; });
// people already waiting, so the room never looks empty
const waiting = chairs.slice(1).map((x, i) => U.person(x, 228, { pose: "sit", still: true, look: i + 5 }));
waiting.forEach((p, i) => U.badge(chairs[i + 1], 228, 62, "clock", { color: U.c.ok, r: 7 }));

// --- two featured patients whose journey IS the story
const RED = U.c.bad, GREEN = U.c.ok;
const pathA = U.route([[0, 205], [130, 205], [230, 205], [230, 90], [330, 60]]);
const pathB = U.route([[0, 205], [100, 205], [175, 215], [270, 230], [300, 228]]);
const pathB2 = U.route([[300, 228], [300, 140], [430, 60]]);
const A = U.person(0, 205, { look: 1, shirt: U.c.accent2 }), B = U.person(0, 205, { look: 2, shirt: U.c.accent });
const codeA = U.badge(0, 0, 0, "plus", { color: RED, r: 8 }).hide(), codeB = U.badge(0, 0, 0, "check", { color: GREEN, r: 8 }).hide();
const say = U.bubble(160, 160, 0, "", { color: U.c.accent });
const wait = U.counter(500, 160, 30, { value: 0, suffix: " min", label: "attesa codice verde", w: 132, icon: "clock", color: GREEN });
const fast = U.label(330, 60, 30, "Subito in visita", { bg: RED, icon: "bolt" }).hide();
const ringT = U.ring(160, 182, { r: 30 }), ringV = U.ring(350, 40, { r: 46, color: RED });

// walk a person along a route between two moments of the step, with easing
const walk = (p, R, u) => { const k = U.ease.inOut(U.clamp(u)); U.follow(p, R, R.L * k); p.walk(u > 0 && u < 1); };

U.steps([3.5, 3.5, 3.5, 4.5], (i, u) => {
  ringT.show(i === 1); ringV.show(i === 2);
  nurse.glow(i === 1); doctor.glow(i === 2);
  if (i === 0) { // arrival: A leads, B follows
    A.show(); B.show(); codeA.hide(); codeB.hide(); fast.hide(); say.hide(); wait.set(0, true);
    walk(A, pathA, U.seg(u, 0, 1) * 130 / pathA.L); walk(B, pathB, U.seg(u, 0.25, 1) * 100 / pathB.L);
  } else if (i === 1) { // triage: the nurse speaks, codes pop above the heads
    say.say(u < 0.5 ? "Codice rosso" : "Codice verde").at(160, 160, 0);
    if (u > 0.2 && codeA.hidden) codeA.pop(); if (u > 0.6 && codeB.hidden) codeB.pop();
    A.walk(false); B.walk(false);
  } else if (i === 2) { // red goes straight in
    say.hide();
    walk(A, pathA, (130 + U.seg(u, 0, 0.8) * (pathA.L - 130)) / pathA.L);
    walk(B, pathB, (100 + U.seg(u, 0.1, 0.9) * (pathB.L - 100)) / pathB.L);
    if (u > 0.8) fast.show();
  } else { // green waits, then is called
    fast.hide(); A.walk(false);
    if (u < 0.6) { wait.set(Math.round(U.seg(u, 0, 0.6) * 40)); B.walk(false); }
    else walk(B, pathB2, U.seg(u, 0.6, 1));
    if (u > 0.95) { A.hide(); B.hide(); codeA.hide(); codeB.hide(); }
  }
  codeA.at(A.x, A.y, 66); codeB.at(B.x, B.y, 66);
});
U.poster = 5.5;
