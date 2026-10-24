import { gzipSync } from 'node:zlib';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const projectDirectory = resolve(scriptDirectory, '..');
const outputDirectory = join(projectDirectory, 'dist');
const manifest = JSON.parse(readFileSync(join(outputDirectory, '.vite', 'manifest.json'), 'utf8'));
const budget = JSON.parse(
  readFileSync(join(projectDirectory, 'performance', 'budgets.json'), 'utf8')
);

const collectGraph = entry => {
  const keys = new Set();
  const visit = key => {
    if (!manifest[key] || keys.has(key)) return;
    keys.add(key);
    (manifest[key].imports || []).forEach(visit);
  };
  visit(entry);
  return keys;
};

const assetSizes = (keys, extension, excluded = new Set()) => {
  const paths = new Set();
  for (const key of keys) {
    if (excluded.has(key)) continue;
    const item = manifest[key];
    if (!item) continue;
    if (extension === '.js' && item.file?.endsWith(extension)) paths.add(item.file);
    if (extension === '.css') {
      for (const file of item.css || []) paths.add(file);
    }
  }

  const sizes = [...paths].map(file => {
    const contents = readFileSync(join(outputDirectory, file));
    return { raw: statSync(join(outputDirectory, file)).size, gzip: gzipSync(contents).length };
  });
  return sizes.reduce(
    (total, current) => ({ raw: total.raw + current.raw, gzip: total.gzip + current.gzip }),
    { raw: 0, gzip: 0 }
  );
};

const entryKey = Object.keys(manifest).find(key => manifest[key].isEntry);
if (!entryKey) throw new Error('Vite manifest does not contain an application entry.');

const initialGraph = collectGraph(entryKey);
const initialJs = assetSizes(initialGraph, '.js');
const initialCss = assetSizes(initialGraph, '.css');
const routes = Object.keys(manifest)
  .filter(key => manifest[key].isDynamicEntry && key.startsWith('src/pages/'))
  .map(key => {
    const graph = collectGraph(key);
    const js = assetSizes(graph, '.js', initialGraph);
    const css = assetSizes(graph, '.css', initialGraph);
    return { key, js, css };
  });

console.log(
  `Initial: JS ${initialJs.raw} B (${initialJs.gzip} B gzip), CSS ${initialCss.raw} B (${initialCss.gzip} B gzip)`
);
console.log(`Routes analyzed: ${routes.length}`);

const failures = [];
if (initialJs.gzip > budget.initialJavascriptGzipBytes) {
  failures.push(
    `Initial JavaScript gzip ${initialJs.gzip} exceeds ${budget.initialJavascriptGzipBytes} bytes.`
  );
}
if (initialCss.gzip > budget.initialCssGzipBytes) {
  failures.push(`Initial CSS gzip ${initialCss.gzip} exceeds ${budget.initialCssGzipBytes} bytes.`);
}

for (const route of routes) {
  if (route.js.gzip > budget.maxRouteJavascriptGzipBytes) {
    failures.push(
      `${route.key} JavaScript gzip ${route.js.gzip} exceeds ${budget.maxRouteJavascriptGzipBytes} bytes.`
    );
  }
  if (route.css.gzip > budget.maxRouteCssGzipBytes) {
    failures.push(
      `${route.key} CSS gzip ${route.css.gzip} exceeds ${budget.maxRouteCssGzipBytes} bytes.`
    );
  }
}

const largestRoute = routes.reduce(
  (largest, route) => (route.js.gzip > largest.js.gzip ? route : largest),
  { key: 'none', js: { gzip: 0 } }
);
console.log(`Largest route: ${largestRoute.key} (${largestRoute.js.gzip} B gzip)`);

if (failures.length) {
  console.error(failures.map(failure => `- ${failure}`).join('\n'));
  process.exitCode = 1;
} else {
  console.log('Bundle budgets passed.');
}
