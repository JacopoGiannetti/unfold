"use client";

import { useState } from "react";

const ROWS: (string | number)[][] = [
  ["Channel", "Spend €", "Leads", "Customers"],
  ["Meta Ads", 18400, 1240, 186],
  ["Google Ads", 12600, 610, 134],
  ["LinkedIn", 6900, 145, 29],
  ["Email", 1200, 380, 97],
  ["Total", 39100, 2375, 446],
];
const REFS = [
  { v: "446", l: "new customers in the half-year", code: "=Campaigns!D6", cells: ["5:3"] },
  { v: "52%", l: "of leads come from Meta Ads", code: "=SHARE(Campaigns!C2,Campaigns!C6)", cells: ["1:2", "5:2"] },
  { v: "€238", l: "cost per customer on LinkedIn", code: "=DIV(Campaigns!B4,Campaigns!D4)", cells: ["3:1", "3:3"] },
];
const fmt = (v: string | number) => (typeof v === "number" ? v.toLocaleString("en-GB") : v);

/* Ogni numero del report punta a una cella: tocca un numero e vedi da dove viene. */
export default function Cells() {
  const [on, setOn] = useState(0);
  const hit = new Set(REFS[on].cells);
  return (
    <div className="cells">
      <div className="sheet">
        <table>
          <caption>Sample data, sheet “Campaigns”</caption>
          <thead><tr><th /><th>A</th><th>B</th><th>C</th><th>D</th></tr></thead>
          <tbody>
            {ROWS.map((r, i) => (
              <tr key={i}>
                <th>{i + 1}</th>
                {r.map((c, j) => <td key={j} className={hit.has(`${i}:${j}`) ? "hit" : ""}>{fmt(c)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="refs">
        {REFS.map((r, i) => (
          <button key={r.code} type="button" className="ref" aria-pressed={on === i} onClick={() => setOn(i)} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)}>
            <span className="l">{r.l}</span><span className="v">{r.v}</span>
            <code>{r.code}</code>
          </button>
        ))}
      </div>
    </div>
  );
}
