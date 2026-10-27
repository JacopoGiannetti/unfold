/* Unfold page runtime: comparsa delle sezioni, contatori, navigazione e barra di avanzamento. */
(function () {
"use strict";
const SHOT = new URLSearchParams(location.search).get("shot");
const OFF = document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;

const io = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
}), { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
document.querySelectorAll(".reveal, .timeline").forEach(n => (SHOT || OFF) ? n.classList.add("in") : io.observe(n));

document.querySelectorAll("[data-count]").forEach((n, i) => {
  const raw = n.dataset.count, to = parseFloat(raw.replace(",", ".")), dec = (raw.split(/[.,]/)[1] || "").length;
  const fmt = v => v.toFixed(dec).replace(".", raw.includes(",") ? "," : ".");
  if (isNaN(to) || SHOT || OFF) { n.textContent = raw; return; }
  const t0 = performance.now() + 500 + i * 120, D = 1600;
  const step = now => { const u = Math.max(0, Math.min(1, (now - t0) / D)); n.textContent = fmt(to * (1 - Math.pow(1 - u, 4))); if (u < 1) requestAnimationFrame(step); };
  n.textContent = fmt(0); requestAnimationFrame(step);
});

const nav = document.querySelector(".nav"), bar = document.querySelector(".progress");
const links = [...document.querySelectorAll(".nav a.l")], secs = links.map(a => document.querySelector(a.getAttribute("href")));
function onScroll() {
  const y = scrollY, h = document.documentElement.scrollHeight - innerHeight;
  if (bar) bar.style.transform = `scaleX(${h > 0 ? y / h : 0})`;
  if (nav) nav.classList.toggle("solid", y > 40);
  let cur = -1; secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top < innerHeight * 0.4) cur = i; });
  links.forEach((a, i) => a.classList.toggle("on", i === cur));
}
addEventListener("scroll", onScroll, { passive: true }); onScroll();

/* ?shot=<id> mostra una sola sezione (usato dal controllo visivo automatico) */
if (SHOT) {
  document.documentElement.classList.add("shot");
  if (SHOT !== "1") { document.querySelectorAll("body > section, body > header.hero").forEach(s => { if (s.id !== SHOT) s.style.display = "none"; }); if (nav) nav.style.display = "none"; }
}
})();
