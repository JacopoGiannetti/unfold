"use client";

import { useParams } from "next/navigation";
import Composer from "@/components/Composer";
import Header from "@/components/Header";
import { useUser } from "@/lib/useUser";

export default function Generation() {
  const user = useUser(true);
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  return (
    <>
      <Header variant="app" />
      <main>{user && id ? <Composer jobId={id} /> : <div className="app-loading" />}</main>
    </>
  );
}
