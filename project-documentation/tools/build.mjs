// Rebuilds diagrams/*.mmd, html/*.html and pdf/*.pdf from the markdown files.
// Usage: node tools/build.mjs [--no-pdf]   (run from the documentation folder)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const docs = [
  ['01-system-architecture', 'System Architecture', 'EMS-01-System-Architecture'],
  ['02-system-flow', 'System Flow', 'EMS-02-System-Flow'],
  ['03-modules', 'Modules and Features', 'EMS-03-Modules-and-Features'],
  ['04-roles', 'Roles and Role Flows', 'EMS-04-Roles-and-Role-Flows'],
];

// 1. Extract Mermaid sources.
rmSync(join(root, 'diagrams'), { recursive: true, force: true });
mkdirSync(join(root, 'diagrams'), { recursive: true });
let count = 0;
const sources = docs.map(([file, title, pdf]) => {
  const md = readFileSync(join(root, `${file}.md`), 'utf8').replace(/\r\n/g, '\n');
  let n = 0;
  for (const m of md.matchAll(/```mermaid\n([\s\S]*?)```/g)) {
    n += 1;
    count += 1;
    writeFileSync(join(root, 'diagrams', `${file}-${String(n).padStart(2, '0')}.mmd`), m[1]);
  }
  return { file, title, pdf, md };
});
console.log(`Extracted ${count} diagrams`);

// 2. HTML pages (markdown embedded, libraries local, works offline).
const buildPage = (list, pageTitle, standalone) => {
  const data = JSON.stringify(list).replace(/</g, '\\u003c');
  const all = JSON.stringify(sources.map(({ file, title }) => ({ file, title }))).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${pageTitle}</title>
<style>
  :root { --fg:#1f2430; --muted:#5b6475; --line:#dfe3ea; --accent:#2f5bea; --bg:#fff; --soft:#f5f7fb; }
  * { box-sizing: border-box; }
  body { margin:0; font:15px/1.6 system-ui,Segoe UI,Roboto,sans-serif; color:var(--fg); background:var(--bg); }
  nav { position:fixed; inset:0 auto 0 0; width:250px; padding:20px 16px; background:var(--soft); border-right:1px solid var(--line); overflow:auto; }
  nav h1 { font-size:16px; margin:0 0 12px; }
  nav a { display:block; padding:6px 8px; color:var(--fg); text-decoration:none; border-radius:6px; font-size:14px; }
  nav a:hover { background:#e5ebfd; color:var(--accent); }
  nav a.sub { padding-left:20px; color:var(--muted); font-size:13px; }
  main { margin-left:250px; max-width:1000px; padding:32px 40px 80px; }
  section.doc { padding-bottom:24px; }
  h1,h2,h3 { line-height:1.25; }
  h2 { margin-top:2em; border-bottom:1px solid var(--line); padding-bottom:6px; }
  table { border-collapse:collapse; width:100%; margin:12px 0; font-size:14px; }
  th,td { border:1px solid var(--line); padding:6px 10px; text-align:left; vertical-align:top; }
  th { background:var(--soft); }
  code { background:var(--soft); padding:1px 5px; border-radius:4px; font-size:13px; }
  pre { background:var(--soft); padding:12px; overflow:auto; border-radius:6px; }
  .mermaid { text-align:center; margin:18px 0; overflow:auto; }
  .mermaid svg { max-width:100%; height:auto; }
  @media (max-width:800px) { nav { position:static; width:auto; } main { margin:0; padding:20px; } }
  @media print {
    nav { display:none; } main { margin:0; max-width:none; padding:0; }
    section.doc { break-before:page; } section.doc:first-of-type { break-before:auto; }
    h2, h3 { break-after:avoid; } .mermaid, table { break-inside:avoid; }
    @page { margin:14mm; }
  }
</style></head>
<body>
<nav id="nav"><h1>EMS Documentation</h1></nav>
<main id="main"></main>
<script src="marked.umd.js"></script>
<script src="mermaid.min.js"></script>
<script>
const DOCS = ${data}; const ALL = ${all}; const STANDALONE = ${standalone};
const main = document.getElementById('main'), nav = document.getElementById('nav');
if (STANDALONE) {
  const back = document.createElement('a'); back.href = 'index.html'; back.textContent = 'All documents'; nav.appendChild(back);
  for (const o of ALL) {
    if (o.file === DOCS[0].file) continue;
    const l = document.createElement('a'); l.href = o.file + '.html'; l.textContent = o.title; l.className = 'sub'; nav.appendChild(l);
  }
  nav.appendChild(document.createElement('hr'));
}
for (const d of DOCS) {
  const sec = document.createElement('section');
  sec.className = 'doc'; sec.id = d.file;
  const div = document.createElement('div');
  div.innerHTML = marked.parse(d.md).replace(/<pre><code class="language-mermaid">([\\s\\S]*?)<\\/code><\\/pre>/g,
    (_, c) => '<pre class="mermaid">' + c + '</pre>');
  sec.appendChild(div); main.appendChild(sec);
  const a = document.createElement('a'); a.href = '#' + d.file; a.textContent = d.title; nav.appendChild(a);
  div.querySelectorAll('h2').forEach((h, i) => {
    h.id = d.file + '-' + i;
    const s = document.createElement('a'); s.href = '#' + h.id; s.className = 'sub'; s.textContent = h.textContent; nav.appendChild(s);
  });
}
mermaid.initialize({ startOnLoad: false, securityLevel: 'loose', flowchart: { useMaxWidth: true, htmlLabels: true } });
(async () => {
  const nodes = [...document.querySelectorAll('pre.mermaid')];
  let failed = 0;
  for (let i = 0; i < nodes.length; i++) {
    const pre = nodes[i];
    const holder = document.createElement('div'); holder.className = 'mermaid';
    try {
      const { svg } = await mermaid.render('diagram-' + i, pre.textContent);
      holder.innerHTML = svg;
    } catch (e) { failed++; holder.textContent = 'Diagram error: ' + e.message; console.error(e); }
    pre.replaceWith(holder);
  }
  document.body.dataset.rendered = failed ? 'error' : 'true';
})();
</script>
</body></html>`;
};
writeFileSync(join(root, 'html', 'index.html'), buildPage(sources, 'EMS Documentation', false));
for (const d of sources) {
  writeFileSync(join(root, 'html', `${d.file}.html`), buildPage([d], `EMS - ${d.title}`, true));
}
console.log('Wrote html/index.html and one page per document');

// 3. One PDF per document via headless Chrome/Edge.
if (!process.argv.includes('--no-pdf')) {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ];
  const browser = candidates.find(existsSync);
  if (!browser) throw new Error('Chrome or Edge not found; open html/*.html and print to PDF instead.');
  rmSync(join(root, 'pdf'), { recursive: true, force: true });
  mkdirSync(join(root, 'pdf'), { recursive: true });
  for (const d of sources) {
    execFileSync(
      browser,
      [
        '--headless=new', '--disable-gpu', '--no-pdf-header-footer',
        '--virtual-time-budget=40000',
        `--print-to-pdf=${join(root, 'pdf', `${d.pdf}.pdf`)}`,
        pathToFileURL(join(root, 'html', `${d.file}.html`)).href,
      ],
      { stdio: ['ignore', 'ignore', 'ignore'] }
    );
    console.log(`Wrote pdf/${d.pdf}.pdf`);
  }
}
