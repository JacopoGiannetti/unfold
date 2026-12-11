"use client";

import { useEffect, useState } from "react";
import { activate, logout } from "@/lib/api";

/* Blocca l'area riservata finché l'account non è attivato. Il blocco vero è nel worker:
 * senza attivazione ogni API risponde 403, qui c'è solo il modo di inserire il codice. */
export default function Paywall({ email }: { email: string }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setBusy(true);
    try {
      await activate(code);
      location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
      setBusy(false);
    }
  };
  const leave = async () => { await logout().catch(() => {}); location.replace("/"); };

  return (
    <div className="paywall" role="dialog" aria-modal="true" aria-labelledby="paywall-title">
      <form className="auth-card paywall-card" onSubmit={submit}>
        <span className="logo"><span className="mark" aria-hidden="true" />unfold</span>
        <h1 id="paywall-title">Activate your account.</h1>
        <p className="auth-lead">Unfold is invite-only for now. Enter the activation code you received: you only need to do it once.</p>
        <label className="field"><span className="fl">Activation code</span>
          <input className="text" autoComplete="off" autoFocus required value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        {error && <p className="err">{error}</p>}
        <button className="btn full" type="submit" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Activate the account"}</button>
        <p className="paywall-foot">Signed in as {email}. <button type="button" className="link-btn" onClick={leave}>Sign out</button></p>
      </form>
    </div>
  );
}
