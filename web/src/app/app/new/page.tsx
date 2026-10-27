"use client";

import Header from "@/components/Header";
import Studio from "@/components/Studio";
import { useUser } from "@/lib/useUser";

export default function NewDashboardPage() {
  const user = useUser(true);
  return (
    <>
      <Header variant="app" />
      <main>{user ? <Studio /> : <div className="app-loading" />}</main>
    </>
  );
}
