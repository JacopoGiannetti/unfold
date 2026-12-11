"use client";

import { useEffect, useRef, useState } from "react";

/* Anteprima viva di una pagina generata dal motore, rimpicciolita per stare nel contenitore. */
export default function Live({ src, title, width = 1440, height = 900 }: { src: string; title: string; width?: number; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div className="frame" ref={box} style={{ aspectRatio: `${width} / ${height}` }}>
      {scale > 0 && <iframe title={title} src={src} loading="lazy" tabIndex={-1} style={{ width, height, transform: `scale(${scale})` }} />}
    </div>
  );
}
