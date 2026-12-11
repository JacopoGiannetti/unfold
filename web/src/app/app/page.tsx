"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Header from "@/components/Header";
import Live from "@/components/Live";
import ShareLink from "@/components/ShareLink";
import UsageTag from "@/components/UsageTag";
import { deleteDashboard, listDashboards, resultUrl, updateDashboard, type Dashboard } from "@/lib/api";
import { useUser } from "@/lib/useUser";

const STATUS: Record<string, string> = {
  queued: "Queued", extract: "Reading the content", design: "Preparing the style", story: "Writing the story", scenes: "Drawing the animation",
  render: "Laying it out", review: "Polishing",
};
const fmtDate = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

function PinEditor({ d, onSaved }: { d: Dashboard; onSaved: (d: Dashboard) => void }) {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = async (remove = false) => {
    setError(null);
    try { onSaved(await updateDashboard(d.id, remove ? { remove_pin: true } : { pin })); setOpen(false); setPin(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Error"); }
  };
  if (!open) return <button type="button" className="link-btn" onClick={() => setOpen(true)}>{d.has_pin ? "Change PIN" : "Add a PIN"}</button>;
  return (
    <div className="pin-edit">
      <input className="pin-input sm" inputMode="numeric" maxLength={8} aria-label="New PIN" value={pin} autoFocus onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      <button type="button" className="btn sm" disabled={!/^\d{4,8}$/.test(pin)} onClick={() => save()}>Save</button>
      {d.has_pin && <button type="button" className="link-btn" onClick={() => save(true)}>Remove the PIN</button>}
      <button type="button" className="link-btn muted" onClick={() => setOpen(false)}>Cancel</button>
      {error && <span className="err">{error}</span>}
    </div>
  );
}

export default function Library() {
  const user = useUser(true);
  const [items, setItems] = useState<Dashboard[] | null>(null);

  const load = useCallback(() => listDashboards().then(setItems).catch(() => setItems([])), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  useEffect(() => {
    if (!items?.some((d) => d.stage !== "done" && !d.error)) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [items, load]);

  const replace = (d: Dashboard) => setItems((xs) => xs?.map((x) => (x.id === d.id ? d : x)) ?? xs);
  const remove = async (d: Dashboard) => {
    if (!confirm(`Delete "${d.title}"? The link will stop working for everyone.`)) return;
    await deleteDashboard(d.id).catch(() => {});
    setItems((xs) => xs?.filter((x) => x.id !== d.id) ?? xs);
  };

  return (
    <>
      <Header variant="app" />
      <main className="app">
        <div className="wrap">
          <div className="app-head">
            <div><h1>{user?.name ? `Hi ${user.name}` : "Your library"}</h1><p>The animations and reports you have made. Each one has its own link to share.</p></div>
            <div className="actions">
              <Link className="btn" href="/app/new?p=motion">New animation</Link>
              <Link className="btn ghost" href="/app/new?p=report">New report</Link>
            </div>
          </div>

          {items === null ? <div className="app-loading" /> : items.length === 0 ? (
            <div className="empty">
              <h2>Nothing here yet.</h2>
              <p>Start from a process you struggle to explain in words: a few lines are enough for your first animation.</p>
              <Link className="btn" href="/app/new?p=motion">Create your first animation</Link>
            </div>
          ) : (
            <ul className="lib" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {items.map((d) => {
                const motion = d.product === "motion";
                const working = d.stage !== "done" && !d.error;
                return (
                  <li key={d.id} className="item">
                    <Link className="thumb" href={`/app/g/${d.job_id}`} aria-label={`Open ${d.title}`}>
                      {d.ready ? <Live src={resultUrl(d.job_id) + (motion ? "?frame=1" : "")} title={d.title} width={motion ? 1920 : 1440} height={motion ? 1200 : 900} />
                        : <span className="wait">{d.error ? "It stopped" : STATUS[d.stage ?? "queued"] ?? "In progress"}</span>}
                    </Link>
                    <div className="meta">
                      <span className={`pill${motion ? " motion" : ""}`}>{motion ? "Motion" : "Reports"}</span>
                      {d.error ? <span className="pill bad">Error</span> : working ? <span className="pill">{STATUS[d.stage ?? "queued"] ?? "In progress"}</span> : null}
                      {d.has_pin && <span className="pill">PIN</span>}
                      <UsageTag usage={d.usage} />
                      <span>{fmtDate(d.created)}</span>
                    </div>
                    <h3>{d.title}</h3>
                    {d.error && <p className="err">{d.message}</p>}
                    {d.ready && <ShareLink slug={d.slug} hasPin={d.has_pin} compact />}
                    <div className="actions">
                      <Link className="link-btn" href={`/app/g/${d.job_id}`}>{motion ? "Edit or download the video" : "Edit"}</Link>
                      <PinEditor d={d} onSaved={replace} />
                      <button type="button" className="link-btn danger" onClick={() => remove(d)}>Delete</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </main>
    </>
  );
}
