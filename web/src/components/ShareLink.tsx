"use client";

import { useState } from "react";
import { useOrigin } from "@/lib/browser";

/* Il link pubblico di una dashboard, con copia negli appunti */
export default function ShareLink({ slug, hasPin, compact = false }: { slug: string; hasPin: boolean; compact?: boolean }) {
  const origin = useOrigin();
  const url = `${process.env.NEXT_PUBLIC_SHARE_BASE ?? origin}/d/${slug}`;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); } catch {
      const t = document.createElement("textarea"); t.value = url; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className={`share${compact ? " compact" : ""}`}>
      <div className="share-url">
        <span className={`share-lock${hasPin ? " on" : ""}`} title={hasPin ? "Protetta da PIN" : "Chiunque abbia il link"}>
          {hasPin ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
          )}
        </span>
        <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link della dashboard" />
        <button type="button" className={`btn sm${copied ? " ok" : ""}`} onClick={copy}>{copied ? "Copiato" : "Copia link"}</button>
        {!compact && <a className="btn sm ghost" href={url} target="_blank" rel="noreferrer">Apri</a>}
      </div>
      {!compact && <p className="share-note">{hasPin ? "Chi apre il link dovrà inserire il PIN. Comunicalo a parte, non nello stesso messaggio del link." : "Chiunque abbia il link può vedere la dashboard. Puoi aggiungere un PIN in qualsiasi momento da “Le mie dashboard”."}</p>}
    </div>
  );
}
