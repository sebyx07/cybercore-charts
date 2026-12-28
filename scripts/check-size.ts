// Size budget: fails when a published bundle, or what one import costs an app, grows past its gzip
// budget. Run after `bun run build`.
//
//   bun run check:size
//   bun run check:size --add    also writes a budget for every new chart: 10% above what it costs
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
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

import { rolldown } from 'rolldown';

const DIST = resolve(import.meta.dirname, '../dist');
const BUDGETS = [
  // Every chart there is; 1.1 added the sankey and the timeline chart, and zoom, stacked areas and
  // logarithmic axes. What one page pays is in IMPORT_BUDGETS: importing a chart brings none of the
  // others. Only a script tag (UMD) and createChart() load them all.
  { name: 'ESM', entry: 'cybercore-charts.esm.js', gzipBudget: 97.1 * 1024 },
  { name: 'UMD', entry: 'cybercore-charts.umd.min.js', gzipBudget: 68.2 * 1024 },
];

const CORE = 'cybercore-charts.esm.js';
const REACT = 'react/index.js';
// A few percent above what each one measured in 1.1. A new chart: `--add` writes its line.
const IMPORT_BUDGETS: Record<string, { from: string; gzipBudget: number }> = {
  // Line and bar carry annotations, linked charts and wrapping legends since 1.0; line also append().
  // Every chart carries checks of its data and colours, tooltips above dialogs and on small screens,
  // and keeps focus and tooltip when it draws again. Since 1.1 every chart also measures Chinese,
  // Japanese, Korean and emoji names, places its tooltip under CSS zoom, moves by Page Up and Page
  // Down, and survives options that are NaN or infinite.
  // 1.1, line: zoom by mouse, touch and keys (2 KB), stacked areas, a logarithmic axis.
  LineChart: { from: CORE, gzipBudget: 22 * 1024 },
  // 1.1: a logarithmic axis, round names on any range, names and values that keep apart.
  BarChart: { from: CORE, gzipBudget: 17 * 1024 },
  // 1.1: names around the ring and inside the arc that keep clear of each other.
  DonutChart: { from: CORE, gzipBudget: 12.4 * 1024 },
  GaugeChart: { from: CORE, gzipBudget: 12.1 * 1024 },
  Sparkline: { from: CORE, gzipBudget: 10.8 * 1024 },
  CandlestickChart: { from: CORE, gzipBudget: 14.9 * 1024 },
  HeatmapChart: { from: CORE, gzipBudget: 16 * 1024 },
  RadarChart: { from: CORE, gzipBudget: 15.8 * 1024 },
  // 1.1: logarithmic axes.
  ScatterChart: { from: CORE, gzipBudget: 16.8 * 1024 },
  TreemapChart: { from: CORE, gzipBudget: 12.2 * 1024 },
  // Columns, order and lanes of the flow, ways back, labels that find a free place, moving lights.
  SankeyChart: { from: CORE, gzipBudget: 18.2 * 1024 },
  // A time axis, stacked items, statuses with a legend, progress, a now line and annotations.
  TimelineChart: { from: CORE, gzipBudget: 19 * 1024 },
  // One React component brings one chart: the wrappers are marked pure for bundlers.
  CyberLineChart: { from: REACT, gzipBudget: 23 * 1024 },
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
    const gzip = gzipSync(await bundleImport(name, CORE), { level: 9 }).length;
    const budget = Math.ceil((gzip * 11) / 1024) / 10;
    const line = `  ${name}: { from: CORE, gzipBudget: ${budget} * 1024 },\n`;
    if (process.argv[2] === '--add') {
      const source = readFileSync(import.meta.filename, 'utf8');
      const end = '  // One React component brings one chart';
      writeFileSync(import.meta.filename, source.replace(end, line + end));
      console.log(`import { ${name} }: ${kb(gzip)} gzip, budget of ${budget} KB written`);
      continue;
    }
    failed = true;
    console.error(
      `✗ ${name} is exported without an import budget. ` +
        `\`bun run check:size --add\` writes it to scripts/check-size.ts:\n${line}`
    );
  }
}

if (failed) {
  process.exit(1);
}
