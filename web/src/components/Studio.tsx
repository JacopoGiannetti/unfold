"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Arrow, ColorField, Dropzone, ScaledFrame, Segmented, Step, Toggle } from "@/components/controls";
import ShareLink from "@/components/ShareLink";
import UsageTag from "@/components/UsageTag";
import { createJob, demoUrl, getStatus, resultUrl, type Brand, type JobStatus, type Options, type Style } from "@/lib/api";

const STAGES: { key: JobStatus["stage"]; label: string }[] = [
  { key: "extract", label: "Leggo i contenuti" },
  { key: "design", label: "Definisco lo stile" },
  { key: "story", label: "Scrivo la storia e scelgo le animazioni" },
  { key: "render", label: "Impagino la dashboard" },
  { key: "review", label: "Controllo il risultato a schermo" },
];
const ORDER = ["queued", "extract", "design", "story", "render", "review", "done"];
const SITE = { accent: "#F26A1B", deep: "#10233F" };
const DEFAULT_OPTIONS: Options = {
  audience: "executive", length: "medium", motion: "full", illustrations: "isometric",
  language: "auto", mode: "auto", nav: true, sources: true, instructions: "",
};

export default function Studio() {
  const [content, setContent] = useState<File[]>([]);
  const [brand, setBrand] = useState<Brand>({ logo: [], template: [], fonts: [], accent: SITE.accent, deep: SITE.deep, useColors: false });
  const [style, setStyle] = useState<Style>({ refs: [], urls: "" });
  const [opt, setOpt] = useState<Options>(DEFAULT_OPTIONS);
  const [usePin, setUsePin] = useState(false);
  const [pin, setPin] = useState("");
  const [job, setJob] = useState<(JobStatus & { slug: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const runRef = useRef<HTMLElement>(null);
  const set = <K extends keyof Options>(k: K, v: Options[K]) => setOpt((o) => ({ ...o, [k]: v }));
  const pinOk = !usePin || /^\d{4,8}$/.test(pin);

  // anteprima dello stile: la dashboard di esempio con i colori scelti
  const [previewQ, setPreviewQ] = useState<Record<string, string>>(SITE);
  useEffect(() => {
    const t = setTimeout(() => setPreviewQ({
      ...(brand.useColors ? { accent: brand.accent, deep: brand.deep } : SITE),
      ...(opt.mode !== "auto" ? { mode: opt.mode } : {}),
    }), 400);
    return () => clearTimeout(t);
  }, [brand.useColors, brand.accent, brand.deep, opt.mode]);

  // avanzamento della generazione
  useEffect(() => {
    if (!job || job.stage === "done" || job.error) return;
    const t = setInterval(async () => {
      try { const st = await getStatus(job.id); setJob((j) => (j ? { ...st, slug: j.slug } : j)); } catch { /* riprovo */ }
    }, 1500);
    return () => clearInterval(t);
  }, [job]);

  const generate = async () => {
    setError(null); setBusy(true);
    try {
      const { id, slug } = await createJob(content, brand, style, opt, usePin ? pin : "");
      setJob({ id, slug, stage: "queued", progress: 0 });
      setTimeout(() => runRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore imprevisto");
    } finally { setBusy(false); }
  };

  const stageIdx = job ? ORDER.indexOf(job.stage) : -1;
  const running = !!job && job.stage !== "done" && !job.error;
  const summary = useMemo(() => [
    content.length ? `${content.length} file di contenuto` : "Nessun contenuto",
    brand.logo.length ? "logo" : null, brand.template.length ? "template" : null, brand.fonts.length ? "font del brand" : null,
    style.refs.length || style.urls.trim() ? "riferimenti di stile" : null,
    usePin ? "protetta da PIN" : "link aperto",
  ].filter(Boolean).join(" · "), [content, brand, style, usePin]);

  return (
    <>
      <section className="sec app-first" id="studio">
        <div className="wrap">
          <div className="sec-head">
            <div><div className="eyebrow"><Arrow />Studio</div><h2>Crea una nuova <em>dashboard</em></h2></div>
            <p>Solo i contenuti sono obbligatori. Alla fine ricevi un link da condividere, con un PIN se vuoi limitarne l&apos;accesso.</p>
          </div>

          <div className="studio">
            <div className="steps">
              <Step n="1" title="Contenuti" text="Cosa vuoi spiegare" done={content.length > 0}>
                <Dropzone big label="Trascina qui i file o clicca per sceglierli" hint="PDF, PPTX, DOCX, TXT, MD, immagini · max 40 MB per file" accept=".pdf,.pptx,.docx,.txt,.md,.markdown,.csv,.html,.htm,.png,.jpg,.jpeg,.webp" files={content} onChange={setContent} />
              </Step>

              <Step n="2" title="Main style" text="Il tuo brand: logo, template, font e colori" done={brand.logo.length + brand.template.length + brand.fonts.length > 0 || brand.useColors}>
                <div className="two">
                  <Dropzone label="Logo" hint="SVG o PNG" accept=".svg,.png,.jpg,.jpeg,.webp" multiple={false} files={brand.logo} onChange={(f) => setBrand((b) => ({ ...b, logo: f }))} />
                  <Dropzone label="Template aziendale" hint="PPTX, PDF o immagine" accept=".pptx,.pdf,.png,.jpg,.jpeg" multiple={false} files={brand.template} onChange={(f) => setBrand((b) => ({ ...b, template: f }))} />
                </div>
                <Dropzone label="Font del brand (facoltativo)" hint="TTF, OTF, WOFF2 · solo se hai la licenza per usarlo" accept=".ttf,.otf,.woff,.woff2" files={brand.fonts} onChange={(f) => setBrand((b) => ({ ...b, fonts: f }))} />
                <Toggle checked={brand.useColors} onChange={(v) => setBrand((b) => ({ ...b, useColors: v }))} label="Imposta i colori a mano" hint="Altrimenti li ricavo da logo e template" />
                {brand.useColors && (
                  <div className="two">
                    <ColorField label="Colore principale" value={brand.accent} onChange={(v) => setBrand((b) => ({ ...b, accent: v }))} />
                    <ColorField label="Colore scuro" value={brand.deep} onChange={(v) => setBrand((b) => ({ ...b, deep: v }))} />
                  </div>
                )}
              </Step>

              <Step n="3" title="Stile grafico" text="Esempi di siti, screenshot o immagini che ti piacciono" done={style.refs.length > 0 || style.urls.trim().length > 0}>
                <Dropzone label="Screenshot ed esempi" hint="PNG, JPG · fino a 6" accept=".png,.jpg,.jpeg,.webp" files={style.refs} onChange={(f) => setStyle((s) => ({ ...s, refs: f.slice(0, 6) }))} />
                <label className="field">
                  <span className="fl">Link a siti di riferimento <small>uno per riga</small></span>
                  <textarea rows={3} placeholder="https://..." value={style.urls} onChange={(e) => setStyle((s) => ({ ...s, urls: e.target.value }))} />
                </label>
              </Step>

              <Step n="4" title="Opzioni" text="Pubblico, animazioni e formato">
                <Segmented label="Pubblico" value={opt.audience} onChange={(v) => set("audience", v)} options={[{ value: "executive", label: "Management" }, { value: "technical", label: "Tecnico" }, { value: "general", label: "Generale" }]} />
                <Segmented label="Lunghezza" value={opt.length} onChange={(v) => set("length", v)} options={[{ value: "short", label: "Breve" }, { value: "medium", label: "Media" }, { value: "full", label: "Completa" }]} />
                <Segmented label="Animazioni" value={opt.motion} onChange={(v) => set("motion", v)} options={[{ value: "off", label: "Nessuna" }, { value: "subtle", label: "Leggere" }, { value: "full", label: "Piene" }]} />
                <Segmented label="Illustrazioni dei processi" value={opt.illustrations} onChange={(v) => set("illustrations", v)} options={[{ value: "isometric", label: "Isometriche" }, { value: "none", label: "Nessuna" }]} />
                <div className="two">
                  <Segmented label="Tema" value={opt.mode} onChange={(v) => set("mode", v)} options={[{ value: "auto", label: "Auto" }, { value: "light", label: "Chiaro" }, { value: "dark", label: "Scuro" }]} />
                  <label className="field">
                    <span className="fl">Lingua</span>
                    <select value={opt.language} onChange={(e) => set("language", e.target.value)}>
                      <option value="auto">Come il documento</option><option value="it">Italiano</option><option value="en">English</option>
                      <option value="es">Español</option><option value="fr">Français</option><option value="de">Deutsch</option>
                    </select>
                  </label>
                </div>
                <div className="two">
                  <Toggle checked={opt.nav} onChange={(v) => set("nav", v)} label="Menu di navigazione" />
                  <Toggle checked={opt.sources} onChange={(v) => set("sources", v)} label="Mostra le fonti" />
                </div>
                <label className="field">
                  <span className="fl">Indicazioni per l&apos;AI <small>facoltative</small></span>
                  <textarea rows={3} placeholder="Es. è per il CEO: metti in evidenza i risultati e i prossimi passi" value={opt.instructions} onChange={(e) => set("instructions", e.target.value)} />
                </label>
              </Step>

              <Step n="5" title="Condivisione" text="Chi può aprire il link" done={usePin && pinOk && pin.length > 0}>
                <Toggle checked={usePin} onChange={setUsePin} label="Proteggi con un PIN" hint="Chi apre il link dovrà inserirlo prima di vedere la dashboard" />
                {usePin && (
                  <label className="field">
                    <span className="fl">PIN <small>da 4 a 8 cifre</small></span>
                    <input className="pin-input" inputMode="numeric" maxLength={8} value={pin} placeholder="••••" onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
                    {!pinOk && pin.length > 0 && <span className="err">Servono almeno 4 cifre.</span>}
                  </label>
                )}
              </Step>
            </div>

            <aside className="side">
              <div className="card sticky">
                <div className="kicker">Anteprima dello stile</div>
                <ScaledFrame src={demoUrl(previewQ)} title="Anteprima dello stile" height={1100} />
                <p className="summary">{summary}</p>
                {error && <p className="err">{error}</p>}
                <button type="button" className="btn full" disabled={!content.length || !pinOk || busy || running} onClick={generate}>
                  {busy ? "Invio in corso…" : running ? "Generazione in corso…" : "Genera la dashboard"} <Arrow size={18} />
                </button>
                {!content.length && <p className="hint">Carica almeno un file di contenuto per iniziare.</p>}
              </div>
            </aside>
          </div>
        </div>
      </section>

      {job && (
        <section className="sec tint run" ref={runRef} id="risultato">
          <div className="wrap">
            <div className="sec-head">
              <div>
                <div className="eyebrow"><Arrow />{job.stage === "done" ? "Pronta" : job.error ? "Errore" : "In lavorazione"}</div>
                <h2>{job.stage === "done" ? <>La tua dashboard <em>è online</em></> : job.error ? <>Qualcosa <em>non è andato</em></> : <>Sto costruendo la <em>tua storia</em></>}</h2>
              </div>
              <p>{job.error ? job.message : job.stage === "done" ? "Copia il link e mandalo a chi vuoi: vedrà solo questa dashboard." : "Ci vogliono alcuni minuti. Il link qui sotto è già il suo: funzionerà appena la dashboard sarà pronta."}</p>
            </div>
            <ShareLink slug={job.slug} hasPin={usePin} />
            {job.usage && <div className="usage-line">Consumo finora <UsageTag usage={job.usage} /></div>}
            {job.stage !== "done" && (
              <ol className="stages">
                {STAGES.map((s) => {
                  const idx = ORDER.indexOf(s.key), cur = stageIdx === idx;
                  return (
                    <li key={s.key} className={[stageIdx > idx ? "ok" : "", cur ? "cur" : "", cur && job.error ? "bad" : ""].join(" ")}>
                      <span className="dot" /><span>{cur && job.message && !job.error ? job.message : s.label}</span>
                    </li>
                  );
                })}
              </ol>
            )}
            {job.notes && job.notes.length > 0 && <ul className="notes">{job.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            {job.stage === "done" && (
              <div className="browser wide">
                <div className="bar"><i /><i /><i /><span>{job.title ?? "dashboard"}</span></div>
                <ScaledFrame src={resultUrl(job.id)} title="La tua dashboard" height={900} />
              </div>
            )}
            <div className="cta">
              <Link className="btn ghost" href="/app">Vai alle mie dashboard</Link>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
