"""Dati dei report: i numeri si leggono dai fogli con il codice, non passano dal modello.

Il modello vede la griglia (con gli indirizzi delle celle) e nello storyboard scrive riferimenti
al posto dei numeri: "=Vendite!B2:B13", "=SUM(Vendite!B2:B13)", oppure dentro un testo
"{=Vendite!B14|0}". Qui i riferimenti vengono sostituiti con i valori veri. Lo storyboard con i
riferimenti resta salvato: con un file nuovo dalla stessa struttura la dashboard si rigenera
senza altre chiamate al modello.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import re
from dataclasses import dataclass, field

from .extract import Upload

SHEET_EXT = {".xlsx", ".xlsm", ".csv", ".tsv"}
MAX_ROWS, MAX_COLS, MAX_SHEETS, MAX_CHARS = 80, 26, 8, 60_000
LABEL_KEYS = {"categories", "label", "labels", "name", "title", "lanes", "headers", "k"}


class RefError(ValueError):
    pass


class UserRefError(RefError):
    """Messaggio già scritto per l'utente: explain() lo lascia passare così com'è."""


@dataclass
class Sheet:
    name: str
    rows: list[list] = field(default_factory=list)

    def cell(self, col: int, row: int):
        if row < 0 or row >= len(self.rows) or col < 0 or col >= len(self.rows[row]):
            return None
        return self.rows[row][col]


@dataclass
class Workbook:
    sheets: list[Sheet] = field(default_factory=list)

    def sheet(self, name: str) -> Sheet:
        key = name.strip().lower()
        for s in self.sheets:
            if s.name.strip().lower() == key:
                return s
        raise RefError(f"Sheet '{name}' does not exist. Sheets: {', '.join(s.name for s in self.sheets)}")

    def __bool__(self) -> bool:
        return any(s.rows for s in self.sheets)


# ---------------------------------------------------------------- lettura
def _num(v: str):
    """Numero scritto come testo in un CSV: 1.234,5 · 1,234.5 · 12% · € 40."""
    t = v.strip().replace(" ", "").replace(" ", "")
    pct = t.endswith("%")
    t = t.rstrip("%").lstrip("€$£").rstrip("€$£")
    if not re.fullmatch(r"[-+]?[\d.,]+", t) or not re.search(r"\d", t):
        return v.strip()
    if "," in t and "." in t:
        t = t.replace(".", "").replace(",", ".") if t.rfind(",") > t.rfind(".") else t.replace(",", "")
    elif "," in t:
        t = t.replace(",", ".") if re.fullmatch(r"[-+]?\d+,\d{1,2}", t) or t.count(",") == 1 and not re.fullmatch(r"[-+]?\d{1,3},\d{3}", t) else t.replace(",", "")
    elif t.count(".") > 1 or re.fullmatch(r"[-+]?\d{1,3}\.\d{3}", t):
        t = t.replace(".", "")
    try:
        n = float(t)
    except ValueError:
        return v.strip()
    n = n / 100 if pct else n
    return int(n) if n.is_integer() and not pct else n


def _csv(f: Upload) -> Sheet:
    text = f.data.decode("utf-8-sig", "ignore")
    try:
        dialect = csv.Sniffer().sniff(text[:4000], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel_tab if f.ext == ".tsv" else csv.excel
    rows = [[_num(c) if c.strip() else None for c in r] for r in csv.reader(io.StringIO(text), dialect)]
    return Sheet(re.sub(r"\.[^.]+$", "", f.name)[:31] or "Dati", rows)


def _xlsx(f: Upload) -> list[Sheet]:
    import openpyxl

    wb = openpyxl.load_workbook(io.BytesIO(f.data), data_only=True, read_only=True)
    out = []
    for ws in wb.worksheets[:MAX_SHEETS]:
        if ws.sheet_state != "visible":
            continue
        rows = [list(r) for r in ws.iter_rows(max_row=2000, max_col=60, values_only=True)]
        while rows and all(c is None for c in rows[-1]):
            rows.pop()
        if rows:
            out.append(Sheet(ws.title, rows))
    return out


def load(files: list[Upload]) -> tuple[Workbook, list[str]]:
    wb, notes = Workbook(), []
    for f in files:
        try:
            if f.ext in (".xlsx", ".xlsm"):
                wb.sheets += _xlsx(f)
            elif f.ext in (".csv", ".tsv"):
                wb.sheets.append(_csv(f))
        except Exception as e:
            notes.append(f"{f.name}: I could not read the data ({e.__class__.__name__}).")
    seen: dict[str, int] = {}
    for s in wb.sheets:                 # nomi unici, altrimenti un riferimento sarebbe ambiguo
        k = s.name.lower()
        seen[k] = seen.get(k, 0) + 1
        if seen[k] > 1:
            s.name = f"{s.name} {seen[k]}"
    return wb, notes


# ---------------------------------------------------------------- griglia per il modello
def _col(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def _show(v) -> str:
    if v is None:
        return ""
    if isinstance(v, (dt.datetime, dt.date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, float):
        return f"{v:.6g}"
    return str(v).replace("\n", " ").replace("|", "/")[:40]


def describe(wb: Workbook) -> str:
    """Le tabelle come griglie con lettere di colonna e numeri di riga, per scrivere i riferimenti."""
    parts = []
    for s in wb.sheets:
        rows = s.rows[:MAX_ROWS]
        width = min(MAX_COLS, max((max((i + 1 for i, c in enumerate(r) if c is not None), default=0) for r in rows), default=0))
        lines = [f'Sheet "{s.name}" — {len(s.rows)} rows' + (f" (first {MAX_ROWS} shown)" if len(s.rows) > MAX_ROWS else ""),
                 "    | " + " | ".join(_col(c) for c in range(width))]
        for i, r in enumerate(rows, 1):
            lines.append(f"{i:>3} | " + " | ".join(_show(r[c] if c < len(r) else None) for c in range(width)))
        parts.append("\n".join(lines))
    return "\n\n".join(parts)[:MAX_CHARS]


# ---------------------------------------------------------------- riferimenti
_REF = re.compile(r"\s*(?:'([^']+)'|([^\s!'(),:|{}]+))!\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?\s*")
_FUNCS = {"SUM", "AVG", "MIN", "MAX", "COUNT", "DELTA", "PCT", "SHARE", "DIV", "TEXT"}


def _colnum(letters: str) -> int:
    n = 0
    for ch in letters.upper():
        n = n * 26 + ord(ch) - 64
    return n - 1


def _numbers(vals: list, where: str) -> list[float]:
    out = [v for v in vals if isinstance(v, (int, float)) and not isinstance(v, bool)]
    if not out:
        raise RefError(f"{where} has no numbers")
    return out


class _Parser:
    def __init__(self, src: str, wb: Workbook):
        self.s, self.i, self.wb = src, 0, wb

    def fail(self, why: str):
        raise RefError(f"Bad reference '={self.s}': {why}")

    def expr(self):
        m = re.match(r"\s*([A-Za-z]+)\s*\(", self.s[self.i:])
        if m and m.group(1).upper() in _FUNCS:
            name = m.group(1).upper()
            self.i += m.end()
            args = [self.expr()]
            while self.s[self.i:self.i + 1] == ",":
                self.i += 1
                args.append(self.expr())
            if self.s[self.i:self.i + 1] != ")":
                self.fail("missing ')'")
            self.i += 1
            self.i += len(self.s[self.i:]) - len(self.s[self.i:].lstrip())
            return self.call(name, args)
        m = re.match(r"\s*[-+]?\d+(?:\.\d+)?\s*", self.s[self.i:])
        if m and not _REF.match(self.s, self.i):
            self.i += m.end()
            return float(m.group(0))
        m = _REF.match(self.s, self.i)
        if not m:
            self.fail("expected Sheet!A1, Sheet!A1:B9 or SUM/AVG/MIN/MAX/COUNT/DELTA/PCT/SHARE/DIV/TEXT(...)")
        self.i = m.end()
        sheet = self.wb.sheet(m.group(1) or m.group(2))
        c0, r0 = _colnum(m.group(3)), int(m.group(4)) - 1
        if not m.group(5):
            v = sheet.cell(c0, r0)
            if v is None:
                raise RefError(f"Cell {sheet.name}!{m.group(3).upper()}{m.group(4)} is empty")
            return v
        c1, r1 = _colnum(m.group(5)), int(m.group(6)) - 1
        c0, c1, r0, r1 = min(c0, c1), max(c0, c1), min(r0, r1), max(r0, r1)
        if (c1 - c0 + 1) * (r1 - r0 + 1) > 400:
            self.fail("range too large (max 400 cells)")
        vals = [sheet.cell(c, r) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1)]
        if all(v is None for v in vals):
            raise RefError(f"Range {m.group(0).strip()} is empty")
        return vals

    def call(self, name: str, args: list):
        flat = [v for a in args for v in (a if isinstance(a, list) else [a])]
        if name == "TEXT":
            return [_label(v) for v in flat] if any(isinstance(a, list) for a in args) else _label(flat[0])
        if name == "COUNT":
            return len([v for v in flat if v is not None])
        nums = _numbers(flat, name)
        if name == "SUM":
            return sum(nums)
        if name == "AVG":
            return sum(nums) / len(nums)
        if name == "MIN":
            return min(nums)
        if name == "MAX":
            return max(nums)
        if len(args) != 2 or any(isinstance(a, list) for a in args):
            self.fail(f"{name} takes two single values, e.g. {name}(Sheet!B3,Sheet!B2)")
        a, b = _numbers([args[0]], name)[0], _numbers([args[1]], name)[0]
        if name == "DELTA":
            return a - b
        if b == 0:
            self.fail("division by zero")
        return (a - b) / abs(b) * 100 if name == "PCT" else a / b if name == "DIV" else a / b * 100


def evaluate(src: str, wb: Workbook):
    p = _Parser(src.strip(), wb)
    v = p.expr()
    if p.i < len(p.s):
        p.fail(f"unexpected '{p.s[p.i:][:12]}'")
    return v


def _label(v) -> str:
    if v is None:
        return ""
    if isinstance(v, dt.datetime) and (v.hour or v.minute):
        return v.strftime("%d/%m/%Y %H:%M")
    if isinstance(v, (dt.datetime, dt.date)):
        return v.strftime("%m/%Y") if v.day == 1 else v.strftime("%d/%m/%Y")
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def fmt(v, spec: str = "", lang: str = "it") -> str:
    """Numero come lo scriverebbe una persona: separatori della lingua, pochi decimali."""
    if not isinstance(v, (int, float)) or isinstance(v, bool):
        return _label(v)
    spec = spec.strip().lower()
    pct = spec.startswith("pct")
    if pct:
        v, spec = v * 100, spec[3:].strip(":")
    if spec.isdigit():
        dec = min(int(spec), 4)
    else:
        a = abs(v)
        dec = 0 if float(v).is_integer() or a >= 100 else 1 if a >= 10 else 2
    s = f"{v:,.{dec}f}"
    if lang[:2] in ("it", "es", "de", "pt", "nl"):
        s = s.replace(",", "\u0000").replace(".", ",").replace("\u0000", ".")
    elif lang[:2] == "fr":
        s = s.replace(",", " ").replace(".", ",")
    return s + ("%" if pct else "")


_INLINE = re.compile(r"\{=([^{}|]+)(?:\|([^{}]*))?\}")


def _clean(v):
    if isinstance(v, float):
        return round(v, 6)
    return v


def resolve(node, wb: Workbook, lang: str = "it", key: str | None = None, used: set[str] | None = None):
    """Copia di `node` con ogni riferimento sostituito dal valore letto dai fogli."""
    used = used if used is not None else set()
    if isinstance(node, dict):
        return {k: resolve(v, wb, lang, k, used) for k, v in node.items()}
    if isinstance(node, list):
        out = []
        for item in node:
            r = resolve(item, wb, lang, key, used)
            # un intervallo dentro una lista (["=Foglio!B2:B7"]) diventa la lista stessa
            if isinstance(item, str) and item.startswith("=") and "!" in item and isinstance(r, list):
                out.extend(r)
            else:
                out.append(r)
        return out
    if not isinstance(node, str) or key in ("code", "svg", "brief"):
        return node
    if node.startswith("=") and "!" in node:
        used.add(node)
        v = evaluate(node[1:], wb)
        if key in LABEL_KEYS:
            return [_label(x) for x in v] if isinstance(v, list) else _label(v)
        return [_clean(x) for x in v if x is not None] if isinstance(v, list) else _clean(v)
    if "{=" in node:
        def sub(m: re.Match) -> str:
            used.add("=" + m.group(1).strip())
            v = evaluate(m.group(1), wb)
            if isinstance(v, list):
                raise RefError(f"'{{={m.group(1)}}}' inside a text must be one value, not a range")
            return fmt(v, m.group(2) or "", lang)
        return _INLINE.sub(sub, node)
    return node


def has_refs(node) -> bool:
    if isinstance(node, dict):
        return any(has_refs(v) for v in node.values())
    if isinstance(node, list):
        return any(has_refs(v) for v in node)
    return isinstance(node, str) and (node.startswith("=") and "!" in node or "{=" in node)


def explain(e: Exception) -> str:
    """Un errore di riferimento detto a chi ha caricato il file (i messaggi originali sono per il modello)."""
    msg = str(e)
    m = re.match(r"Sheet '(.+?)' does not exist", msg)
    if m:
        return f"The new file is missing the sheet \"{m.group(1)}\". It needs the same structure as the original."
    m = re.match(r"Cell (\S+) is empty", msg)
    if m:
        return f"In the new file, cell {m.group(1)} is empty, but the report uses it."
    m = re.match(r"Range (\S+) is empty", msg)
    if m:
        return f"In the new file, range {m.group(1)} is empty, but the report uses it."
    if "has no numbers" in msg:
        return "One of the cells the report uses now has text instead of a number."
    return msg if isinstance(e, UserRefError) else "The new file does not have the same structure as the original."
