"use client";

import type { Usage } from "@/lib/api";

const int = (n: number) => n.toLocaleString("it-IT");
const usd = (n: number) => `$${n.toLocaleString("it-IT", { minimumFractionDigits: n < 0.1 ? 3 : 2, maximumFractionDigits: n < 0.1 ? 3 : 2 })}`;

/* Etichetta con token usati e costo della generazione; il dettaglio compare al passaggio del mouse */
export default function UsageTag({ usage }: { usage?: Usage | null }) {
  if (!usage || !usage.calls) return null;
  const models = Object.keys(usage.by_model ?? {});
  return (
    <span className="usage" tabIndex={0}>
      <span className="pill cost"><b>{usd(usage.cost_usd)}</b>{int(usage.total_tokens)} token</span>
      <span className="usage-pop" role="tooltip">
        <span className="up-row head"><b>Consumo di questa dashboard</b></span>
        <span className="up-row"><span>Input</span><b>{int(usage.input_tokens)}</b></span>
        <span className="up-row"><span>Output (incluso ragionamento)</span><b>{int(usage.output_tokens)}</b></span>
        <span className="up-row"><span>Scritti in cache</span><b>{int(usage.cache_write_tokens)}</b></span>
        <span className="up-row"><span>Letti dalla cache</span><b>{int(usage.cache_read_tokens)}</b></span>
        <span className="up-row sep"><span>Chiamate al modello</span><b>{usage.calls}</b></span>
        <span className="up-row"><span>Costo stimato</span><b>{usd(usage.cost_usd)}</b></span>
        <span className="up-note">{models.length ? `Modello: ${models.join(", ")}. ` : ""}Prezzi di listino Anthropic{usage.cost_complete ? "" : " (un modello non ha un prezzo noto: costo parziale)"}.</span>
      </span>
    </span>
  );
}
