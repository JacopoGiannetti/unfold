/* Unfold scene frames: ogni scena animata gira in un iframe isolato (sandbox senza same-origin,
 * nessuna rete), così il codice generato non può toccare la pagina. Qui la pagina costruisce gli
 * iframe, ne regola l'altezza, li avvia quando sono visibili e sincronizza le card dei passi. */
(function () {
"use strict";
const kitNode = document.getElementById("unfold-iso");
if (!kitNode) return;
const KIT = JSON.parse(kitNode.textContent);
const FONTS = (document.getElementById("unfold-fonts") || {}).textContent || "";
const THEME = JSON.parse((document.getElementById("unfold-theme") || {}).textContent || "{}");
const PARAMS = new URLSearchParams(location.search);
const SHOT = PARAMS.has("shot"), EXPORT = PARAMS.has("export");
const STILL = document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
const FONT = getComputedStyle(document.documentElement).getPropertyValue("--font-text").trim() || "system-ui, sans-serif";
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:";
/* niente "<" + "script" o "<" + "!--" letterali qui: il parser HTML della pagina li interpreterebbe */
const LT = "<", OPEN = LT + "script>", CLOSE = LT + "/script>";
const CLOSE_RX = new RegExp(LT + "/(script)", "gi"), COMMENT_RX = new RegExp(LT + "!--", "g");
const safe = s => String(s).replace(CLOSE_RX, LT + "\\/$1").replace(COMMENT_RX, LT + "\\!--");
const frames = new Map();
const PAN = 560;

function doc(id, code, alt) {
  const cfg = { id, theme: THEME, shot: SHOT, still: STILL && !SHOT && !EXPORT, lang: document.documentElement.lang || "it", alt: alt || "" };
  if (EXPORT) { cfg.export = true; cfg.maxScale = 5; }
  return LT + "!doctype html>" + LT + "html>" + LT + "head>" + LT + "meta charset=\"utf-8\">" +
    LT + `meta http-equiv="Content-Security-Policy" content="${CSP}">` +
    LT + `style>${FONTS}\n:root{--font:${FONT}}\n${KIT.css}` + LT + "/style>" +
    OPEN + `window.UNFOLD_FRAME=${safe(JSON.stringify(cfg))};` + CLOSE +
    OPEN + safe(KIT.js) + CLOSE +
    LT + "/head>" + LT + "body>" + OPEN + `window.__unfoldRun(function(U){"use strict";\n${safe(code)}\n});` + CLOSE + LT + "/body>" + LT + "/html>";
}

function size(f) {
  const st = frames.get(f); if (!st || !st.w) return;
  const host = f.parentNode, W = host.clientWidth;
  /* sul telefono una scena larga non si rimpicciolisce sotto PAN px: si scorre in orizzontale */
  const pan = W < PAN && st.w > W * 1.15;
  const w = pan ? Math.min(PAN, st.w) : Math.min(W, st.w * (st.maxScale || 1.7));
  const cap = host.dataset.maxh ? parseFloat(host.dataset.maxh) : 0.82 * innerHeight;
  f.style.width = pan ? w + "px" : "";
  f.style.height = Math.round(Math.max(160, Math.min(cap, w * st.h / st.w))) + "px";
  if (pan !== host.classList.contains("pan")) {
    host.classList.toggle("pan", pan);
    if (pan) requestAnimationFrame(() => { host.scrollLeft = (host.scrollWidth - host.clientWidth) / 2; });
  }
}

function mount(host) {
  let spec; try { spec = JSON.parse(host.querySelector("script[type='application/json']").textContent); } catch (e) { return; }
  if (!spec.code) { host.closest(".scene-blk, .hero-art")?.classList.add("scene-empty"); return; }
  const f = document.createElement("iframe");
  f.setAttribute("sandbox", "allow-scripts");
  f.setAttribute("title", spec.alt || "Animazione");
  f.setAttribute("aria-label", spec.alt || "");
  f.setAttribute("scrolling", "no");
  f.className = "scene-frame";
  frames.set(f, { id: host.id, host });
  f.srcdoc = doc(host.id, spec.code, spec.alt);
  host.appendChild(f);
}

function post(f, m) { try { f.contentWindow.postMessage(Object.assign({ u: "host" }, m), "*"); } catch (e) { /* iframe non pronto */ } }

addEventListener("message", e => {
  const m = e.data || {}; if (m.u !== "scene") return;
  let f = null; for (const k of frames.keys()) if (k.contentWindow === e.source) f = k;
  if (!f) return;
  const st = frames.get(f);
  if (m.type === "size") { st.w = m.w; st.h = m.h; st.maxScale = m.maxScale; size(f); }
  if (m.type === "ready") { st.ready = true; f.classList.add("on"); if (st.visible || SHOT) post(f, { play: true }); }
  if (m.type === "step") { const list = document.querySelector(`[data-sync="${st.id}"]`); if (list) [...list.children].forEach((c, i) => c.classList.toggle("on", i === m.i)); }
  if (m.type === "error") { (window.__sceneErrors = window.__sceneErrors || []).push({ id: st.id, msg: m.msg }); console.error("[unfold scene " + st.id + "] " + m.msg); if (!st.ready) st.host.closest(".scene-blk, .hero-art")?.classList.add("scene-empty"); }
  if (m.type === "report") { (window.__sceneReports = window.__sceneReports || {})[st.id] = m; }
});

const io = new IntersectionObserver(es => es.forEach(e => {
  const st = frames.get(e.target); if (!st) return;
  st.visible = e.isIntersecting;
  if (st.ready) post(e.target, { play: e.isIntersecting });
}), { threshold: 0.08 });

document.querySelectorAll("[data-scene]").forEach(mount);
for (const f of frames.keys()) io.observe(f);
addEventListener("resize", () => { for (const f of frames.keys()) size(f); });

/* le card dei passi portano la scena al passo scelto */
document.querySelectorAll("[data-sync]").forEach(list => {
  const host = document.getElementById(list.dataset.sync); if (!host || !host.hasAttribute("data-scene")) return;
  [...list.children].forEach((card, i) => card.addEventListener("click", () => { const f = host.querySelector("iframe"); if (f) post(f, { goto: i }); }));
});

window.UnfoldFrames = { post: (id, m) => { for (const [f, st] of frames) if (st.id === id) post(f, m); }, list: () => [...frames.values()].map(s => s.id) };
})();
