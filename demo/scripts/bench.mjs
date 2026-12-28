#!/usr/bin/env node
// Measures the built library and writes demo/src/data/benchmarks.json, which the
// performance page and the home page print. Run before a release, on a quiet machine:
//
//   bun run build && node demo/scripts/bench.mjs
//   bun run build && node demo/scripts/bench.mjs --sizes   sizes only: seconds, any machine
//
// Sizes come from scripts/check-size.ts, the size gate, so the site and the gate cannot measure
// differently. Times are script plus forced layout in headless Chromium, the median of many runs;
// painting is not included. All of it is measured in several rounds and the median round counts,
// because a busy machine can slow one.
/* global document, window, requestAnimationFrame -- the functions handed to page.evaluate */
import { execFile } from 'node:child_process';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

import { chromium } from '@playwright/test';

import pkg from '../../package.json' with { type: 'json' };

const root = resolve(import.meta.dirname, '../..');
const cdnFile = resolve(root, 'dist/cybercore-charts.umd.min.js');
const target = resolve(root, 'demo/src/data/benchmarks.json');
const ROUNDS = 5;

/** Stops when dist/ is missing or older than the sources it should have been built from. */
async function requireFreshBuild() {
  const built = await stat(cdnFile).catch(() => null);
  const files = await readdir(resolve(root, 'src'), { recursive: true, withFileTypes: true });
  const changed = await Promise.all(
    files
      .filter((file) => file.isFile())
      .map(async (file) => (await stat(resolve(file.parentPath, file.name))).mtimeMs)
  );
  if (!built || built.mtimeMs < Math.max(...changed)) {
    throw new Error('dist/ is missing or older than src/. Build it first: bun run build');
  }
}

/** The figures scripts/check-size.ts prints: gzipped, in KB of 1,024 bytes. */
async function measureSizes() {
  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/check-size.ts'], {
    cwd: root,
  });
  const imports = [...stdout.matchAll(/^import \{ (\w+) \}: ([\d.]+) KB gzip/gm)].map(
    ([, name, kb]) => ({ name, kb: Number(kb) })
  );
  const sizes = imports.filter(({ name }) => !name.startsWith('Cyber'));
  const react = imports.find(({ name }) => name === 'CyberLineChart')?.kb;
  const cdn = Number(/^UMD .* ([\d.]+) KB gzip/m.exec(stdout)?.[1]);
  if (sizes.length === 0 || !react || !cdn) {
    throw new Error(`Cannot read the output of scripts/check-size.ts:\n${stdout}`);
  }
  return { sizes, react, cdn };
}

