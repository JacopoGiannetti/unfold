"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Arrow } from "@/components/controls";
import { logout } from "@/lib/api";
import { useUser } from "@/lib/useUser";

const SITE_LINKS = [
  { href: "#come", label: "Come funziona" },
  { href: "#esempio", label: "Esempio" },
];
const APP_LINKS = [
  { href: "/app", label: "Le mie dashboard" },
  { href: "/app/new", label: "Nuova" },
];

/* Barra in alto: larga in cima alla pagina, si compatta in una pillola sospesa quando si scorre */
export default function Header({ variant = "site" }: { variant?: "site" | "app" }) {
  const [compact, setCompact] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const user = useUser();
  const router = useRouter();
  const links = variant === "app" ? APP_LINKS : SITE_LINKS;

  useEffect(() => {
    const forced = new URLSearchParams(location.search).has("compactbar"); // solo per gli screenshot di verifica
    const onScroll = () => {
      setCompact(forced || scrollY > 60);
      if (variant === "app") { setActive(location.pathname); return; }
      let cur: string | null = null;
      for (const l of SITE_LINKS) {
        const el = document.querySelector(l.href);
        if (el && el.getBoundingClientRect().top < innerHeight * 0.4) cur = l.href;
      }
      setActive(cur);
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, [variant]);

  const out = async () => { await logout().catch(() => {}); router.replace("/"); router.refresh(); };

  return (
    <header className={`top${compact ? " compact" : ""}`}>
      <div className="bar">
        <Link className="logo" href="/" aria-label="Unfold, pagina iniziale">
          <span className="mark" aria-hidden="true" />
          <span className="word">unfold</span>
        </Link>
        <nav aria-label="Sezioni">
          {links.map((l) => (
            l.href.startsWith("/")
              ? <Link key={l.href} href={l.href} className={active === l.href ? "on" : ""}>{l.label}</Link>
              : <a key={l.href} href={l.href} className={active === l.href ? "on" : ""}>{l.label}</a>
          ))}
        </nav>
        <div className="top-actions">
          {user === undefined ? null : user ? (
            variant === "app"
              ? <button type="button" className="btn sm ghost" onClick={out} title={user.email}>Esci</button>
              : <Link className="btn sm ghost" href="/app">Le mie dashboard</Link>
          ) : (
            <Link className="btn sm ghost" href="/login">Accedi</Link>
          )}
          {variant === "site" && <Link className="btn sm cta-top" href="/app/new">Crea dashboard <Arrow size={14} /></Link>}
        </div>
      </div>
    </header>
  );
}
