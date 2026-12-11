"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/Header";
import { authOptions, googleUrl, login, me, signup } from "@/lib/api";
import { useQueryParam } from "@/lib/browser";

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function LoginPage() {
  const urlMode = useQueryParam("mode");
  const urlError = useQueryParam("error");
  const [google, setGoogle] = useState(false);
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
  useEffect(() => { authOptions().then((o) => setGoogle(o.google)).catch(() => {}); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setBusy(true);
    try {
      if (mode === "login") await login(email, password); else await signup(email, password, name);
      location.replace(next());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
      setBusy(false);
    }
  };

  return (
    <main className="auth">
      <span className="auth-logo"><Logo /></span>
      <form className="auth-card" onSubmit={submit}>
        <div className="seg auth-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>Create an account</button>
        </div>
        <h1>{mode === "login" ? "Welcome back." : "Create your space."}</h1>
        <p className="auth-lead">{mode === "login" ? "Sign in to create animations and reports, and find the ones you have already shared." : "Your animations and reports stay online, each with its own link."}</p>
        {mode === "signup" && (
          <label className="field"><span className="fl">Name</span><input className="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        )}
        <label className="field"><span className="fl">Email</span><input className="text" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span className="fl">Password {mode === "signup" && <small>at least 8 characters</small>}</span><input className="text" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "signup" ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {(error || urlError === "google") && <p className="err">{error ?? "Google sign-in did not work. Try again or use email and password."}</p>}
        <button className="btn full" type="submit" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Sign in" : "Create the account"}</button>
        {google && (
          <>
            <div className="auth-or">or</div>
            <a className="btn full ghost btn-google" href={googleUrl(next())}><GoogleMark /> Continue with Google</a>
          </>
        )}
      </form>
    </main>
  );
}
