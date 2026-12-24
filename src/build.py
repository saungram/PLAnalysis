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
def md_to_html(md):
    """Small Markdown subset for CHANGELOG.md: ##/### headings, - bullets with continuation lines, **bold**, `code`."""
    import html as H
    out, items, para = [], [], []
    def inline(t):
        t = H.escape(t)
        t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
        return re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    def flush():
        if items: out.append("<ul>" + "".join(f"<li>{inline(x)}</li>" for x in items) + "</ul>"); items.clear()
        if para: out.append(f"<p>{inline(' '.join(para))}</p>"); para.clear()
    for line in md.splitlines():
        s = line.strip()
        if s.startswith("# "): continue
        if s.startswith("## "): flush(); out.append(f"<h6 class='v'>{inline(s[3:])}</h6>")
        elif s.startswith("### "): flush(); out.append(f"<div class='k'>{inline(s[4:])}</div>")
        elif s.startswith("- "): para and flush(); items.append(s[2:])
        elif not s: flush()
        elif items: items[-1] += " " + s
        else: para.append(s)
    flush()
    return "\n".join(out)

changelog = (src.parent / "CHANGELOG.md").read_text(encoding="utf-8")
changelog = changelog[changelog.find("\n## ") + 1:]   # drop the file's title and intro
helphtml = (src / "help.html").read_text(encoding="utf-8").replace("<!--CHANGELOG-->", md_to_html(changelog))
html = html.replace("<!--HELP-->", helphtml)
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
