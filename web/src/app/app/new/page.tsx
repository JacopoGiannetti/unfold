"use client";

import Header from "@/components/Header";
import Maker from "@/components/Maker";
import { useUser } from "@/lib/useUser";

export default function NewDashboardPage() {
  const user = useUser(true);
  return (
    <>
      <Header variant="app" />
      <main>{user ? <Maker /> : <div className="app-loading" />}</main>
    </>
  );
}
