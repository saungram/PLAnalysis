"""Build the single-file app: inlines engine.js and app.js into template.html -> ../index.html"""
import pathlib
import sys

src = pathlib.Path(__file__).resolve().parent
html = (src / "template.html").read_text(encoding="utf-8")
html = html.replace("/*__ENGINE__*/", (src / "engine.js").read_text(encoding="utf-8"))
html = html.replace("/*__APP__*/", (src / "app.js").read_text(encoding="utf-8"))
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else src.parent / "index.html"
out.write_text(html, encoding="utf-8", newline="\n")
print(f"wrote {out} ({len(html):,} bytes)")
