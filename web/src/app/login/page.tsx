"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Arrow } from "@/components/controls";
import { login, me, signup } from "@/lib/api";
import { useQueryParam } from "@/lib/browser";

export default function LoginPage() {
  const urlMode = useQueryParam("mode");
  const [picked, setMode] = useState<"login" | "signup" | null>(null);
  const mode = picked ?? (urlMode === "signup" ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = () => {
    const n = new URLSearchParams(location.search).get("next");
    return n && n.startsWith("/") && !n.startsWith("//") ? n : "/app";
  };
  // già collegato: vai direttamente all'area personale
  useEffect(() => { me().then((u) => { if (u) location.replace(next()); }).catch(() => {}); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setBusy(true);
    try {
      if (mode === "login") await login(email, password); else await signup(email, password, name);
      location.replace(next());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto");
      setBusy(false);
    }
  };

  return (
    <main className="auth">
      <svg className="orbit" viewBox="0 0 640 640" aria-hidden="true"><circle cx="320" cy="320" r="310" fill="none" stroke="var(--accent-100)" /><circle cx="320" cy="10" r="6" fill="var(--accent)" /><circle cx="320" cy="320" r="220" fill="none" stroke="var(--line-2)" strokeDasharray="2 8" /></svg>
      <span className="quarter" aria-hidden="true" />
      <Link className="logo auth-logo" href="/"><span className="mark" aria-hidden="true" /><span className="word">unfold</span></Link>
      <form className="auth-card" onSubmit={submit}>
        <div className="seg auth-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>Accedi</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>Crea un account</button>
        </div>
        <h1>{mode === "login" ? <>Bentornato <em>in Unfold</em></> : <>Inizia con <em>Unfold</em></>}</h1>
        <p className="auth-lead">{mode === "login" ? "Entra per creare nuove dashboard e gestire quelle che hai già condiviso." : "Crea il tuo spazio: le dashboard che generi restano online, ognuna con il suo link."}</p>
        {mode === "signup" && (
          <label className="field"><span className="fl">Nome</span><input className="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        )}
        <label className="field"><span className="fl">Email</span><input className="text" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span className="fl">Password {mode === "signup" && <small>almeno 8 caratteri</small>}</span><input className="text" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "signup" ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="err">{error}</p>}
        <button className="btn full orange" type="submit" disabled={busy}>{busy ? "Un attimo…" : mode === "login" ? "Accedi" : "Crea l'account"} <Arrow size={18} /></button>
      </form>
    </main>
  );
}