/** Timings of the CDN file, the same code minified by the same build. */
async function measureTimes() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent('<div id="box" style="width: 800px; height: 320px"></div>');
    await page.addScriptTag({ path: cdnFile });

    const rounds = [];
    for (let round = 0; round < ROUNDS; round += 1) {
      rounds.push(
        await page.evaluate(async () => {
          const box = document.getElementById('box');
          const size = { width: 800, height: 320 };
          const round = (value) => Math.round(value * 100) / 100;
          const median = (values) =>
            round(values.sort((a, b) => a - b)[Math.floor(values.length / 2)]);
          const wave = (count) =>
            Array.from({ length: count }, (_, x) => ({
              x,
              y: 50 + Math.sin(x / 9) * 30 + ((x * 7919) % 17),
            }));

          /** Median of building a chart, laying it out, and removing it. */
          const render = (name, options, runs) => {
            const samples = [];
            for (let run = 0; run < runs; run += 1) {
              const start = performance.now();
              const chart = new window.CyberCharts[name](box, {
                ...size,
                animate: false,
                ...options,
              });
              box.getBoundingClientRect();
              samples.push(performance.now() - start);
              chart.destroy();
            }
            return median(samples);
          };

          const labels = (count) =>
            Array.from({ length: count }, (_, index) => `Item ${index + 1}`);
          const day = (index) => new Date(2026, 0, 1 + index);
          const charts = [
            [
              'LineChart',
              '2 series, 50 points each',
              { data: ['a', 'b'].map((id) => ({ id, name: id, data: wave(50) })) },
            ],
            ['BarChart', '24 bars', { data: labels(24).map((x, index) => ({ x, y: 10 + index })) }],
            [
              'DonutChart',
              '6 segments',
              { data: labels(6).map((label, index) => ({ label, value: 5 + index })) },
            ],
            ['GaugeChart', 'one value', { value: 72 }],
            [
              'Sparkline',
              '32 values',
              { data: wave(32).map((point) => point.y), width: 120, height: 32 },
            ],
            [
              'RadarChart',
              '2 series, 8 axes',
              {
                data: ['a', 'b'].map((id) => ({
                  id,
                  name: id,
                  data: labels(8).map((x, index) => ({ x, y: 40 + index * 5 })),
                })),
              },
            ],
            ['ScatterChart', '200 points', { data: wave(200) }],
            [
              'HeatmapChart',
              'a year of days',
              {
                data: Array.from({ length: 365 }, (_, index) => ({
                  date: day(index),
                  value: (index * 31) % 11,
                })),
              },
            ],
            [
              'CandlestickChart',
              '60 sessions',
              {
                data: Array.from({ length: 60 }, (_, index) => ({
                  x: day(index),
                  open: 50,
                  close: 50 + (index % 7) - 3,
                  high: 56,
                  low: 44,
                  volume: 10 + index,
                })),
              },
            ],
            [
              'TreemapChart',
              '30 tiles',
              { data: labels(30).map((label, index) => ({ label, value: 5 + index * 3 })) },
            ],
            [
              'SankeyChart',
              '4 columns of 6 nodes',
              {
                data: Array.from({ length: 54 }, (_, index) => ({
                  source: `n${Math.floor(index / 18)}-${index % 6}`,
                  target: `n${Math.floor(index / 18) + 1}-${(index * 5 + Math.floor(index / 6)) % 6}`,
                  value: 5 + (index % 7),
                })),
              },
            ],
            [
              'TimelineChart',
              '6 lanes of 10 items',
              {
                data: labels(6).map((label, lane) => ({
                  label,
                  items: Array.from({ length: 10 }, (_, index) => ({
                    start: day(index * 5 + lane),
                    end: day(index * 5 + lane + 3),
                  })),
                })),
              },
            ],
          ];
          const first = charts.map(([name, data, options]) => {
            render(name, options, 10);
            return { name, data, ms: render(name, options, 60) };
          });

          const points = [100, 1000, 10000, 100000].map((count) => ({
            points: count,
            ms: render(
              'LineChart',
              { data: wave(count), showPoints: false },
              count > 10000 ? 9 : 25
            ),
          }));

          /** Cost of the frame an append lands in: marks on both sides of the chart's own callback. */
          const frame = (chart, x) =>
            new Promise((done) => {
              let start = 0;
              requestAnimationFrame(() => {
                start = performance.now();
              });
              chart.append({ x, y: 50 + (x % 23) }, { window: 1000 });
              requestAnimationFrame(() => {
                box.getBoundingClientRect();
                done(performance.now() - start);
              });
            });
          const live = new window.CyberCharts.LineChart(box, {
            ...size,
            animate: false,
            showPoints: false,
            data: wave(1000),
          });
          const appended = [];
          for (let x = 1000; x < 1120; x += 1) {
            appended.push(await frame(live, x));
          }
          const updated = [];
          for (let run = 0; run < 60; run += 1) {
            const data = wave(1000);
            const start = performance.now();
            live.update(data);
            box.getBoundingClientRect();
            updated.push(performance.now() - start);
          }
          live.destroy();
          return { first, points, append: median(appended), update: median(updated) };
        })
      );
    }
    const middle = (pick) => rounds.map(pick).sort((a, b) => a - b)[Math.floor(ROUNDS / 2)];
    const middleOf = (key) =>
      rounds[0][key].map((row, index) => ({ ...row, ms: middle((round) => round[key][index].ms) }));
    return {
      version: pkg.version,
      date: new Date().toISOString().slice(0, 10),
      machine: cpus()[0]?.model.trim() ?? 'unknown CPU',
      browser: `Chromium ${browser.version()}`,
      first: middleOf('first'),
      points: middleOf('points'),
      append: middle((round) => round.append),
      update: middle((round) => round.update),
    };
  } finally {
    await browser.close();
  }
}

await requireFreshBuild();
const sizes = await measureSizes();
const times = process.argv.includes('--sizes')
  ? JSON.parse(await readFile(target, 'utf8'))
  : await measureTimes();
const result = `${JSON.stringify({ ...times, ...sizes }, null, 2)}\n`;
await writeFile(target, result);
console.log(result);
