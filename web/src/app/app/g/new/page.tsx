"use client";

import Composer from "@/components/Composer";
import Header from "@/components/Header";
import { useUser } from "@/lib/useUser";

export default function NewGenerationPage() {
  const user = useUser(true);
  return (
    <>
      <Header variant="app" />
      <main>{user ? <Composer /> : <div className="app-loading" />}</main>
    </>
  );
}
