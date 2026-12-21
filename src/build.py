"""Build the app.

Inlines engine.js and app.js into template.html and writes ../index.html (single
file, also works when opened from disk), plus ../sw.js, the offline service worker
used when the app is served over https and installed.
"""
import hashlib
import pathlib
import re
import sys

src = pathlib.Path(__file__).resolve().parent
root = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else src.parent
html = (src / "template.html").read_text(encoding="utf-8")
html = html.replace("/*__ENGINE__*/", (src / "engine.js").read_text(encoding="utf-8"))
html = html.replace("/*__APP__*/", "\n".join((src / n).read_text(encoding="utf-8") for n in ["comtrade_in.js", "app.js", "analysis.js", "records.js", "extras.js"]))
(root / "index.html").write_text(html, encoding="utf-8", newline="\n")

version = re.search(r'ENGINE_VERSION = "([^"]+)"', html).group(1)
h = hashlib.sha256(html.encode("utf-8"))
for f in sorted((src.parent / "icons").glob("*")) + [src.parent / "manifest.webmanifest"]:
    if f.exists():
        h.update(f.read_bytes())
build = f"{version}-{h.hexdigest()[:10]}"
sw = (src / "sw.template.js").read_text(encoding="utf-8").replace("__BUILD__", build)
(root / "sw.js").write_text(sw, encoding="utf-8", newline="\n")
print(f"wrote {root / 'index.html'} ({len(html):,} bytes) and sw.js (cache plas-{build})")
