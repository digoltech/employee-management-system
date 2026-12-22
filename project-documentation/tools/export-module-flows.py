"""Export only the new module-flow guide; preserve existing documentation exports."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from urllib.parse import unquote, urlsplit
from datetime import datetime, timezone
import argparse
import base64
import hashlib
import html
import json
import re
import subprocess

import markdown
import pymupdf
from playwright.sync_api import sync_playwright

DOCS = Path(__file__).resolve().parents[1]
ROOT = DOCS.parent
SOURCE = DOCS / "05-module-flows.md"
CSS = """
:root { color-scheme: light; --ink:#19362e; --accent:#a32932; }
* { box-sizing:border-box; }
body { margin:0; color:#25382f; background:#f1f4f0; font:15px/1.65 'Segoe UI',Arial,sans-serif; }
main { max-width:1120px; margin:28px auto; padding:45px 56px; background:white; border-top:6px solid var(--accent); }
.brand { color:var(--accent); font-size:11px; font-weight:700; letter-spacing:2px; text-transform:uppercase; }
h1,h2,h3 { color:var(--ink); line-height:1.25; }
h1 { font-size:35px; margin:14px 0 23px; }
h2 { font-size:23px; border-bottom:1px solid #d9e2da; padding-bottom:8px; margin:35px 0 16px; }
h3 { font-size:17px; margin:24px 0 10px; }
a { color:#8c2630; text-decoration:none; overflow-wrap:anywhere; }
a:hover { text-decoration:underline; }
p,li { overflow-wrap:anywhere; }
code { font:0.86em/1.5 Consolas,'Courier New',monospace; background:#f0f4f0; padding:1px 4px; overflow-wrap:anywhere; }
pre { background:#f0f4f0; padding:15px; border-left:3px solid #729183; white-space:pre-wrap; overflow-wrap:anywhere; }
pre code { padding:0; background:transparent; }
table { width:100%; border-collapse:collapse; font-size:12px; margin:18px 0; table-layout:fixed; }
th { text-align:left; background:#e5eee6; color:var(--ink); }
td,th { border:1px solid #d3ddd5; padding:8px 9px; vertical-align:top; overflow-wrap:anywhere; }
tr:nth-child(even) td { background:#f8faf7; }
.diagram { margin:22px 0; padding:16px; border:1px solid #d6e0d7; background:#fcfdfb; text-align:center; break-inside:avoid; }
.diagram img { display:block; width:100%; height:auto; max-height:650px; object-fit:contain; }
figcaption { font-size:11px; color:#5a6d61; margin-top:8px; }
.toc { border-left:3px solid #a32932; background:#f8faf7; padding:14px 20px; font-size:13px; margin:22px 0; }
.toc ul { margin:3px 0; }
.toc>ul>li>ul { display:none; }
.library { display:flex; gap:18px; flex-wrap:wrap; font-size:12px; border-bottom:1px solid #dde4db; padding-bottom:15px; }
@page { size:A4; margin:17mm 14mm 19mm; }
@media print {
  body { background:white; font-size:9pt; line-height:1.48; }
  main { max-width:none; margin:0; padding:0; border-top:3px solid var(--accent); }
  .brand { margin-top:8px; font-size:8pt; }
  h1 { font-size:25pt; margin:12px 0 18px; }
  h2 { font-size:15pt; margin:22px 0 10px; break-after:avoid; }
  h3 { font-size:11pt; break-after:avoid; }
  .module-heading { break-before:page; }
  p { orphans:3; widows:3; }
  li { margin-bottom:3px; }
  pre { font-size:7.8pt; padding:9px; }
  table { font-size:7.4pt; line-height:1.4; margin:12px 0; }
  td,th { padding:5px 6px; }
  thead { display:table-header-group; }
  tr { break-inside:avoid; }
  .diagram { padding:9px; margin:15px 0; }
  .diagram img { max-height:145mm; }
  .toc { font-size:8pt; padding:8px 14px; }
  .library { display:none; }
  a { color:#4a6055; }
}
"""


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", newline="\n")


def local_links(files):
    checked = 0
    broken = []
    for file in files:
        source = re.sub(r"```.*?```", "", file.read_text(encoding="utf-8"), flags=re.S)
        for ref in re.findall(r"\]\(((?:[^()\n]|\([^()\n]*\))+)\)", source):
            if ref.startswith("#") or re.match(r"^[a-z]+:", ref, re.I):
                continue
            checked += 1
            if not (file.parent / unquote(ref.split("#")[0])).exists():
                broken.append(f"{file.name}: {ref}")
    if broken:
        raise ValueError("Broken Markdown links: " + json.dumps(broken))
    return checked


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = []
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.add(attrs["id"])
        if tag == "a" and "href" in attrs:
            self.refs.append(attrs["href"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mermaid-cli", type=Path, required=True)
    parser.add_argument("--browser", type=Path, required=True)
    args = parser.parse_args()
    for path in [args.browser, args.mermaid_cli]:
        if not path.exists():
            raise ValueError(f"Missing tool: {path}")
    source = SOURCE.read_text(encoding="utf-8")
    title = re.search(r"^# (.+)", source, re.M).group(1)
    brand = title.split("|")[0].strip()
    blocks = re.findall(r"```mermaid\s*\n(.*?)```", source, re.S)
    config = DOCS / "tools/puppeteer.local.json"
    write(config, json.dumps({"executablePath": str(args.browser), "args": ["--no-sandbox"]}))
    diagrams = []
    for n, block in enumerate(blocks, 1):
        path = DOCS / f"diagrams/05-{n:02}.mmd"
        content = block.rstrip() + "\n"
        if not path.exists() or path.read_text(encoding="utf-8") != content:
            write(path, content)
        diagrams.append(path)

    def render(path):
        output = path.with_suffix(".svg")
        if output.exists() and output.stat().st_mtime >= max(path.stat().st_mtime, (DOCS / "tools/mermaid-config.json").stat().st_mtime):
            return output
        command = ["node", str(args.mermaid_cli), "-i", str(path), "-o", str(output), "-b", "transparent", "-t", "neutral", "--size", "1600", "-p", str(config), "-c", str(DOCS / "tools/mermaid-config.json"), "-q"]
        result = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if result.returncode:
            raise RuntimeError(f"{path.name}: {result.stderr} {result.stdout}")
        return output

    with ThreadPoolExecutor(max_workers=2) as pool:
        for result in pool.map(render, diagrams):
            print(f"{brand}: rendered {result.name}", flush=True)
    counter = 0

    def picture(match):
        nonlocal counter
        path = diagrams[counter].with_suffix(".svg")
        counter += 1
        data = base64.b64encode(path.read_bytes()).decode()
        return f'\n<figure class="diagram"><img alt="Module flow {counter}" src="data:image/svg+xml;base64,{data}"><figcaption>Figure 05-{counter:02}</figcaption></figure>\n'

    source = re.sub(r"```mermaid\s*\n(.*?)```", picture, source, flags=re.S)
    md = markdown.Markdown(extensions=["tables", "fenced_code", "toc", "sane_lists"], extension_configs={"toc": {"toc_depth": "2-2"}})
    body = md.convert(source)
    body = re.sub(r'<h2 id="(\d+-[^"\n]+)">', r'<h2 class="module-heading" id="\1">', body)

    def fix_link(match):
        ref = html.unescape(match.group(1))
        if re.match(r"^[a-z]+:", ref, re.I) or ref.startswith("#"):
            return match.group(0)
        parts = urlsplit(ref)
        relative = parts.path
        sibling = DOCS / "html" / Path(relative).with_suffix(".html")
        if "/" not in relative and relative.endswith(".md") and sibling.exists():
            target = str(Path(relative).with_suffix(".html"))
        else:
            target = "../" + relative
        if parts.fragment:
            target += "#" + parts.fragment
        return f'href="{html.escape(target, quote=True)}"'

    body = re.sub(r'href="([^"]+)"', fix_link, body)
    end = body.index("</h1>") + 5
    body = body[:end] + '<nav class="toc"><strong>Contents</strong>' + md.toc + "</nav>" + body[end:]
    nav = '<nav class="library"><a href="index.html">Documentation library</a><a href="../05-module-flows.md">Markdown source</a><a href="../pdf/05-module-flows.pdf">PDF</a></nav>'
    write(DOCS / "html/05-module-flows.html", f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(title)}</title><style>{CSS}</style></head><body><main>{nav}<div class="brand">{html.escape(brand)} / Project documentation</div>{body}</main></body></html>')
    cards = []
    for file in sorted(DOCS.glob("0[1-9]-*.md")):
        label = file.read_text(encoding="utf-8").splitlines()[0].lstrip("# ")
        cards.append(f'<li><a href="{file.stem}.html">{html.escape(label)}</a> - <a href="../{file.name}">Markdown</a> - <a href="../pdf/{file.stem}.pdf">PDF</a></li>')
    write(DOCS / "html/index.html", f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(brand)} documentation</title><style>{CSS}</style></head><body><main><div class="brand">{html.escape(brand)}</div><h1>Project documentation</h1><ul>{"".join(cards)}</ul><p><a href="../README.md">Reading guide and export instructions</a></p><p>The fifth document traces current module conditions, backward/forward navigation, errors and saved effects. The earlier four exports are preserved.</p></main></body></html>')
    pdf = DOCS / "pdf/05-module-flows.pdf"
    pdf.parent.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=str(args.browser), headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.goto((DOCS / "html/05-module-flows.html").as_uri(), wait_until="load")
        page.evaluate("document.fonts.ready")
        bad_images = page.locator("img").evaluate_all("xs => xs.filter(x => !x.complete || !x.naturalWidth).length")
        overflow = page.evaluate("Math.max(0, document.documentElement.scrollWidth - innerWidth)")
        if bad_images or overflow > 1:
            raise ValueError(f"HTML rendering problem: images={bad_images}, overflow={overflow}")
        page.emulate_media(media="print")
        page.pdf(path=str(pdf), format="A4", print_background=True, prefer_css_page_size=True, display_header_footer=True,
                 header_template="<div></div>", footer_template=f'<div style="width:100%;font-size:8px;color:#617567;margin:0 14mm;display:flex;justify-content:space-between"><span>{html.escape(brand)} / Module flows</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
                 margin={"top": "17mm", "right": "14mm", "bottom": "19mm", "left": "14mm"})
        browser.close()
    document = pymupdf.open(pdf)
    text = "\n".join(page.get_text() for page in document)
    if brand not in text or not text.strip():
        raise ValueError("PDF text missing")
    bounds = []
    for n, page in enumerate(document):
        for block in page.get_text("blocks"):
            if block[0] < -1 or block[1] < -1 or block[2] > page.rect.width + 1 or block[3] > page.rect.height + 1:
                bounds.append(n + 1)
    if bounds:
        raise ValueError(f"Text outside PDF page: {bounds}")
    report_path = DOCS / "tools/module-flow-validation.json"
    if not report_path.exists():
        write(report_path, "{}\n")
    count = local_links([SOURCE, DOCS / "README.md", DOCS / "tools/README.md"])
    html_count = 0
    for file in [DOCS / "html/05-module-flows.html", DOCS / "html/index.html"]:
        links = Links()
        links.feed(file.read_text(encoding="utf-8"))
        for ref in links.refs:
            if re.match(r"^[a-z]+:", ref, re.I):
                continue
            parts = urlsplit(ref)
            target = file.parent / unquote(parts.path) if parts.path else file
            if not target.exists():
                raise ValueError(f"Missing HTML link {file.name}: {ref}")
            if not parts.path and parts.fragment and unquote(parts.fragment) not in links.ids:
                raise ValueError(f"Missing contents anchor {ref}")
            html_count += 1
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    write(DOCS / "tools/module-flow-validation.json", json.dumps({
        "project": brand, "generated_at_utc": datetime.now(timezone.utc).isoformat(), "baseline_commit": sha,
        "scope": "Current working tree, including existing uncommitted source edits",
        "module_sections": len(re.findall(r"^## \d+\.", SOURCE.read_text(encoding="utf-8"), re.M)),
        "diagrams_rendered": len(diagrams), "local_markdown_links_checked": count, "local_html_links_checked": html_count,
        "broken_links": [], "broken_images": bad_images, "html_horizontal_overflow_px": overflow,
        "pdf_pages": len(document), "pdf_sha256": hashlib.sha256(pdf.read_bytes()).hexdigest(),
        "source_sha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(), "pdf_text_outside_page_bounds": [],
        "application_tests_rerun": False, "production_verified": False,
        "visual_review": {"completed": False, "instruction": "Inspect rendered PDF diagrams/tables and record final coverage."},
    }, indent=2) + "\n")
    print(f"{brand}: exported {len(document)} PDF pages, {len(diagrams)} diagrams, {count} Markdown links and {html_count} HTML links", flush=True)


if __name__ == "__main__":
    main()
