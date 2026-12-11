"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ColorField, Dropzone, Segmented, Toggle } from "@/components/controls";
import Live from "@/components/Live";
import { createKit, deleteKit, demoUrl, listKits, listPresets, type Kit, type KitDraft, type Look, type Options, type Preset, type Product } from "@/lib/api";
import { useQueryParam } from "@/lib/browser";
import { holdDraft } from "@/lib/draft";

const BASE: Omit<Options, "product" | "preset" | "kit"> = {
  density: "balanced", audience: "executive", length: "medium", motion: "full", illustrations: "charts",
  language: "auto", mode: "auto", nav: true, sources: true, instructions: "",
};
const EMPTY_KIT: KitDraft = { name: "", logo: [], template: [], fonts: [], accent: "#FF4A1C", useAccent: false };
const COPY = {
  motion: {
    name: "Motion", say: "Un processo diventa un'animazione da mettere in PowerPoint.",
    what: "Il processo", hint: "Scrivilo come lo spiegheresti a un collega: chi fa cosa, in che ordine, cosa succede se qualcosa va storto.",
    go: "Crea l'animazione",
  },
  report: {
    name: "Reports", say: "I tuoi numeri diventano un report da condividere con un link.",
    what: "I dati", hint: "Un Excel o un CSV con i numeri. Se hai anche la presentazione o delle note, aggiungile: danno il contesto.",
    go: "Crea il report",
  },
} as const;

function LookButton({ look, text, on, onPick, onDelete }: { look: Look; text: string; on: boolean; onPick: () => void; onDelete?: () => void }) {
  const dark = look.mode === "dark";
  return (
    <div className="look" role="button" tabIndex={0} aria-pressed={on} onClick={onPick} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(); } }}>
      <span className="chip" aria-hidden="true" style={{ background: dark ? look.colors.deep : look.colors.surface }}>
        <i style={{ background: look.colors.accent }} /><i style={{ background: dark ? "#fff" : look.colors.deep }} />
      </span>
      <b>{look.name}</b>
      <span>{text}</span>
      {onDelete && <button type="button" className="link-btn muted" onClick={(e) => { e.stopPropagation(); onDelete(); }}>Elimina</button>}
    </div>
  );
}

