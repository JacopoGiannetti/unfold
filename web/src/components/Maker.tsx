"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ColorField, Dropzone, Segmented, Toggle } from "@/components/controls";
import Live from "@/components/Live";
import { createKit, deleteKit, demoUrl, listKits, listPresets, suggestLanguage, type Kit, type LanguageHint, type KitDraft, type Look, type Options, type Preset, type Product } from "@/lib/api";
import { useQueryParam } from "@/lib/browser";
import { holdDraft } from "@/lib/draft";

const BASE: Omit<Options, "product" | "preset" | "kit"> = {
  density: "balanced", craft: "fast", audience: "executive", length: "medium", motion: "full", illustrations: "charts",
  language: "auto", mode: "auto", nav: true, sources: true, instructions: "",
};
const EMPTY_KIT: KitDraft = { name: "", logo: [], template: [], fonts: [], accent: "#FF4A1C", useAccent: false };
const COPY = {
  motion: {
    name: "Motion", say: "A process becomes an animation you can drop into PowerPoint.",
    what: "The process", hint: "Write it the way you would explain it to a colleague: who does what, in what order, what happens when something goes wrong.",
    go: "Create the animation",
  },
  report: {
    name: "Reports", say: "Your numbers become a report you share with a link.",
    what: "The data", hint: "An Excel or CSV file with the numbers. If you also have the deck or some notes, add them: they give the context.",
    go: "Create the report",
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
      {onDelete && <button type="button" className="link-btn muted" onClick={(e) => { e.stopPropagation(); onDelete(); }}>Delete</button>}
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
  const [hint, setHint] = useState<LanguageHint | null | undefined>(undefined);   // undefined: non ancora letto
  const set = <K extends keyof typeof BASE>(k: K, v: (typeof BASE)[K]) => setOpt((o) => ({ ...o, [k]: v }));
  const copy = COPY[product];

  useEffect(() => {
    listPresets().then((r) => { setPresets(r.items); setStyle((s) => (s.kit ? s : { preset: s.preset ?? r.default, kit: null })); }).catch(() => {});
    listKits().then(setKits).catch(() => {});
  }, []);

  // la lingua si legge dal contenuto appena c'è: è un suggerimento, la scelta resta a chi crea
  useEffect(() => {
    const body = product === "motion" ? text.trim() : "";
    if (!files.length && body.length < 40) return;
    let alive = true;
    const t = setTimeout(() => {
      suggestLanguage(files, body).then((h) => { if (alive) setHint(h); }).catch(() => { if (alive) setHint(null); });
    }, 700);
    return () => { alive = false; clearTimeout(t); };
  }, [files, text, product]);
  const hasContent = files.length > 0 || (product === "motion" && text.trim().length >= 40);
  const suggested = hasContent ? hint ?? null : null;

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
      setKitError(e instanceof Error ? e.message : "The brand kit could not be saved.");
    } finally { setKitBusy(false); }
  };
  const dropKit = async (id: string) => {
    if (!confirm("Delete this brand kit? Work you already made stays as it is.")) return;
    await deleteKit(id).catch(() => {});
    setKits((k) => k.filter((x) => x.id !== id));
    setStyle((s) => (s.kit === id ? { preset: "executive", kit: null } : s));
  };

  const generate = () => {
    holdDraft({
      content: files, text: product === "motion" ? text.trim() : opt.instructions.trim() ? "" : "",
      options: { ...opt, language: opt.language === "auto" && suggested ? suggested.lang : opt.language, product, preset: style.kit ? null : style.preset, kit: style.kit, illustrations: product === "motion" ? "auto" : "charts" },
      pin: usePin ? pin : "",
    });
    router.push("/app/g/new");
  };

  return (
    <section className="app">
      <div className="wrap">
        <div className="app-head">
          <div><h1>What do you want to show?</h1><p>{copy.say}</p></div>
        </div>

        <div className="maker">
          <div className="maker-main">
            <div className="pick" role="group" aria-label="Product">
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
                  <span className="sr">Process description</span>
                  <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)}
                    placeholder={"E.g. The customer opens a return request and prints the label. The courier collects the parcel within 48 hours. At the warehouse an operator checks the product: if it is intact it goes back on the shelf, if it is damaged it goes to refurbishment. The refund is issued as soon as the check is passed."} />
                </label>
              )}
              <Dropzone big={product === "report"}
                label={product === "motion" ? "Or upload the slide or the document" : "Drop your files here or click to choose them"}
                hint={product === "motion" ? "PPTX, PDF, DOCX, TXT, images" : "XLSX, CSV, plus PPTX, PDF, DOCX for context, up to 200 MB"}
                accept={product === "motion" ? ".pptx,.pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" : ".xlsx,.xlsm,.csv,.tsv,.pptx,.pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"}
                files={files} onChange={setFiles} />
              {product === "report" && files.length > 0 && (
                <p className="hint">{hasSheet
                  ? "There is a data sheet: the numbers stay linked to the cells, so you can update the report with next month's file."
                  : "Without Excel or CSV the numbers are read from the document: the report works, but it cannot be updated with a new file."}</p>
              )}
            </div>

            <div className="block">
              <h2>Language</h2>
              <div className="lang">
                <label className="field">
                  <span className="sr">Language of the result</span>
                  <select value={opt.language} onChange={(e) => set("language", e.target.value)}>
                    <option value="auto">{suggested ? `Suggested: ${suggested.name}` : "Same as the content"}</option>
                    <option value="en">English</option><option value="it">Italiano</option>
                    <option value="es">Español</option><option value="fr">Français</option><option value="de">Deutsch</option>
                  </select>
                </label>
                <p className="hint">{opt.language !== "auto"
                  ? (suggested && suggested.lang !== opt.language ? `Your content is in ${suggested.name}: the result will be translated.` : "You picked this one yourself.")
                  : suggested ? "Read from your content. Pick another one to get the result translated."
                  : !hasContent ? "We suggest one as soon as you add your content." : hint === undefined ? "Reading your content…" : "Not enough text to tell: pick one, or the result follows your content."}</p>
              </div>
            </div>

            <div className="block">
              <h2>The style<small>you can change it later</small></h2>
              <div className="looks">
                {kits.map((k) => (
                  <LookButton key={k.id} look={k} text={k.source === "model" ? "Your brand kit" : "Brand kit read from your files"} on={style.kit === k.id}
                    onPick={() => setStyle({ preset: null, kit: k.id })} onDelete={() => dropKit(k.id)} />
                ))}
                {presets.map((p) => (
                  <LookButton key={p.id} look={p} text={p.text} on={!style.kit && style.preset === p.id} onPick={() => setStyle({ preset: p.id, kit: null })} />
                ))}
                {!kitOpen && <button type="button" className="look add" onClick={() => setKitOpen(true)}><b>Your brand</b><span>Upload logo and template</span></button>}
              </div>
              {kitOpen && (
                <div className="kit-form">
                  <label className="field"><span className="fl">Brand name</span><input className="text" value={kit.name} maxLength={60} placeholder="E.g. Acme Inc." onChange={(e) => setKit((k) => ({ ...k, name: e.target.value }))} /></label>
                  <div className="two">
                    <Dropzone label="Logo" hint="SVG or PNG" accept=".svg,.png,.jpg,.jpeg,.webp" multiple={false} files={kit.logo} onChange={(f) => setKit((k) => ({ ...k, logo: f }))} />
                    <Dropzone label="Company template" hint="PPTX, PDF or image" accept=".pptx,.pdf,.png,.jpg,.jpeg" multiple={false} files={kit.template} onChange={(f) => setKit((k) => ({ ...k, template: f }))} />
                  </div>
                  <Dropzone label="Brand fonts, if you hold the licence" hint="TTF, OTF, WOFF2" accept=".ttf,.otf,.woff,.woff2" files={kit.fonts} onChange={(f) => setKit((k) => ({ ...k, fonts: f }))} />
                  <Toggle checked={kit.useAccent} onChange={(v) => setKit((k) => ({ ...k, useAccent: v }))} label="I'll pick the main colour" hint="Otherwise it is read from logo and template" />
                  {kit.useAccent && <ColorField label="Main colour" value={kit.accent} onChange={(v) => setKit((k) => ({ ...k, accent: v }))} />}
                  {kitError && <p className="err">{kitError}</p>}
                  <div className="kit-row">
                    <p className="hint">We read it once and keep it for your next projects.</p>
                    <div className="actions">
                      <button type="button" className="link-btn" onClick={() => { setKitOpen(false); setKitError(null); }}>Cancel</button>
                      <button type="button" className="btn sm" disabled={kitBusy || !(kit.logo.length || kit.template.length || kit.fonts.length || kit.useAccent)} onClick={saveKit}>{kitBusy ? "Reading the files…" : "Save the brand kit"}</button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <details className="more">
              <summary>More options</summary>
              <div className="inner">
                <Segmented label="Who it is for" value={opt.audience} onChange={(v) => set("audience", v)} options={[{ value: "executive", label: "Leadership" }, { value: "technical", label: "Technical team" }, { value: "general", label: "Everyone" }]} />
                {product === "motion" && <Segmented label="How it is made" value={opt.craft} onChange={(v) => set("craft", v)} options={[{ value: "fast", label: "Composed, about 20 seconds" }, { value: "custom", label: "Drawn from scratch, about 5 min" }]} />}
                {product === "report" && <Segmented label="Level of detail" value={opt.density} onChange={(v) => set("density", v)} options={[{ value: "minimal", label: "Essential" }, { value: "balanced", label: "Balanced" }, { value: "detailed", label: "Detailed" }]} />}
                <Segmented label="Background" value={opt.mode} onChange={(v) => set("mode", v)} options={[{ value: "auto", label: "From the style" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
                <label className="field">
                  <span className="fl">Instructions<small>optional</small></span>
                  <textarea rows={3} value={opt.instructions} onChange={(e) => set("instructions", e.target.value)}
                    placeholder={product === "motion" ? "E.g. put the quality check in the spotlight" : "E.g. it is for the client: results first, then what we change next month"} />
                </label>
                <Toggle checked={usePin} onChange={setUsePin} label="Protect the link with a PIN" hint="Anyone opening the link will have to enter it" />
                {usePin && (
                  <label className="field">
                    <span className="fl">PIN<small>4 to 8 digits</small></span>
                    <input className="pin-input" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
                    {!pinOk && pin.length > 0 && <span className="err">At least 4 digits.</span>}
                  </label>
                )}
              </div>
            </details>
          </div>

          <aside className="side">
            <Live key={preview} src={preview} title="Style preview" width={product === "motion" ? 1920 : 1440} height={product === "motion" ? 1080 : 960} />
            <p className="summary">Style preview on sample content.</p>
            <button type="button" className="btn full" disabled={!ready} onClick={generate}>{copy.go}</button>
            {!ready && <p className="hint">{product === "motion" ? "Describe the process in a few lines, or upload a file." : "Upload at least one file with the numbers."}</p>}
          </aside>
        </div>
      </div>
    </section>
  );
}
