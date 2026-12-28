#!/usr/bin/env node
// Scaffolds a chart type, run by bin/new.
//
//   node bin/_new-chart.mjs <name>
//
// Sparkline is the model for the registrations: wherever a registry (an import, an export, a union,
// a type map, a switch) has a line for it, the new chart gets one next to it. So a registry that is
// added later needs no change here, only its file in REGISTRIES.
//
// All or nothing: every file is computed and formatted before the first one is written, and a write
// that fails undoes the ones before it.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const name = process.argv[2] ?? '';
const fail = (message) => {
  console.error(`bin/new: ${message} Nothing was written.`);
  process.exit(1);
};

if (!/^[a-z]{3,}$/.test(name)) {
  fail(`"${name}" is not a chart name. Use one lower-case word, like "funnel".`);
}
try {
  // The playground is `export const <name>`, in a module: ask the parser, not a list of words.
  new Function(`'use strict'; async () => { const ${name} = 0; }`);
} catch {
  fail(`"${name}" is a word JavaScript reserves.`);
}
const title = name[0].toUpperCase() + name.slice(1);
const cls = `${title}Chart`;
const at = (file) => resolve(ROOT, file);
const read = (file) => readFileSync(at(file), 'utf8');
if (new RegExp(`'${name}'`).test(read('src/index.ts'))) {
  fail(`a chart named "${name}" exists already.`);
}

// file → how many lines its registry needs at least; fewer means the file changed shape.
const REGISTRIES = {
  'src/charts/index.ts': 1,
  'src/index.ts': 8,
  'src/cdn.ts': 2,
  'src/element/index.ts': 2,
  'src/ember/cyber-chart.ts': 6,
  'src/ember/index.ts': 1,
  'src/react/index.ts': 3,
};
const DEMO_REGISTRIES = {
  'demo/src/playgrounds/index.ts': 2,
  'demo/src/components/AnyChart.tsx': 2,
  'demo/src/components/ChartThumb.tsx': 1,
  'demo/src/routes.ts': 1,
};

/** The line for the new chart, from the one for Sparkline. */
const renamed = (line) =>
  line
    .replace(', SparklineStats', '')
    .replaceAll('SparklineOptions', `${cls}Options`)
    .replaceAll('Sparkline', cls)
    .replaceAll('sparkline', name);

/** Lines that register Sparkline and nothing else. */
const REGISTRATION = [
  /^import \{ sparkline \} from '.+';$/i,
  /^export (type )?\{ .*sparkline.* \} from '\.\/sparkline';$/i,
  /^ +(Sparkline|SparklineOptions|CyberSparkline|sparkline),$/,
  /^ +sparkline: .+[;,]$/,
];

