import Link from "next/link";
import Cells from "@/components/Cells";
import Examples from "@/components/Examples";
import Fold from "@/components/Fold";
import Header, { Logo } from "@/components/Header";
import Live from "@/components/Live";
import StyleSwitch from "@/components/StyleSwitch";
import { demoUrl } from "@/lib/api";

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <section className="hero">
          <div className="wrap">
            <div className="hero-top">
            <h1>Open the slide. There&apos;s a film inside.</h1>
            <div className="hero-row">
              <p className="sub">From a process or a spreadsheet to an animation or a report you can present.</p>
              <div className="acts">
                <Link className="btn" href="/app/new?p=motion">Create an animation</Link>
                <Link className="link" href="/app/new?p=report">Or a report from your numbers</Link>
              </div>
            </div>
            </div>
            <Fold src={demoUrl({ product: "motion", preset: "executive" }, true)} />
          </div>
        </section>

        <section className="sec" id="motion">
          <div className="wrap">
            <div className="head">
              <h2>Two things, done well.</h2>
              <p className="lede">Unfold doesn&apos;t redo your deck. It takes the part that words can&apos;t carry, a process or six months of numbers, and makes people see it.</p>
            </div>
            <div className="duo">
              <article className="prod motion">
                <h3>Motion</h3>
                <p className="say">A process becomes an animation.</p>
                <dl>
                  <dt>In</dt><dd>A description, a slide or a document.</dd>
                  <dt>Out</dt><dd>A 1920×1080 MP4 to drop into PowerPoint, or a link.</dd>
                </dl>
                <p className="go"><Link className="btn sm" href="/app/new?p=motion">Try Motion</Link></p>
                <div className="peek"><Live src={demoUrl({ product: "motion", preset: "vivid" }, true)} title="Sample animation" width={1920} height={1080} /></div>
              </article>
              <article className="prod reports" id="reports">
                <h3>Reports</h3>
                <p className="say">Numbers become a story.</p>
                <dl>
                  <dt>In</dt><dd>An Excel or CSV file, plus the deck or two lines of context.</dd>
                  <dt>Out</dt><dd>A web report with a link. Next month you upload the new file and it updates.</dd>
                </dl>
                <p className="go"><Link className="btn sm" href="/app/new?p=report">Try Reports</Link></p>
                <div className="peek"><Live src={demoUrl({ preset: "editorial" })} title="Sample report" width={1440} height={810} /></div>
              </article>
            </div>
          </div>
        </section>

        <section className="sec" id="examples">
          <div className="wrap">
            <div className="head">
              <h2>Made with Unfold.</h2>
              <p className="lede">Eight results straight out of the product, untouched. Pick one and watch it run.</p>
            </div>
            <Examples />
          </div>
        </section>

        <section className="sec styles" id="styles">
          <div className="wrap">
            <div className="head">
              <h2>Five ready styles, or your own.</h2>
              <p className="lede">Each style plays a different animation, all made with Unfold from a few lines of text. What you see on the right is the engine running, not a picture.</p>
            </div>
            <StyleSwitch />
          </div>
        </section>

        <section className="sec">
          <div className="wrap">
            <div className="head">
              <h2>The code reads the numbers, not the AI.</h2>
              <p className="lede">In reports the AI chooses what to show and how to tell it. Every figure stays a reference to the cell it comes from: no numbers rewritten from memory.</p>
            </div>
            <Cells />
          </div>
        </section>

        <section className="end">
          <div className="wrap">
            <h2>At your next meeting, show it.</h2>
            <Link className="btn" href="/app/new">Start from a process</Link>
          </div>
        </section>
      </main>
      <footer className="foot">
        <div className="wrap">
          <Logo />
          <nav aria-label="Footer">
            <Link href="/#motion">Motion</Link>
            <Link href="/#reports">Reports</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
