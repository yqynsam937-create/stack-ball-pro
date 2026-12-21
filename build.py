#!/usr/bin/env python3
"""Build a single self-contained HTML file (three.js inlined) -> StackBallPRO.html"""
import pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent
src = root / "src"
out = root.parent / "StackBallPRO.html"  # also copied to index.html for GitHub Pages

tpl = (src / "index.template.html").read_text(encoding="utf-8")
three = (root / "vendor" / "three.min.js").read_text(encoding="utf-8")
core = (src / "core.js").read_text(encoding="utf-8")
play = (src / "play.js").read_text(encoding="utf-8")

# drop the deprecation console.warn banner from the UMD bundle
if three.lstrip().startswith("console.warn("):
    first_nl = three.index("\n")
    first_line = three[:first_nl]
    if "deprecated" in first_line:
        three = three[first_nl + 1:]

for part in (three, core, play):
    assert "</script" not in part.lower(), "closing script tag inside payload!"

html = (tpl
        .replace("/*__THREE__*/", three)
        .replace("/*__CORE__*/", core)
        .replace("/*__PLAY__*/", play))

out.write_text(html, encoding="utf-8")
print(f"built {out}  ({len(html)/1024:.0f} KB)")
