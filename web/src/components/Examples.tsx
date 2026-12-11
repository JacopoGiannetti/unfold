"use client";

import { useState } from "react";
import Live from "@/components/Live";
import { demoUrl } from "@/lib/api";

type Example = { id: string; kind: "Motion" | "Reports"; title: string; from: string; took: string; q: Record<string, string> };

/* Risultati veri: generati dal prodotto durante le prove, con l'input e il tempo misurato, arrotondato. */
const ITEMS: Example[] = [
  { id: "incident", kind: "Motion", title: "How we respond when the banking app fails", from: "A process written in a few lines", took: "About 5 minutes", q: { product: "motion", scene: "incident", preset: "cinematic" } },
  { id: "restaurant", kind: "Motion", title: "How an app order reaches your door", from: "A process written in a few lines", took: "About 5 minutes", q: { product: "motion", scene: "restaurant", preset: "vivid" } },
  { id: "onboarding", kind: "Motion", title: "How a new hire becomes part of the team", from: "A process written in a few lines", took: "About 5 minutes", q: { product: "motion", scene: "onboarding", preset: "editorial" } },
  { id: "helpdesk", kind: "Motion", title: "The service desk routes every employee request", from: "A process written in a few lines", took: "About 8 seconds, fast mode", q: { product: "motion", scene: "helpdesk", preset: "executive" } },
  { id: "invoice-fast", kind: "Motion", title: "How a supplier invoice gets paid", from: "A process written in a few lines", took: "About 8 seconds, fast mode", q: { product: "motion", scene: "invoice-fast", preset: "technical" } },
  { id: "sales", kind: "Reports", title: "Sales by region, full year 2026", from: "One CSV file", took: "About 3 minutes", q: { report: "sales" } },
  { id: "marketing", kind: "Reports", title: "Aurora Clinics, marketing report H2 2026", from: "One Excel workbook", took: "About 5 minutes", q: { report: "marketing" } },
  { id: "support", kind: "Reports", title: "Customer support, Q3 2026 review", from: "A PowerPoint deck", took: "About 2 minutes", q: { report: "support" } },
];

export default function Examples() {
  const [on, setOn] = useState(ITEMS[0].id);
  const it = ITEMS.find((x) => x.id === on) ?? ITEMS[0];
  const motion = it.kind === "Motion";
  return (
    <div className="ex-grid">
      <div className="ex-list">
        {ITEMS.map((x) => (
          <button key={x.id} type="button" className="ex-btn" aria-pressed={on === x.id} onClick={() => setOn(x.id)}>
            <span className="ex-kind">{x.kind}</span>
            <b>{x.title}</b>
          </button>
        ))}
      </div>
      <div className="ex-view">
        <Live key={it.id} src={demoUrl(it.q, motion)} title={it.title} width={motion ? 1920 : 1440} height={motion ? 1080 : 810} />
        <div className="ex-meta">
          <dl>
            <div><dt>Started from</dt><dd>{it.from}</dd></div>
            <div><dt>Ready in</dt><dd>{it.took}</dd></div>
          </dl>
          <a className="link" href={demoUrl(it.q)} target="_blank" rel="noreferrer">Open it full screen</a>
        </div>
      </div>
    </div>
  );
}
