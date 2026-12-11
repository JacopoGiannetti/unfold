"use client";

import { useEffect, useState } from "react";
import Live from "@/components/Live";
import { demoUrl, listPresets, type Preset } from "@/lib/api";

/* Lo stesso contenuto negli stili pronti: l'anteprima è il motore vero, non un'immagine. */
export default function StyleSwitch() {
  const [items, setItems] = useState<Preset[]>([]);
  const [on, setOn] = useState("executive");
  useEffect(() => { listPresets().then((r) => { setItems(r.items); setOn(r.default); }).catch(() => {}); }, []);
  return (
    <div className="styles-grid">
      <div>
        <div className="style-list">
          {items.map((p) => (
            <button key={p.id} type="button" className="style-btn" aria-pressed={on === p.id} onClick={() => setOn(p.id)}>
              <span className="sw" aria-hidden="true"><i style={{ background: p.colors.accent }} /><i style={{ background: p.colors.deep }} /></span>
              <b>{p.name}</b>
              <span>{p.text}</span>
            </button>
          ))}
        </div>
        <p className="kit"><b>Or your own.</b> Upload your logo and PowerPoint template once: colours and fonts are read from the file and saved as a brand kit.</p>
      </div>
      <Live key={on} src={demoUrl({ product: "motion", preset: on }, true)} title="Style preview" width={1920} height={1080} />
    </div>
  );
}
