import Link from "next/link";
import { Arrow, ScaledFrame } from "@/components/controls";
import Header from "@/components/Header";
import LabScene from "@/components/LabScene";
import { demoUrl } from "@/lib/api";

const SITE = { accent: "#F26A1B", deep: "#10233F" };

export default function Home() {
  return (
    <>
      <Header />

      <main>
        <section className="hero">
          <svg className="orbit" viewBox="0 0 640 640" aria-hidden="true"><circle cx="320" cy="320" r="310" fill="none" stroke="var(--accent-100)" /><circle cx="320" cy="10" r="6" fill="var(--accent)" /><circle cx="320" cy="320" r="220" fill="none" stroke="var(--line-2)" strokeDasharray="2 8" /></svg>
          <div className="wrap grid">
            <div className="copy">
              <div className="eyebrow"><Arrow />Da documento a dashboard animata</div>
              <h1>Ogni documento, una storia che <em>si spiega da sola</em></h1>
              <p className="lead">Carica un PDF, una presentazione o un testo. Unfold lo trasforma in una dashboard scorrevole, con il tuo brand e animazioni che mostrano i processi passo dopo passo.</p>
              <div className="cta">
                <Link className="btn orange" href="/app/new">Inizia ora <Arrow size={18} /></Link>
                <a className="btn ghost" href="#esempio">Guarda un esempio</a>
              </div>
              <ul className="facts">
                <li><b>1 file</b><span>HTML unico, si apre ovunque</span></li>
                <li><b>6</b><span>tipi di animazione dei processi</span></li>
                <li><b>Il tuo</b><span>logo, colori e font</span></li>
              </ul>
            </div>
            <div className="browser">
              <div className="bar"><i /><i /><i /><span>dashboard.html</span></div>
              <ScaledFrame src={demoUrl(SITE)} title="Esempio di dashboard" height={1000} />
            </div>
          </div>
          <span className="quarter" aria-hidden="true" />
        </section>

        <section className="sec cream" id="come">
          <div className="wrap">
            <div className="sec-head">
              <div><div className="eyebrow"><Arrow />01 · Come funziona</div><h2>Un laboratorio di <em>agenti autonomi</em></h2></div>
              <p>Carichi i tuoi file e cinque agenti AI li lavorano come in una catena di montaggio: leggono, cercano ispirazione, disegnano, scrivono la storia e controllano il risultato.</p>
            </div>
          </div>
          <LabScene />
        </section>

        <section className="sec tint" id="esempio">
          <div className="wrap">
            <div className="sec-head">
              <div><div className="eyebrow"><Arrow />02 · Esempio</div><h2>Processi che <em>si vedono</em></h2></div>
              <p>Ogni concetto diventa una scena: una linea con controlli di qualità, un ciclo continuo, un coordinatore con più agenti, un magazzino condiviso.</p>
            </div>
            <div className="browser wide">
              <div className="bar"><i /><i /><i /><span>northwind-report.html</span></div>
              <ScaledFrame src={demoUrl(SITE)} title="Dashboard di esempio completa" height={900} />
            </div>
          </div>
        </section>

        <section className="sec" id="inizia">
          <div className="wrap">
            <div className="start">
              <div>
                <div className="eyebrow"><Arrow />03 · Inizia</div>
                <h2>La tua prossima presentazione <em>merita di più</em></h2>
                <p>Crea un account, carica i tuoi file e condividi la dashboard con un link. Se serve, proteggila con un PIN.</p>
              </div>
              <div className="cta">
                <Link className="btn orange" href="/app/new">Crea la tua dashboard <Arrow size={18} /></Link>
                <Link className="btn ghost" href="/login">Accedi</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span className="quarter" aria-hidden="true" />
        <div className="wrap">
          <a className="logo light" href="#top"><span className="mark" aria-hidden="true" />unfold</a>
          <span>Documenti che si spiegano da soli.</span>
        </div>
      </footer>
    </>
  );
}
