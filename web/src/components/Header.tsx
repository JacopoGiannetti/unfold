"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/lib/api";
import { useUser } from "@/lib/useUser";

const SITE_LINKS = [
  { href: "/#motion", label: "Motion" },
  { href: "/#reports", label: "Reports" },
  { href: "/#examples", label: "Examples" },
  { href: "/#styles", label: "Styles" },
];
const APP_LINKS = [
  { href: "/app", label: "Library" },
  { href: "/app/new", label: "New" },
];

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link className="logo" href={href} aria-label="Unfold, home">
      <span className="mark" aria-hidden="true" />
      unfold
    </Link>
  );
}

export default function Header({ variant = "site" }: { variant?: "site" | "app" }) {
  const [scrolled, setScrolled] = useState(false);
  const user = useUser();
  const router = useRouter();
  const path = usePathname();
  const links = variant === "app" ? APP_LINKS : SITE_LINKS;

  useEffect(() => {
    const onScroll = () => setScrolled(scrollY > 8);
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  const out = async () => { await logout().catch(() => {}); router.replace("/"); router.refresh(); };

  return (
    <header className={`top${scrolled ? " scrolled" : ""}`}>
      <div className="wrap bar">
        <Logo href={variant === "app" ? "/app" : "/"} />
        <nav aria-label="Sections">
          {links.map((l) => <Link key={l.href} href={l.href} className={path === l.href ? "on" : ""}>{l.label}</Link>)}
        </nav>
        <div className="top-actions">
          {user === undefined ? null : user ? (
            variant === "app"
              ? <button type="button" className="link-btn" onClick={out} title={user.email}>Sign out</button>
              : <Link className="btn sm" href="/app">Open Unfold</Link>
          ) : (
            <>
              <Link className="link-btn" href="/login">Sign in</Link>
              <Link className="btn sm" href="/app/new">Get started</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
