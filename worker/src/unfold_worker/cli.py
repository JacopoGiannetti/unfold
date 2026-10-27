"""Riga di comando: `unfold render` (solo impaginazione) e `unfold run` (pipeline completa)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .render import render
from .spec import Story, Theme


def main() -> None:
    ap = argparse.ArgumentParser(prog="unfold")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render", help="Impagina uno storyboard JSON già pronto")
    r.add_argument("story", type=Path)
    r.add_argument("--theme", type=Path)
    r.add_argument("-o", "--out", type=Path, default=Path("out.html"))
    r.add_argument("--motion", default="full", choices=["off", "subtle", "full"])
    args = ap.parse_args()

    if args.cmd == "render":
        story = Story.model_validate_json(args.story.read_text(encoding="utf-8"))
        theme = Theme.model_validate_json(args.theme.read_text(encoding="utf-8")) if args.theme else Theme()
        args.out.write_text(render(story, theme, motion=args.motion), encoding="utf-8")
        print(f"Scritto {args.out} ({args.out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
