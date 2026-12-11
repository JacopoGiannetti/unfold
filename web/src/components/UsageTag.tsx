"use client";

import type { Usage } from "@/lib/api";

const int = (n: number) => n.toLocaleString("en-GB");
const usd = (n: number) => `$${n.toLocaleString("en-GB", { minimumFractionDigits: n < 0.1 ? 3 : 2, maximumFractionDigits: n < 0.1 ? 3 : 2 })}`;

/* Etichetta con token usati e costo della generazione; il dettaglio compare al passaggio del mouse */
export default function UsageTag({ usage }: { usage?: Usage | null }) {
  if (!usage || !usage.calls) return null;
  const models = Object.keys(usage.by_model ?? {});
  return (
    <span className="usage" tabIndex={0}>
      <span className="pill cost"><b>{usd(usage.cost_usd)}</b>{int(usage.total_tokens)} tokens</span>
      <span className="usage-pop" role="tooltip">
        <span className="up-row head"><b>Usage for this item</b></span>
        <span className="up-row"><span>Input</span><b>{int(usage.input_tokens)}</b></span>
        <span className="up-row"><span>Output (reasoning included)</span><b>{int(usage.output_tokens)}</b></span>
        <span className="up-row"><span>Written to cache</span><b>{int(usage.cache_write_tokens)}</b></span>
        <span className="up-row"><span>Read from cache</span><b>{int(usage.cache_read_tokens)}</b></span>
        <span className="up-row sep"><span>Model calls</span><b>{usage.calls}</b></span>
        <span className="up-row"><span>Estimated cost</span><b>{usd(usage.cost_usd)}</b></span>
        <span className="up-note">{models.length ? `Model: ${models.join(", ")}. ` : ""}Anthropic list prices{usage.cost_complete ? "" : " (one model has no known price: partial cost)"}.</span>
      </span>
    </span>
  );
}