/** Returns the text with the new chart registered, and how many lines that took. */
function register(text) {
  let count = 0;
  const lines = text.split('\n').flatMap((line, index, all) => {
    const added = (...result) => {
      count += 1;
      return result;
    };
    if (REGISTRATION.some((pattern) => pattern.test(line))) {
      // A thumbnail: Sparkline's options are its own, the points are the scaffold's.
      const row = /^( +)sparkline: \{/.exec(line);
      return added(line, row ? `${row[1]}${name}: { ...QUIET, data: BAR_SINGLE },` : renamed(line));
    }
    if (/^export \{.*\bSparkline\b.*\};$/.test(line)) {
      return added(line, `export { ${cls} };`);
    }
    if (/^export type \w+ = .*'sparkline'.*;$/.test(line)) {
      return added(line.replace(/;$/, ` | '${name}';`));
    }
    const member = /^( +\| )'sparkline'(;?)$/.exec(line);
    if (member) {
      return added(`${member[1]}'sparkline'`, `${member[1]}'${name}'${member[2]}`);
    }
    if (/^ +default:$/.test(line) && all[index + 1]?.includes('Unknown chart type')) {
      return added(
        `    case '${name}':`,
        `      return new ${cls}(container, options as ${cls}Options) as ChartInstanceMap[T];`,
        line
      );
    }
    return [line];
  });
  return { text: lines.join('\n'), count };
}

/** Adds the demo's route, after the last chart. */
function addRoute(text) {
  const start = text.indexOf('export const CHART_ROUTES');
  const end = text.indexOf('\n];\n', start) + 1;
  const fields = {
    slug: `'${name}'`,
    name: `'${title}'`,
    path: `'/charts/${name}'`,
    className: `'${cls}'`,
    optionsType: `'${cls}Options'`,
    title: `\`${title} chart playground | \${SITE_NAME}\``,
    summary: `'TODO: what the ${name} chart is for, in one line.'`,
    description: `'TODO: what this playground lets people edit, for search results.'`,
  };
  const entry = Object.entries(fields)
    .map(([field, value]) => `    ${field}: ${value},\n`)
    .join('');
  return `${text.slice(0, end)}  {\n${entry}  },\n${text.slice(end)}`;
}

/** Adds text after the last match of a pattern. */
function insertAfter(file, pattern, addition) {
  const text = read(file);
  const last = [...text.matchAll(pattern)].at(-1);
  if (!last) {
    fail(`${file} has nothing like ${pattern} to add the chart after: update bin/_new-chart.mjs.`);
  }
  const end = last.index + last[0].length;
  return text.slice(0, end) + addition + text.slice(end);
}

const DOCS = {
  'README.md': () =>
    insertAfter(
      'README.md',
      /^\| \[.+\/charts\/[a-z]+\/\).*\n/gm,
      `| [${title}](https://sebyx07.github.io/cybercore-charts/charts/${name}/) | \`${cls}\` | TODO: what it shows |\n`
    ),
  'llms.txt': () =>
    insertAfter(
      'llms.txt',
      /^\| `'[a-z]+'` \| `.*\n/gm,
      `| \`'${name}'\` | \`${cls}\` | \`Cyber${cls}\` | \`DataPoint[]\` | 400 x 300 |\n`
    ).replace(
      /^## Annotations/m,
      `## ${title} chart

TODO: when to use it, and what its data is.

\`\`\`ts
import { ${cls} } from 'cybercore-charts';

new ${cls}('#chart', { data: [{ x: 'A', y: 2 }, { x: 'B', y: 4 }], ariaLabel: '${title}' });
\`\`\`

| Option | Values | Default |
|---|---|---|
| \`data\` | \`DataPoint[]\` | required |

$&`
    ),
  'CHANGELOG.md': () => {
    const text = read('CHANGELOG.md');
    const entry = `- **${title} chart.** TODO: what it shows, and what people can do with it.\n`;
    const [unreleased] =
      /## \[Unreleased\]\n[\s\S]*?(?=\n## \[|$)/.exec(text) ??
      fail('CHANGELOG.md has no Unreleased section.');
    const added = unreleased.includes('### Added\n\n')
      ? unreleased.replace('### Added\n\n', `$&${entry}`)
      : unreleased.replace('\n', `\n\n### Added\n\n${entry}`);
    return text.replace(unreleased, () => added);
  },
};

const baseKeys = [
  .../export interface BaseChartOptions \{([\s\S]*?)\n\}/
    .exec(read('src/types.ts'))[1]
    .matchAll(/^ {2}(\w+)\??:/gm),
].map(([, key]) => key);

const optionsType = `// ============================================================================
// ${title} Chart Types
// ============================================================================

/**
 * ${title} chart specific options
 */
export interface ${cls}Options extends BaseChartOptions {
  /** Chart data */
  data: DataPoint[];
}

`;

const chart = `/**
 * CyberCore Charts - ${title} Chart
 * TODO: what it shows, in one line
 */

import { formatNumber } from '../utils/format';
import { createGroup, createRect } from '../utils/svg';
import { themeColor } from '../utils/theme';

import { BaseChart } from './BaseChart';

import type { UndefaultedOptionKeys } from './series';
import type { ${cls}Options, DataPoint } from '../types';
import type { ChartDataTable } from '../utils/a11y';

type ${title}Defaults = Required<Omit<${cls}Options, 'data' | UndefaultedOptionKeys>>;
type Resolved${title}Options = ${title}Defaults & ${cls}Options;

const DEFAULT_OPTIONS: ${title}Defaults = {
  width: 400,
  height: 300,
  padding: { top: 20, right: 20, bottom: 20, left: 20 },
  theme: 'accent',
  animate: true,
  animation: { enabled: true, duration: 800, easing: 'easeOutCubic', delay: 0, stagger: 50 },
  tooltip: { enabled: true },
  glow: true,
  scanlines: false,
  classPrefix: 'cyber-chart',
  responsive: false,
  dataTable: true,
  keyboard: true,
};

export class ${cls} extends BaseChart<Resolved${title}Options, DataPoint[]> {
  constructor(container: HTMLElement | string, options: ${cls}Options) {
    super(container, ${cls}.mergeOptions(options), { width: 400, height: 300 });
    this.applyDimensions();
    this.createRoot(
      \`\${this.options.classPrefix} \${this.options.classPrefix}--${name}\`,
      this.options.width,
      this.options.height
    );
    this.createDefinitions();
    this.render();
    this.syncResponsive();
  }

  private static mergeOptions(options: ${cls}Options): Resolved${title}Options {
    return {
      ...DEFAULT_OPTIONS,
      ...options,
      padding: { ...DEFAULT_OPTIONS.padding, ...options.padding },
      animation: { ...DEFAULT_OPTIONS.animation, ...options.animation },
      tooltip: { ...DEFAULT_OPTIONS.tooltip, ...options.tooltip },
    };
  }

  private applyDimensions(): void {
    const dims = this.validateDimensions(this.options.width, this.options.height, '${cls}');
    this.options.width = dims.width;
    this.options.height = dims.height;
  }

  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.options.scanlines);
  }

  render(): void {
    if (!this.svg) {
      return;
    }
    this.resetItems();
    this.chartArea?.remove();
    this.chartArea = createGroup(\`\${this.options.classPrefix}__content\`);
    this.svg.appendChild(this.chartArea);

    // TODO: draw the chart. This one is a column per point, as an example of a registered mark.
    // For entry animation: takeEntryAnimation() here, frames through nextFrame() (src/CLAUDE.md).
    const points = this.points();
    const { top = 0, right = 0, bottom = 0, left = 0 } = this.options.padding;
    const plotWidth = Math.max(0, this.options.width - left - right);
    const plotHeight = Math.max(0, this.options.height - top - bottom);
    const largest = Math.max(0, ...points.map((point) => point.y));
    const slot = plotWidth / Math.max(1, points.length);
    points.forEach((point, index) => {
      const height = largest > 0 ? (Math.max(0, point.y) / largest) * plotHeight : 0;
      const mark = createRect(
        left + index * slot + slot * 0.1,
        top + plotHeight - height,
        slot * 0.8,
        height,
        { fill: themeColor(this.options.theme), className: \`\${this.options.classPrefix}__mark\` }
      );
      this.applyGlow(mark);
      this.chartArea?.appendChild(mark);
      this.addMark(mark, point);
    });

    this.updateAccessibility('${title} chart', this.summary(points));
  }

  /** The points a mark can be drawn for */
  private points(): DataPoint[] {
    return this.options.data.filter((point) => Number.isFinite(point.y));
  }

  private addMark(element: SVGElement, point: DataPoint): void {
    const label = \`\${this.labelOf(point)}: \${formatNumber(point.y, this.options.locale)}\`;
    this.addItem({
      element,
      label,
      enter: (event) => {
        this.emit('pointHover', {
          type: 'pointHover',
          target: element,
          data: { point },
          originalEvent: event,
        });
        this.showTooltip(this.options.tooltip.formatter?.(point) ?? label, element, event);
      },
      leave: () => this.hideTooltip(),
      activate: (event) =>
        this.emit('pointClick', {
          type: 'pointClick',
          target: element,
          data: { point },
          originalEvent: event,
        }),
    });
  }

  private labelOf(point: DataPoint): string {
    return point.label ?? (point.x instanceof Date ? point.x.toISOString() : String(point.x));
  }

  private summary(points: DataPoint[]): string {
    return points.length === 0 ? 'No data.' : \`\${points.length} values.\`;
  }

  protected override getTableData(): ChartDataTable {
    return {
      caption: this.options.ariaLabel || '${title} chart',
      headers: ['Label', 'Value'],
      rows: this.options.data.map((point) => [
        this.labelOf(point),
        formatNumber(point.y, this.options.locale),
      ]),
    };
  }

  /** Update the chart with new data */
  update(data: DataPoint[]): void {
    this.options.data = data;
    this.requestEntryAnimation();
    this.render();
  }

  /** Update chart options */
  setOptions(options: Partial<${cls}Options>): void {
    this.options = ${cls}.mergeOptions({ ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.requestEntryAnimation();
    }
    this.refresh();
  }
}

export default ${cls};
`;

const wrapper = `/**
 * CyberCore Charts - React ${title} Chart Component
 */

import { forwardRef } from 'react';

import { ${cls} } from '../charts/${cls}';

import { splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type { ${cls}Options, ChartEventHandler, DataPoint } from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof ${cls}Options, true> = {
${['data', ...baseKeys].map((key) => `  ${key}: true,`).join('\n')}
};

/**
 * Props for Cyber${cls}: every ${name} chart option, chart events, and any
 * attribute of the container \`<div>\`.
 */
export interface Cyber${cls}Props
  extends
    ${cls}Options,
    Omit<HTMLAttributes<HTMLDivElement>, keyof ${cls}Options | 'children'> {
  /** Fired when the pointer moves over a mark */
  onPointHover?: ChartEventHandler;
  /** Fired when a mark is clicked */
  onPointClick?: ChartEventHandler;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for Cyber${cls}
 */
export type Cyber${cls}Ref = ChartHandle<${cls}, ${cls}Options, DataPoint[]>;

/**
 * ${title} chart.
 *
 * @example
 * \`\`\`tsx
 * <Cyber${cls} data={points} responsive style={{ height: 280 }} />
 * \`\`\`
 */
export const Cyber${cls} = /* @__PURE__ */ forwardRef<Cyber${cls}Ref, Cyber${cls}Props>(
  function Cyber${cls}(props, ref) {
    const [options, rest] = splitProps<${cls}Options, Cyber${cls}Props>(props, OPTION_KEYS);
    const { onPointHover, onPointClick, onResize, className, ...attributes } = rest;

    const { containerRef, getChart } = useChartBinding(${cls}, options, {
      pointHover: onPointHover,
      pointClick: onPointClick,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'Cyber${cls}');

    return (
      <div
        ref={containerRef}
        className={className ? \`cyber-chart-container \${className}\` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }
);

export default Cyber${cls};
`;

const test = `// @vitest-environment happy-dom
/**
 * ${title} chart: marks, data edge cases, accessibility.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { ${cls} } from '../src/charts/${cls}';
import { createChart } from '../src/index';

import { markup, mount, press, resetDocument } from './helpers/dom';

import type { DataPoint } from '../src/types';

const points: DataPoint[] = [
  { x: 'A', y: 2 },
  { x: 'B', y: 4 },
];

afterEach(() => resetDocument());

function draw(data: DataPoint[]) {
  const el = mount(400, 300);
  const chart = new ${cls}(el, { data, animate: false, locale: 'en-US' });
  return { el, chart };
}

const marks = (el: Element) => [...el.querySelectorAll<SVGElement>('.cyber-chart__mark')];

describe('${cls}', () => {
  it('draws one mark per point and redraws on update', () => {
    const { el, chart } = draw(points);
    expect(marks(el)).toHaveLength(2);
    chart.update([...points, { x: 'C', y: 1 }]);
    expect(marks(el)).toHaveLength(3);
  });

  it('is what createChart("${name}") returns', () => {
    expect(createChart('${name}', mount(), { data: points })).toBeInstanceOf(${cls});
  });

  it.each<[string, DataPoint[]]>([
    ['no data', []],
    ['one point', [{ x: 1, y: 1 }]],
    ['all zero', [{ x: 1, y: 0 }]],
    ['negative values', [{ x: 1, y: -3 }]],
    ['missing values', [{ x: 1, y: NaN }, { x: 2, y: Infinity }]],
  ])('draws %s without NaN in the markup', (_name, data) => {
    const { el } = draw(data);
    expect(markup(el.querySelector('svg')!)).not.toMatch(/NaN|Infinity/);
  });

  it('names its marks, keeps one tab stop and lists the data in a table', () => {
    const { el } = draw(points);
    expect(marks(el).map((mark) => mark.getAttribute('aria-label'))).toEqual(['A: 2', 'B: 4']);
    expect(marks(el).map((mark) => mark.getAttribute('tabindex'))).toEqual(['0', '-1']);
    marks(el)[0].dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    press(marks(el)[0], 'ArrowRight');
    expect(marks(el).map((mark) => mark.getAttribute('tabindex'))).toEqual(['-1', '0']);
    expect(el.querySelectorAll('table tbody tr')).toHaveLength(2);
  });

  it('shares no id between two charts on a page', () => {
    const ids = [draw(points), draw(points)].map(({ el }) =>
      [...el.querySelectorAll('[id]')].map((element) => element.id)
    );
    expect(ids[0].filter((id) => ids[1].includes(id))).toEqual([]);
  });
});
`;

const playground = `import { BAR_SINGLE } from '../data/samples';

import { ANIMATE, ariaLabel, GLOW, KEYBOARD, MOTION, SCANLINES, TABLE, THEME } from './shared';
import { validatePointsOrSeries } from './validate';

import type { PlaygroundDef } from './types';

export const ${name}: PlaygroundDef = {
  slug: '${name}',
  lead: 'TODO: what the ${name} chart shows, in two sentences.',
  useWhen: ['TODO: when this chart is the right one, and when another is.'],
  // TODO: a control per option of ${cls}Options.
  controls: [THEME, GLOW, SCANLINES, ANIMATE, ariaLabel('${title} chart')],
  dataKey: 'data',
  dataLabel: 'Data',
  dataShape: 'An array of { "x", "y" } points.',
  presets: [{ id: 'single', label: 'One series', value: BAR_SINGLE }],
  validate: validatePointsOrSeries,
  height: 340,
  fixed: { responsive: true },
  accessibility: [
    'The SVG is a labelled group; each mark is announced with its label and value.',
    KEYBOARD,
    TABLE,
    MOTION,
  ],
};
`;

// Everything is computed before anything is written: a registry that no longer matches stops here.
const output = new Map([
  [`src/charts/${cls}.ts`, chart],
  [`src/react/${cls}.tsx`, wrapper],
  [`tests/${name}.test.ts`, test],
]);

const created = [...output.keys()];

const types = read('src/types.ts');
const events = /\/\/ =+\n\/\/ Event Types\n/.exec(types);
if (!events) {
  fail('src/types.ts has no "Event Types" section to put the options type before.');
}
output.set('src/types.ts', types.slice(0, events.index) + optionsType + types.slice(events.index));

// Registries that came after this script, and the per-chart playground files, are filled in when
// the checkout has them.
const hasPlaygrounds = existsSync(at('demo/src/playgrounds/sparkline.ts'));
if (hasPlaygrounds) {
  output.set(`demo/src/playgrounds/${name}.ts`, playground);
  created.push(`demo/src/playgrounds/${name}.ts`);
}
for (const [file, least] of Object.entries({
  ...REGISTRIES,
  ...(hasPlaygrounds ? DEMO_REGISTRIES : {}),
})) {
  if (!existsSync(at(file))) {
    continue;
  }
  const { text, count } = register(read(file));
  if (count < least) {
    fail(
      `${file} registers Sparkline in ${count} place(s), ${least} expected: update bin/_new-chart.mjs.`
    );
  }
  output.set(file, file === 'demo/src/routes.ts' ? addRoute(text) : text);
}

for (const [file, text] of Object.entries(DOCS)) {
  output.set(file, text());
}

const originals = new Map();
for (const file of output.keys()) {
  if (existsSync(at(file))) {
    originals.set(file, read(file));
  }
}
for (const file of created) {
  if (originals.has(file)) {
    fail(`${file} exists already.`);
  }
}
const declared = new RegExp(`\\b(${cls}|${cls}Options|Cyber${cls})\\b`);
for (const [file, text] of originals) {
  const [taken] = declared.exec(text) ?? [];
  if (taken) {
    fail(`${file} has a ${taken} already.`);
  }
}

for (const [file, text] of output) {
  if (file === 'llms.txt') {
    continue;
  }
  const format = ['fmt', '--no-script', '--stdin-filepath', at(file)];
  output.set(file, execFileSync('bun', format, { input: text, encoding: 'utf8' }));
}

const written = [];
try {
  for (const [file, text] of output) {
    const original = originals.get(file);
    if (original !== undefined && read(file) !== original) {
      throw new Error(`${file} has just changed`);
    }
    written.push(file);
    // wx: fails on a file that has appeared since
    writeFileSync(at(file), text, { flag: original === undefined ? 'wx' : 'w' });
  }
} catch (error) {
  if (error.code === 'EEXIST') {
    written.pop();
  }
  for (const file of written) {
    const original = originals.get(file);
    if (original === undefined) {
      rmSync(at(file), { force: true });
    } else if (read(file) !== original) {
      // The file that failed may be untouched, and not writable now either.
      writeFileSync(at(file), original);
    }
  }
  fail(`${error.message}.`);
}

console.log(`${cls} is scaffolded: createChart('${name}', …), <Cyber${cls}>, {{cyberChart "${name}" …}}.

${[...output.keys()].map((file) => `  ${file}`).join('\n')}

Next (the skill add-chart has the whole list):
  1. Draw it: render() in src/charts/${cls}.ts; its options in src/types.ts, OPTION_KEYS in the React
     wrapper follows (a missing key is a type error).
  2. bun run test tests/${name}.test.ts, and bin/dev${hasPlaygrounds ? ` → /charts/${name}` : ''}.
  3. tests/helpers/options.ts and tests/robustness.test.ts do not compile until they have its rows:
     every option with a value that changes the picture, and data that is wrong.
  4. bun run build && bun run check:size --add writes its import budget.
  5. Every "TODO:" above is text people will read: bin/repo-guards fails while one is left.
     ${hasPlaygrounds ? '' : 'The demo playground (demo/CLAUDE.md), '}Screenshots: bun run test:visual:update.`);
