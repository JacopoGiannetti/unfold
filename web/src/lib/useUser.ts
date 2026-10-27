"use client";

import { useEffect, useState } from "react";
import { me, type User } from "@/lib/api";

/* Utente collegato. Con `required` rimanda alla pagina di accesso se non c'è una sessione. */
export function useUser(required = false) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    me().then((u) => {
      if (!alive) return;
      setUser(u);
      if (!u && required) location.replace(`/login?next=${encodeURIComponent(location.pathname)}`);
    }).catch(() => alive && setUser(null));
    return () => { alive = false; };
  }, [required]);
  return user;
}
