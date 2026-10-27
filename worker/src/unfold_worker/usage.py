"""Conteggio dei token e del costo di ogni dashboard, in base al modello che ha risposto.

I prezzi sono quelli di listino dell'API di Anthropic in dollari per milione di token
(aggiornare qui se cambiano). La scrittura in cache costa 1,25× l'input (durata 5 minuti)
o 2× (durata 1 ora); la lettura dalla cache ha un prezzo dedicato.
"""

from __future__ import annotations

import threading
from collections.abc import Callable
from contextvars import ContextVar

# modello -> (input, output, lettura cache) in $ per milione di token
PRICES: dict[str, tuple[float, float, float]] = {
    "claude-fable-5-1": (10.0, 50.0, 0.25),
    "claude-fable-5": (10.0, 50.0, 1.0),
    "claude-opus-5-5": (4.0, 20.0, 0.20),
    "claude-opus-5": (5.0, 25.0, 0.50),
    "claude-opus-4-8": (5.0, 25.0, 0.50),
    "claude-opus-4-7": (5.0, 25.0, 0.50),
    "claude-opus-4-6": (5.0, 25.0, 0.50),
    "claude-sonnet-5-5": (2.0, 10.0, 0.20),
    "claude-sonnet-5": (2.0, 10.0, 0.20),
    "claude-sonnet-4-6": (3.0, 15.0, 0.30),
    "claude-haiku-5-5": (0.10, 0.50, 0.01),
    "claude-haiku-4-5": (1.0, 5.0, 0.10),
}


def price_for(model: str) -> tuple[float, float, float] | None:
    # il nome restituito dall'API può avere un suffisso (es. data o "@versione")
    for key in sorted(PRICES, key=len, reverse=True):
        if model == key or model.startswith(key + "-") or model.startswith(key + "@"):
            return PRICES[key]
    return None


def _n(obj, name: str) -> int:
    return int(getattr(obj, name, 0) or 0)


class Meter:
    """Somma token e costo di tutte le chiamate fatte per una dashboard."""

    def __init__(self, on_change: Callable[[dict], None] | None = None):
        self.on_change = on_change
        self.calls = 0
        self.input = self.output = self.cache_write = self.cache_read = 0
        self.cost = 0.0
        self.unpriced = False
        self.by_model: dict[str, dict] = {}
        self._lock = threading.Lock()

    def _add(self, model: str, inp: int, out: int, w5: int, w1h: int, rd: int) -> None:
        p = price_for(model)
        cost = 0.0
        if p:
            i, o, r = p
            cost = (inp * i + out * o + w5 * i * 1.25 + w1h * i * 2.0 + rd * r) / 1_000_000
        else:
            self.unpriced = True
        self.input += inp
        self.output += out
        self.cache_write += w5 + w1h
        self.cache_read += rd
        self.cost += cost
        m = self.by_model.setdefault(model, {"input": 0, "output": 0, "cache_write": 0, "cache_read": 0, "cost_usd": 0.0})
        m["input"] += inp; m["output"] += out; m["cache_write"] += w5 + w1h; m["cache_read"] += rd; m["cost_usd"] += cost

    def record(self, msg) -> None:
        """Registra l'utilizzo di una risposta (anche se poi viene scartata o fallisce)."""
        u = getattr(msg, "usage", None)
        if u is None:
            return
        with self._lock:
            self.calls += 1
            parts = [it for it in (getattr(u, "iterations", None) or []) if hasattr(it, "input_tokens")]
            for part in parts or [u]:
                model = getattr(part, "model", None) or getattr(msg, "model", "") or ""
                cc = getattr(part, "cache_creation", None)
                w5, w1h = (_n(cc, "ephemeral_5m_input_tokens"), _n(cc, "ephemeral_1h_input_tokens")) if cc else (0, 0)
                total_w = _n(part, "cache_creation_input_tokens")
                if total_w and not (w5 or w1h):
                    w5 = total_w
                self._add(model, _n(part, "input_tokens"), _n(part, "output_tokens"), w5, w1h, _n(part, "cache_read_input_tokens"))
            snapshot = self.to_dict()
        if self.on_change:
            self.on_change(snapshot)

    def to_dict(self) -> dict:
        return {
            "calls": self.calls,
            "input_tokens": self.input,
            "output_tokens": self.output,
            "cache_write_tokens": self.cache_write,
            "cache_read_tokens": self.cache_read,
            "total_tokens": self.input + self.output + self.cache_write + self.cache_read,
            "cost_usd": round(self.cost, 4),
            "cost_complete": not self.unpriced,
            "by_model": {k: {**v, "cost_usd": round(v["cost_usd"], 4)} for k, v in self.by_model.items()},
        }


# il contatore del job in corso (ogni job gira nel suo thread)
current: ContextVar[Meter | None] = ContextVar("unfold_meter", default=None)
