// Size budget: fails when a published bundle, or what one import costs an app, grows past its gzip
// budget. Run after `bun run build`.
//
//   bun run check:size
//
// - Imports: `import { LineChart } from 'cybercore-charts'` on its own, bundled the way an app does
//   (tree-shaken, minified, peers left out). These are the numbers users pay, so a new chart must
//   not move them: when it does, it leaked into code every chart loads, or an entry has a
//   top-level side effect that keeps the rest alive. Every exported chart needs a budget here.
// - ESM: dist/cybercore-charts.esm.js plus every chunk it imports, i.e. what a bundler pulls
//   in for `import … from 'cybercore-charts'` before tree-shaking (unminified, as published).
// - UMD: dist/cybercore-charts.umd.min.js, the CDN file.
//
// Raising a budget is a deliberate, reviewed change to this file: say in the pull request what
// the extra bytes buy.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

import { rolldown } from 'rolldown';

const DIST = resolve(import.meta.dirname, '../dist');
const BUDGETS = [
  // Ten charts since 1.0, five before. What one page pays is in IMPORT_BUDGETS: importing a chart
  // brings none of the others. Only a script tag (UMD) and createChart() load them all.
  { name: 'ESM', entry: 'cybercore-charts.esm.js', gzipBudget: 67.3 * 1024 },
  { name: 'UMD', entry: 'cybercore-charts.umd.min.js', gzipBudget: 47 * 1024 },
];

const CORE = 'cybercore-charts.esm.js';
const REACT = 'react/index.js';
// About 10% above what each one measured when it was added. A new chart: add its line.
const IMPORT_BUDGETS: Record<string, { from: string; gzipBudget: number }> = {
  // Line and bar carry annotations, linked charts and wrapping legends since 1.0; line also append().
  // Every chart carries checks of its data and colours, tooltips above dialogs and on small screens,
  // and keeps focus and tooltip when it draws again.
  LineChart: { from: CORE, gzipBudget: 16.4 * 1024 },
  BarChart: { from: CORE, gzipBudget: 15.1 * 1024 },
  DonutChart: { from: CORE, gzipBudget: 11.7 * 1024 },
  GaugeChart: { from: CORE, gzipBudget: 10.9 * 1024 },
  Sparkline: { from: CORE, gzipBudget: 10.5 * 1024 },
  CandlestickChart: { from: CORE, gzipBudget: 14 * 1024 },
  HeatmapChart: { from: CORE, gzipBudget: 15.6 * 1024 },
  RadarChart: { from: CORE, gzipBudget: 15.4 * 1024 },
  ScatterChart: { from: CORE, gzipBudget: 15.8 * 1024 },
  TreemapChart: { from: CORE, gzipBudget: 11.7 * 1024 },
  // One React component brings one chart: the wrappers are marked pure for bundlers.
  CyberLineChart: { from: REACT, gzipBudget: 17.4 * 1024 },
};

// Relative static imports of a built ES module: `from "./x.js"` and bare `import "./x.js"`.
const IMPORT = /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+)["']/g;

function moduleGraph(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) {
      return;
    }
    seen.add(file);
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      visit(resolve(dirname(file), specifier));
    }
  };
  visit(entry);
  return [...seen];
}

// The minified code an app ships for `import { <name> } from '<entry>'`.
async function bundleImport(name: string, from: string): Promise<Buffer> {
  const app = 'virtual:app';
  const bundle = await rolldown({
    input: app,
    external: [/^react(\/|$)/, /^react-dom(\/|$)/],
    logLevel: 'silent',
    plugins: [
      {
        name: 'one-import',
        resolveId: (id) => (id === app ? id : null),
        load: (id) =>
          id === app ? `export { ${name} } from ${JSON.stringify(resolve(DIST, from))};` : null,
      },
    ],
  });
  const { output } = await bundle.generate({ format: 'es', minify: true });
  return Buffer.from(output.map((file) => (file.type === 'chunk' ? file.code : '')).join(''));
}

// The chart classes the core entry exports: what extends BaseChart.
async function exportedCharts(): Promise<string[]> {
  const core = (await import(pathToFileURL(resolve(DIST, CORE)).href)) as Record<string, unknown>;
  const { BaseChart } = core;
  return Object.keys(core).filter((name) => {
    const value = core[name];
    return (
      typeof value === 'function' &&
      typeof BaseChart === 'function' &&
      value.prototype instanceof BaseChart
    );
  });
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
let failed = false;

for (const { name, entry, gzipBudget } of BUDGETS) {
  const file = resolve(DIST, entry);
  if (!existsSync(file)) {
    console.error(`✗ dist/${entry} is missing. Build it first: bun run build`);
    process.exit(1);
  }
  const files = entry.endsWith('.umd.min.js') ? [file] : moduleGraph(file);
  const code = Buffer.concat(files.map((f) => readFileSync(f)));
  const gzip = gzipSync(code, { level: 9 }).length;
  const brotli = brotliCompressSync(code, {
    params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY },
  }).length;

  console.log(
    `${name} (${files.map((f) => relative(DIST, f)).join(' + ')}): ${kb(code.length)} raw, ` +
      `${kb(gzip)} gzip, ${kb(brotli)} brotli ` +
      `(gzip budget ${kb(gzipBudget)}, ${Math.round((gzip / gzipBudget) * 100)}% used)`
  );
  if (gzip > gzipBudget) {
    failed = true;
    console.error(
      `✗ ${name} gzip size ${kb(gzip)} is over the ${kb(gzipBudget)} budget by ${kb(gzip - gzipBudget)}. ` +
        'Remove what the bytes are not worth, or raise the budget in scripts/check-size.ts ' +
        'and justify it in the pull request.'
    );
  }
}

for (const [name, { from, gzipBudget }] of Object.entries(IMPORT_BUDGETS)) {
  const gzip = gzipSync(await bundleImport(name, from), { level: 9 }).length;
  console.log(
    `import { ${name} }: ${kb(gzip)} gzip ` +
      `(budget ${kb(gzipBudget)}, ${Math.round((gzip / gzipBudget) * 100)}% used)`
  );
  if (gzip > gzipBudget) {
    failed = true;
    console.error(
      `✗ import { ${name} } costs ${kb(gzip)} gzip, over its ${kb(gzipBudget)} budget by ` +
        `${kb(gzip - gzipBudget)}. Code it does not use reached it: look for a new import in what ` +
        'every chart loads (BaseChart, src/utils/), or a top-level statement with a side effect.'
    );
  }
}

for (const name of await exportedCharts()) {
  if (!(name in IMPORT_BUDGETS)) {
    failed = true;
    const gzip = gzipSync(await bundleImport(name, CORE), { level: 9 }).length;
    const budget = Math.ceil((gzip * 11) / 1024) / 10;
    console.error(
      `✗ ${name} is exported without an import budget. Add to IMPORT_BUDGETS in ` +
        `scripts/check-size.ts:\n    ${name}: { from: CORE, gzipBudget: ${budget} * 1024 },`
    );
  }
}

if (failed) {
  process.exit(1);
}
