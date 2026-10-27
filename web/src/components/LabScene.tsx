"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryParam } from "@/lib/browser";

/* Colori del sito passati al motore di scene */
const THEME = {
  colors: {
    accent: "#F26A1B", accent2: "#2F5D9E", deep: "#10233F", ink: "#1F2328", muted: "#5F6B76",
    surface: "#EEF2F7", bg: "#FFFFFF", ok: "#1DA75A", warn: "#E8A317", bad: "#D9452B",
  },
};

declare global {
  interface Window { UNFOLD_MANUAL?: boolean; Unfold?: { start: () => void; templates: Record<string, unknown> } }
}

function load(src: string): Promise<void> {
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
  if (existing) return existing.dataset.ready ? Promise.resolve() : new Promise((r) => existing.addEventListener("load", () => r()));
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => { s.dataset.ready = "1"; resolve(); };
    s.onerror = reject;
    document.body.appendChild(s);
  });
}

/* Un passaggio per zona della scena, nello stesso ordine */
const STEPS = [
  {
    title: "Carichi i tuoi file",
    text: "Trascini quello che hai già: una presentazione, un PDF, un documento Word, degli appunti o anche solo un testo incollato. Il Lettore apre ogni file, ne estrae contenuti, numeri, nomi e citazioni, e capisce come è organizzato: quali sono i temi, le fasi, i risultati. Nessuna informazione viene inventata: tutto quello che vedrai nella dashboard viene dai tuoi materiali.",
  },
  {
    title: "Il Ricercatore cerca ispirazione",
    text: "Se ci indichi siti che ti piacciono o carichi qualche screenshot, il Ricercatore li studia come farebbe un art director: spazi, tipografia, contrasti, atmosfera. Da questi esempi ricava le regole di stile da seguire, senza copiare marchi o contenuti di altri. Se non hai riferimenti, parte da uno stile pulito e professionale pensato per presentare a un pubblico esigente.",
  },
  {
    title: "Il Designer applica il tuo brand",
    text: "Logo, colori, font e template aziendale diventano un tema coerente per ogni pagina: colore principale per i numeri e le evidenze, colore scuro per i titoli, sfondi alternati per dare ritmo. Se carichi il font del tuo marchio lo incorpora nel file, così la dashboard si vede identica su qualsiasi computer. Il risultato è riconoscibile come tuo al primo sguardo.",
  },
  {
    title: "Il Regista scrive la storia",
    text: "Le slide diventano un racconto: prima il perché, poi il contesto, l'idea, come funziona, i risultati e i prossimi passi. Il Regista accorcia i testi, mette in evidenza i numeri che contano e, per ogni processo descritto nei tuoi file, sceglie l'animazione che lo spiega meglio: una catena di montaggio, un ciclo, un coordinatore con più agenti, un magazzino condiviso.",
  },
  {
    title: "Il Revisore controlla a schermo",
    text: "Prima di consegnarti il file, il Revisore apre la dashboard e la guarda sezione per sezione, come la vedrà il tuo pubblico. Se un titolo va a capo male, un'etichetta si sovrappone, una sezione è vuota o c'è troppo testo, torna indietro e corregge. Il controllo si ripete finché la pagina non è pulita e leggibile anche su uno schermo grande.",
  },
  {
    title: "Scarichi dashboard.html",
    text: "Ricevi un unico file HTML con dentro tutto: testi, animazioni, font, logo e colori. Non serve installare nulla né essere online: lo mandi per mail o lo carichi dove vuoi, e chi lo apre vede la dashboard perfetta, con le animazioni che partono mentre scorre. Puoi rigenerarla quando vuoi con indicazioni diverse, per un altro pubblico o un'altra lingua.",
  },
];

/* accende le zone della scena fino al passaggio "upto" (-1 = tutta la fabbrica) */
function focus(upto: number) {
  const host = document.getElementById("lab");
  if (!host) return;
  host.dataset.upto = String(upto);
  host.dispatchEvent(new CustomEvent("unfold:focus", { detail: { upto } }));
}

export default function LabScene() {
  const [scrolled, setActive] = useState(-1);
  const forced = useQueryParam("labstep");          // ?labstep=N blocca il passaggio N (screenshot di verifica)
  const debug = forced != null;
  const active = debug ? Number(forced) : scrolled;
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    window.UNFOLD_MANUAL = true;
    let alive = true;
    load("/engine/scenes.js").then(() => load("/lab.js")).then(() => {
      if (!alive) return;
      window.Unfold?.start();
      focus(Number(document.getElementById("lab")?.dataset.upto ?? -1));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // il passaggio attivo è la card più vicina al centro dello schermo
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const items = list.current ? [...list.current.children] as HTMLElement[] : [];
      const mid = innerHeight / 2;
      let best = -1, dist = Infinity;
      items.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - mid);
        if (r.top < innerHeight * 0.72 && r.bottom > innerHeight * 0.2 && d < dist) { dist = d; best = i; }
      });
      setActive(best);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(measure); };
    addEventListener("scroll", onScroll, { passive: true });
    measure();
    return () => { removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => { focus(active); }, [active]);

  return (
    <div className={`labx${debug ? " debug" : ""}`}>
      <script id="unfold-theme" type="application/json" dangerouslySetInnerHTML={{ __html: JSON.stringify(THEME) }} />
      <div className="labx-stage">
        <div id="lab" data-scene>
          <script type="application/json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ template: "lab", alt: "Il laboratorio di Unfold: cinque agenti trasformano i tuoi file in una dashboard", max_scale: 2 }) }} />
        </div>
      </div>
      <ol className="labx-steps" ref={list}>
        {STEPS.map((s, i) => (
          <li key={s.title} className={active === i ? "on" : ""}>
            <span className="n">{String(i + 1).padStart(2, "0")}</span>
            <h4>{s.title}</h4>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
