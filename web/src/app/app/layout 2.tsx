"use client";

import Paywall from "@/components/Paywall";
import { useUser } from "@/lib/useUser";

/* L'area riservata si mostra solo ad account attivati: prima c'è soltanto il paywall. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const user = useUser(true);
  if (!user) return null;
  if (!user.active) return <Paywall email={user.email} />;
  return <>{children}</>;
}
