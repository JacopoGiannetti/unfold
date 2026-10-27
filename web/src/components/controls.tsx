"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export function Arrow({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 17 17 7M8 7h9v9" />
    </svg>
  );
}

const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function Dropzone({ label, hint, accept, multiple = true, files, onChange, big = false }: {
  label: string; hint?: string; accept?: string; multiple?: boolean; files: File[]; onChange: (f: File[]) => void; big?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const add = (list: FileList | null) => {
    if (!list) return;
    const next = multiple ? [...files, ...Array.from(list)] : Array.from(list).slice(0, 1);
    onChange(next);
  };
  return (
    <div className="dz-wrap">
      <button
        type="button"
        className={`dz${over ? " over" : ""}${big ? " big" : ""}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
      >
        <span className="dz-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" /></svg></span>
        <span className="dz-t">{label}</span>
        {hint && <span className="dz-h">{hint}</span>}
      </button>
      <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      {files.length > 0 && (
        <ul className="chips">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <span className="nm">{f.name}</span><span className="sz">{fmtSize(f.size)}</span>
              <button type="button" aria-label={`Rimuovi ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string;
}) {
  return (
    <div className="field">
      <span className="fl">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="tg">
      <span className="tg-t">{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="tg-s" aria-hidden="true" />
    </label>
  );
}

export function ColorField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="cf">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      <span><b>{label}</b>{value.toUpperCase()}</span>
    </label>
  );
}

/* iframe di una pagina desktop (1440px) rimpicciolita per stare nel contenitore */
export function ScaledFrame({ src, width = 1440, height = 1000, title, children }: { src: string; width?: number; height?: number; title: string; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div className="frame" ref={box} style={{ height: height * scale }}>
      <iframe title={title} src={src} style={{ width, height, transform: `scale(${scale})` }} />
      {children}
    </div>
  );
}

export function Step({ n, title, text, children, done }: { n: string; title: string; text?: string; children: ReactNode; done?: boolean }) {
  return (
    <section className={`card step${done ? " done" : ""}`}>
      <header>
        <span className="n">{done ? "✓" : n}</span>
        <div><h3>{title}</h3>{text && <p>{text}</p>}</div>
      </header>
      <div className="body">{children}</div>
      <span className="q" aria-hidden="true" />
    </section>
  );
}
