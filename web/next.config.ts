import type { NextConfig } from "next";

// Il browser parla solo con la webapp: le chiamate /api/* vengono inoltrate al worker Python.
const WORKER_INTERNAL = process.env.WORKER_INTERNAL_URL ?? "http://127.0.0.1:8787";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Il proxy di Next taglia i body a 10 MB. Cloud Run ne accetta 32: i caricamenti arrivano a pezzi da 6.
  experimental: { proxyClientMaxBodySize: "32mb" },
  // permette di aprire il server di sviluppo anche dall'indirizzo IP di WSL / della rete locale
  allowedDevOrigins: ["172.*.*.*", "10.*.*.*", "192.168.*.*"],
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${WORKER_INTERNAL}/api/:path*` },
      // link pubblici delle dashboard: serviti dal worker, senza nulla dell'app intorno
      { source: "/d/:slug", destination: `${WORKER_INTERNAL}/d/:slug` },
    ];
  },
};

export default nextConfig;
