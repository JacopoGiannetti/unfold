import { Suspense } from "react";
import Generation from "./generation";

export default function GenerationPage() {
  return (
    <Suspense fallback={<div className="app-loading" />}>
      <Generation />
    </Suspense>
  );
}
