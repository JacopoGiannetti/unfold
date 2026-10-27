"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Arrow, ScaledFrame } from "@/components/controls";
import Header from "@/components/Header";
import ShareLink from "@/components/ShareLink";
import UsageTag from "@/components/UsageTag";
import { deleteDashboard, downloadUrl, listDashboards, resultUrl, updateDashboard, type Dashboard } from "@/lib/api";
import { useUser } from "@/lib/useUser";

const STATUS: Record<string, string> = {
  queued: "In coda", extract: "Lettura dei contenuti", design: "Definizione dello stile", story: "Scrittura della storia",
  render: "Impaginazione", review: "Controllo a schermo", done: "Online",
};
const fmtDate = (t: number) => new Date(t * 1000).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

function PinEditor({ d, onSaved }: { d: Dashboard; onSaved: (d: Dashboard) => void }) {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = async (remove = false) => {
    setError(null);
    try { onSaved(await updateDashboard(d.id, remove ? { remove_pin: true } : { pin })); setOpen(false); setPin(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Errore"); }
  };
  if (!open) return <button type="button" className="link-btn" onClick={() => setOpen(true)}>{d.has_pin ? "Cambia PIN" : "Aggiungi PIN"}</button>;
  return (
    <div className="pin-edit">
      <input className="pin-input sm" inputMode="numeric" maxLength={8} placeholder="nuovo PIN" value={pin} autoFocus onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      <button type="button" className="btn sm" disabled={!/^\d{4,8}$/.test(pin)} onClick={() => save()}>Salva</button>
      {d.has_pin && <button type="button" className="link-btn" onClick={() => save(true)}>Rimuovi PIN</button>}
      <button type="button" className="link-btn muted" onClick={() => setOpen(false)}>Annulla</button>
      {error && <span className="err">{error}</span>}
    </div>
  );
}

export default function MyDashboards() {
  const user = useUser(true);
  const [items, setItems] = useState<Dashboard[] | null>(null);

  const load = useCallback(() => listDashboards().then(setItems).catch(() => setItems([])), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  // aggiorna finché ci sono dashboard in lavorazione
  useEffect(() => {
    if (!items?.some((d) => d.stage !== "done" && !d.error)) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [items, load]);

  const replace = (d: Dashboard) => setItems((xs) => xs?.map((x) => (x.id === d.id ? d : x)) ?? xs);
  const remove = async (d: Dashboard) => {
    if (!confirm(`Eliminare "${d.title}"? Il link smetterà di funzionare per tutti.`)) return;
    await deleteDashboard(d.id).catch(() => {});
    setItems((xs) => xs?.filter((x) => x.id !== d.id) ?? xs);
  };

  return (
    <>
      <Header variant="app" />
      <main>
        <section className="sec app-first">
          <div className="wrap">
            <div className="sec-head">
              <div>
                <div className="eyebrow"><Arrow />{user?.name ? `Ciao ${user.name}` : "Il tuo spazio"}</div>
                <h2>Le mie <em>dashboard</em></h2>
              </div>
              <div className="head-actions">
                <p>Ogni dashboard ha il suo link. Mandalo a chi vuoi: vedrà solo quella dashboard, e se hai impostato un PIN dovrà inserirlo.</p>
                <Link className="btn orange" href="/app/new">Nuova dashboard <Arrow size={18} /></Link>
              </div>
            </div>

            {items === null ? <div className="app-loading" /> : items.length === 0 ? (
              <div className="empty-state">
                <div className="es-mark" aria-hidden="true" />
                <h3>Ancora nessuna dashboard</h3>
                <p>Carica una presentazione, un PDF o un documento: in pochi minuti avrai una dashboard animata da condividere.</p>
                <Link className="btn orange" href="/app/new">Crea la prima <Arrow size={18} /></Link>
              </div>
            ) : (
              <ul className="dash-list">
                {items.map((d) => {
                  const ready = d.stage === "done";
                  return (
                    <li key={d.id} className="dash">
                      <div className="dash-thumb">
                        {ready ? <ScaledFrame src={resultUrl(d.job_id)} title={d.title} height={900} /> : (
                          <div className={`dash-wait${d.error ? " bad" : ""}`}><span className="dot" />{d.error ? "Errore" : STATUS[d.stage ?? "queued"] ?? "In lavorazione"}</div>
                        )}
                      </div>
                      <div className="dash-body">
                        <div className="dash-meta">
                          <span className={`pill${ready ? " live" : d.error ? " bad" : ""}`}><i />{d.error ? "Errore" : ready ? "Online" : "In lavorazione"}</span>
                          {d.has_pin && <span className="pill">PIN attivo</span>}
                          <UsageTag usage={d.usage} />
                          <span className="date">{fmtDate(d.created)}</span>
                        </div>
                        <h3>{d.title}</h3>
                        {d.error && <p className="err">{d.message}</p>}
                        <ShareLink slug={d.slug} hasPin={d.has_pin} compact />
                        <div className="dash-actions">
                          <a className="link-btn" href={`/d/${d.slug}`} target="_blank" rel="noreferrer">Apri</a>
                          {ready && <a className="link-btn" href={downloadUrl(d.job_id)}>Scarica HTML</a>}
                          <PinEditor d={d} onSaved={replace} />
                          <button type="button" className="link-btn danger" onClick={() => remove(d)}>Elimina</button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </main>
    </>
  );
}