export default function Maker() {
  const router = useRouter();
  const asked = useQueryParam("p");
  const [picked, setPicked] = useState<Product | null>(null);
  const product: Product = picked ?? (asked === "report" ? "report" : "motion");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [kits, setKits] = useState<Kit[]>([]);
  const [style, setStyle] = useState<{ preset: string | null; kit: string | null }>({ preset: "executive", kit: null });
  const [opt, setOpt] = useState(BASE);
  const [usePin, setUsePin] = useState(false);
  const [pin, setPin] = useState("");
  const [kitOpen, setKitOpen] = useState(false);
  const [kit, setKit] = useState<KitDraft>(EMPTY_KIT);
  const [kitBusy, setKitBusy] = useState(false);
  const [kitError, setKitError] = useState<string | null>(null);
  const set = <K extends keyof typeof BASE>(k: K, v: (typeof BASE)[K]) => setOpt((o) => ({ ...o, [k]: v }));
  const copy = COPY[product];

  useEffect(() => {
    listPresets().then((r) => { setPresets(r.items); setStyle((s) => (s.kit ? s : { preset: s.preset ?? r.default, kit: null })); }).catch(() => {});
    listKits().then(setKits).catch(() => {});
  }, []);

  const hasSheet = files.some((f) => /\.(xlsx|xlsm|csv|tsv)$/i.test(f.name));
  const pinOk = !usePin || /^\d{4,8}$/.test(pin);
  const ready = (product === "motion" ? text.trim().length >= 40 || files.length > 0 : files.length > 0) && pinOk;
  const preview = useMemo(() => {
    const q: Record<string, string> = style.kit ? { kit: style.kit } : { preset: style.preset ?? "executive" };
    if (opt.mode !== "auto") q.mode = opt.mode;
    return product === "motion" ? demoUrl({ ...q, product: "motion" }, true) : demoUrl(q);
  }, [style, opt.mode, product]);

  const saveKit = async () => {
    setKitBusy(true); setKitError(null);
    try {
      const made = await createKit(kit);
      setKits((k) => [made, ...k]);
      setStyle({ preset: null, kit: made.id });
      setKit(EMPTY_KIT); setKitOpen(false);
    } catch (e) {
      setKitError(e instanceof Error ? e.message : "Non sono riuscito a salvare il brand kit.");
    } finally { setKitBusy(false); }
  };
  const dropKit = async (id: string) => {
    if (!confirm("Eliminare questo brand kit? I lavori già fatti restano come sono.")) return;
    await deleteKit(id).catch(() => {});
    setKits((k) => k.filter((x) => x.id !== id));
    setStyle((s) => (s.kit === id ? { preset: "executive", kit: null } : s));
  };

  const generate = () => {
    holdDraft({
      content: files, text: product === "motion" ? text.trim() : opt.instructions.trim() ? "" : "",
      options: { ...opt, product, preset: style.kit ? null : style.preset, kit: style.kit, illustrations: product === "motion" ? "auto" : "charts" },
      pin: usePin ? pin : "",
    });
    router.push("/app/g/new");
  };

  return (
    <section className="app">
      <div className="wrap">
        <div className="app-head">
          <div><h1>Cosa vuoi far vedere?</h1><p>{copy.say}</p></div>
        </div>

        <div className="maker">
          <div className="maker-main">
            <div className="pick" role="group" aria-label="Prodotto">
              {(["motion", "report"] as const).map((p) => (
                <button key={p} type="button" aria-pressed={product === p} onClick={() => setPicked(p)}>
                  <b>{COPY[p].name}</b><span>{COPY[p].say}</span>
                </button>
              ))}
            </div>

            <div className="block">
              <h2>{copy.what}</h2>
              <p className="hint">{copy.hint}</p>
              {product === "motion" && (
                <label className="field">
                  <span className="sr">Descrizione del processo</span>
                  <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)}
                    placeholder={"Es. Il cliente apre la richiesta di reso e stampa l'etichetta. Il corriere ritira il pacco entro 48 ore. In magazzino un operatore controlla il prodotto: se è integro torna a scaffale, se è danneggiato va al ricondizionamento. Il rimborso parte appena il controllo è superato."} />
                </label>
              )}
              <Dropzone big={product === "report"}
                label={product === "motion" ? "Oppure carica la slide o il documento" : "Trascina qui i file o clicca per sceglierli"}
                hint={product === "motion" ? "PPTX, PDF, DOCX, TXT, immagini" : "XLSX, CSV · più PPTX, PDF, DOCX per il contesto · fino a 200 MB"}
                accept={product === "motion" ? ".pptx,.pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" : ".xlsx,.xlsm,.csv,.tsv,.pptx,.pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"}
                files={files} onChange={setFiles} />
              {product === "report" && files.length > 0 && (
                <p className="hint">{hasSheet
                  ? "C'è un foglio dati: i numeri resteranno legati alle celle e potrai aggiornare il report con il file del mese dopo."
                  : "Senza Excel o CSV i numeri vengono letti dal documento: il report funziona, ma non si aggiorna con un file nuovo."}</p>
              )}
            </div>

            <div className="block">
              <h2>Lo stile<small>si può cambiare anche dopo</small></h2>
              <div className="looks">
                {kits.map((k) => (
                  <LookButton key={k.id} look={k} text={k.source === "model" ? "Il tuo brand kit" : "Brand kit letto dai file"} on={style.kit === k.id}
                    onPick={() => setStyle({ preset: null, kit: k.id })} onDelete={() => dropKit(k.id)} />
                ))}
                {presets.map((p) => (
                  <LookButton key={p.id} look={p} text={p.text} on={!style.kit && style.preset === p.id} onPick={() => setStyle({ preset: p.id, kit: null })} />
                ))}
                {!kitOpen && <button type="button" className="look add" onClick={() => setKitOpen(true)}><b>Il tuo brand</b><span>Carica logo e template</span></button>}
              </div>
              {kitOpen && (
                <div className="kit-form">
                  <label className="field"><span className="fl">Nome del brand</span><input className="text" value={kit.name} maxLength={60} placeholder="Es. Acme S.p.A." onChange={(e) => setKit((k) => ({ ...k, name: e.target.value }))} /></label>
                  <div className="two">
                    <Dropzone label="Logo" hint="SVG o PNG" accept=".svg,.png,.jpg,.jpeg,.webp" multiple={false} files={kit.logo} onChange={(f) => setKit((k) => ({ ...k, logo: f }))} />
                    <Dropzone label="Template aziendale" hint="PPTX, PDF o immagine" accept=".pptx,.pdf,.png,.jpg,.jpeg" multiple={false} files={kit.template} onChange={(f) => setKit((k) => ({ ...k, template: f }))} />
                  </div>
                  <Dropzone label="Font del brand, se hai la licenza" hint="TTF, OTF, WOFF2" accept=".ttf,.otf,.woff,.woff2" files={kit.fonts} onChange={(f) => setKit((k) => ({ ...k, fonts: f }))} />
                  <Toggle checked={kit.useAccent} onChange={(v) => setKit((k) => ({ ...k, useAccent: v }))} label="Scelgo io il colore principale" hint="Altrimenti viene letto da logo e template" />
                  {kit.useAccent && <ColorField label="Colore principale" value={kit.accent} onChange={(v) => setKit((k) => ({ ...k, accent: v }))} />}
                  {kitError && <p className="err">{kitError}</p>}
                  <div className="kit-row">
                    <p className="hint">Lo leggiamo una volta e resta salvato per i prossimi lavori.</p>
                    <div className="actions">
                      <button type="button" className="link-btn" onClick={() => { setKitOpen(false); setKitError(null); }}>Annulla</button>
                      <button type="button" className="btn sm" disabled={kitBusy || !(kit.logo.length || kit.template.length || kit.fonts.length || kit.useAccent)} onClick={saveKit}>{kitBusy ? "Leggo i file…" : "Salva il brand kit"}</button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <details className="more">
              <summary>Altre opzioni</summary>
              <div className="inner">
                <Segmented label="Per chi è" value={opt.audience} onChange={(v) => set("audience", v)} options={[{ value: "executive", label: "Direzione" }, { value: "technical", label: "Team tecnico" }, { value: "general", label: "Tutti" }]} />
                {product === "report" && <Segmented label="Quanto dettaglio" value={opt.density} onChange={(v) => set("density", v)} options={[{ value: "minimal", label: "Essenziale" }, { value: "balanced", label: "Bilanciato" }, { value: "detailed", label: "Dettagliato" }]} />}
                <div className="two">
                  <Segmented label="Fondo" value={opt.mode} onChange={(v) => set("mode", v)} options={[{ value: "auto", label: "Dello stile" }, { value: "light", label: "Chiaro" }, { value: "dark", label: "Scuro" }]} />
                  <label className="field">
                    <span className="fl">Lingua</span>
                    <select value={opt.language} onChange={(e) => set("language", e.target.value)}>
                      <option value="auto">Come il contenuto</option><option value="it">Italiano</option><option value="en">English</option>
                      <option value="es">Español</option><option value="fr">Français</option><option value="de">Deutsch</option>
                    </select>
                  </label>
                </div>
                <label className="field">
                  <span className="fl">Indicazioni<small>facoltative</small></span>
                  <textarea rows={3} value={opt.instructions} onChange={(e) => set("instructions", e.target.value)}
                    placeholder={product === "motion" ? "Es. metti in evidenza il controllo qualità" : "Es. è per il cliente: prima i risultati, poi cosa cambiamo il mese prossimo"} />
                </label>
                <Toggle checked={usePin} onChange={setUsePin} label="Proteggi il link con un PIN" hint="Chi apre il link dovrà inserirlo" />
                {usePin && (
                  <label className="field">
                    <span className="fl">PIN<small>da 4 a 8 cifre</small></span>
                    <input className="pin-input" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
                    {!pinOk && pin.length > 0 && <span className="err">Servono almeno 4 cifre.</span>}
                  </label>
                )}
              </div>
            </details>
          </div>

          <aside className="side">
            <Live key={preview} src={preview} title="Anteprima dello stile" width={product === "motion" ? 1920 : 1440} height={product === "motion" ? 1080 : 960} />
            <p className="summary">Anteprima dello stile su un contenuto di esempio.</p>
            <button type="button" className="btn full" disabled={!ready} onClick={generate}>{copy.go}</button>
            {!ready && <p className="hint">{product === "motion" ? "Descrivi il processo in qualche riga, o carica un file." : "Carica almeno un file con i numeri."}</p>}
          </aside>
        </div>
      </div>
    </section>
  );
}
