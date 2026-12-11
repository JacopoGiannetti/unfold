"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MIN = 6, MAX = 100, REST = 46;

/* La mossa-firma: una slide di elenchi puntati che si apre come un foglio; sotto c'è la stessa
 * cosa detta con un'animazione vera, generata dal motore. Si trascina, o si usano le frecce. */
export default function Fold({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(MAX);
  const [drag, setDrag] = useState(false);
  const [scale, setScale] = useState(0.5);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1920));
    ro.observe(el);
    // la prima apertura la fa la pagina, così si capisce cosa c'è sotto; poi tocca a chi guarda
    const t = setTimeout(() => setX(REST), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, []);

  const at = useCallback((clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    setX(Math.max(MIN, Math.min(MAX, ((clientX - r.left) / r.width) * 100)));
  }, []);

  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(true); setTouched(true);
  };
  const move = (e: React.PointerEvent<HTMLButtonElement>) => { if (drag) at(e.clientX); };
  const up = () => setDrag(false);
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 12 : 4;
    if (e.key === "ArrowLeft") setX((v) => Math.max(MIN, v - step));
    else if (e.key === "ArrowRight") setX((v) => Math.min(MAX, v + step));
    else if (e.key === "Home") setX(MIN);
    else if (e.key === "End") setX(MAX);
    else return;
    e.preventDefault(); setTouched(true);
  };

  return (
    <div className="fold-box">
      <div ref={box} className={`fold${drag ? " drag" : ""}`} style={{ ["--x" as string]: `${x}%` }}>
        <div className="fold-after">
          <iframe title="The same slide as an animation" src={src} style={{ transform: `scale(${scale})` }} loading="eager" />
        </div>
        <div className="fold-before" aria-hidden="true">
          <div className="slide">
            <b>Triage process – Emergency room</b>
            <ul>
              <li>The patient arrives and registers at the entrance</li>
              <li>The triage nurse assigns a colour code</li>
              <li>Red codes go straight to the medical exam</li>
              <li>Green codes wait for their turn in the waiting room</li>
            </ul>
            <small><span>Clinical management</span><span>14</span></small>
          </div>
        </div>
        <div className="fold-flap" aria-hidden="true" />
        <button
          type="button" className="fold-grip" role="slider" aria-label="Open the slide" aria-orientation="horizontal"
          aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={Math.round(x)} aria-valuetext={`Slide ${Math.round(x)}% visible`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l-5 6 5 6M15 6l5 6-5 6" /></svg>
        </button>
      </div>
      <p className="fold-hint">{touched ? "The slide on the left. What Unfold makes of it on the right." : "Drag the edge: the slide opens."}</p>
    </div>
  );
}
