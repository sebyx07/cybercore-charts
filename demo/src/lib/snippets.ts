import { CDN_INTEGRITY, CDN_URLS } from '../site';

import { toLocalIso } from './dates';

/**
 * Turns the options a chart on this site is drawn with into code a reader can
 * paste: ES module, script tag, React, Ember and custom element versions of the same chart.
 */

export interface SnippetInput {
  /** Name `createChart` and the Ember modifier take: "line". */
  type: string;
  /** Chart class in the core package: "LineChart". */
  className: string;
  /** Options to print, without the data. */
  options: Record<string, unknown>;
  /** The option that carries the data: "data", "thresholds". */
  dataKey: string;
  data: unknown;
  /** Height the examples give the container, or null for an inline chart. */
  height: number | null;
}

type AnyFunction = (...args: never[]) => unknown;

const SOURCES = new WeakMap<AnyFunction, string>();

/**
 * A function option together with the source to print for it: the build
 * minifies functions, so their own text cannot be shown.
 */
export function code<T extends AnyFunction>(source: string, run: T): T {
  SOURCES.set(run, source);
  return run;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)
  );
}

function isFlat(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.every((item) => !isRecord(item) && !Array.isArray(item));
  }
  if (isRecord(value)) {
    return Object.values(value).every((item) => !isRecord(item) && !Array.isArray(item));
  }
  return true;
}

function quote(text: string): string {
  return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** A long flat list, filled line by line instead of one item per line. */
function wrapList(items: unknown[], pad: string, inner: string): string {
  const lines: string[] = [];
  let line = inner;
  for (const item of items) {
    const text = `${toJs(item)}, `;
    if (line.length + text.length > LINE && line !== inner) {
      lines.push(line.trimEnd());
      line = inner;
    }
    line += text;
  }
  return `[\n${[...lines, line.trimEnd()].join('\n')}\n${pad}]`;
}

type Row = Record<string, unknown>;

/** Beyond this many records a data set is printed as rows of values. */
const PACK = 24;

/**
 * A long list of alike records as value rows and one `map`, several rows to a
 * line: `[['Mon', 4], ['Tue', 9]].map(([x, y]) => ({ x, y }))`. TypeScript needs to be told what is
 * in a row, or every value in it can be any of them.
 */
function packedRows(items: unknown[], pad: string, inner: string, typed: boolean): string | null {
  const [first] = items;
  if (items.length <= PACK || !isRecord(first)) {
    return null;
  }
  const keys = Object.keys(first);
  const alike = items.every(
    (item) => isRecord(item) && isFlat(item) && Object.keys(item).join() === keys.join()
  );
  if (!alike) {
    return null;
  }
  const isDay = (value: unknown) => value instanceof Date && !toLocalIso(value).includes('T');
  // Columns of whole days get their time in the map, others in each row: a bare "2026-03-01" would
  // be read as UTC, with a time it is local.
  const days = new Set(keys.filter((key) => items.every((item) => isDay((item as Row)[key]))));
  const rows = (items as Row[]).map((item) =>
    keys.map((key) => {
      const value = item[key];
      if (!(value instanceof Date)) {
        return value;
      }
      return toLocalIso(value) + (isDay(value) && !days.has(key) ? 'T00:00' : '');
    })
  );
  const field = (key: string) => {
    if (days.has(key)) {
      return `${key}: new Date(\`\${${key}}T00:00\`)`;
    }
    return first[key] instanceof Date ? `${key}: new Date(${key})` : key;
  };
  const list = wrapList(rows, pad, inner);
  const types = keys.map((_, column) => {
    const found = new Set(rows.map((row) => (row[column] === null ? 'null' : typeof row[column])));
    return [...found].join(' | ');
  });
  return `${typed ? `(${list} as [${types.join(', ')}][])` : list}.map(([${keys.join(', ')}]) => ({ ${keys.map(field).join(', ')} }))`;
}

/** Longest literal kept on one line. */
const LINE = 88;

/** Prints a value as a JavaScript literal, or a TypeScript one: unquoted keys, single quotes. */
export function toJs(value: unknown, indent = 0, typed = false): string {
  const pad = '  '.repeat(indent);
  const inner = '  '.repeat(indent + 1);

  if (typeof value === 'function') {
    return SOURCES.get(value as AnyFunction) ?? '() => {}';
  }
  if (value instanceof Date) {
    const parts = [value.getFullYear(), value.getMonth(), value.getDate()];
    const time = [value.getHours(), value.getMinutes()];
    return `new Date(${[...parts, ...(time.some(Boolean) ? time : [])].join(', ')})`;
  }

  if (typeof value === 'string') {
    return quote(value);
  }
  if (typeof value === 'number') {
    return Number.isNaN(value) ? 'NaN' : String(value);
  }
  if (typeof value === 'boolean' || value === null || value === undefined) {
    return String(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '[]';
    }
    if (isFlat(value)) {
      const line = `[${value.map((item) => toJs(item)).join(', ')}]`;
      return line.length + pad.length <= LINE ? line : wrapList(value, pad, inner);
    }
    return (
      packedRows(value, pad, inner, typed) ??
      `[\n${value.map((item) => `${inner}${toJs(item, indent + 1, typed)},`).join('\n')}\n${pad}]`
    );
  }
  if (isRecord(value)) {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    if (entries.length === 0) {
      return '{}';
    }
    const key = (name: string) => (IDENTIFIER.test(name) ? name : quote(name));
    if (isFlat(value)) {
      return `{ ${entries.map(([name, item]) => `${key(name)}: ${toJs(item)}`).join(', ')} }`;
    }
    return `{\n${entries
      .map(([name, item]) => `${inner}${key(name)}: ${toJs(item, indent + 1, typed)},`)
      .join('\n')}\n${pad}}`;
  }
  return 'undefined';
}

function isPrimitive(value: unknown): value is string | number | boolean {
  return ['string', 'number', 'boolean'].includes(typeof value);
}

function container(height: number | null): string {
  return height === null
    ? '<span id="chart"></span>'
    : `<div id="chart" style="height: ${height}px"></div>`;
}

function optionLines(input: SnippetInput, indent: number): string {
  const pad = '  '.repeat(indent);
  return [
    `${pad}${input.dataKey},`,
    ...Object.entries(input.options).map(
      ([name, value]) => `${pad}${name}: ${toJs(value, indent)},`
    ),
  ].join('\n');
}

function indented(text: string): string {
  return text.replace(/^(?=.)/gm, '  ');
}

/** `import { LineChart } from 'cybercore-charts'` */
export function moduleSnippet(input: SnippetInput): string {
  return `import { ${input.className} } from 'cybercore-charts';

const ${input.dataKey} = ${toJs(input.data)};

// ${container(input.height)}
const chart = new ${input.className}('#chart', {
${optionLines(input, 1)}
});

// Later: chart.update(newData), chart.setOptions({ … }), chart.destroy()`;
}

/** A script tag and the `CyberCharts` global: no build step. */
export function cdnSnippet(input: SnippetInput): string {
  return `${container(input.height)}

<script src="${CDN_URLS.jsdelivr}" integrity="${CDN_INTEGRITY}" crossorigin="anonymous"></script>
<script>
${indented(`const ${input.dataKey} = ${toJs(input.data)};

CyberCharts.createChart('${input.type}', '#chart', {
${optionLines(input, 1)}
});`)}
</script>`;
}

function jsxProp(name: string, value: unknown): string {
  if (value === true) {
    return name;
  }
  if (typeof value === 'string') {
    return `${name}=${JSON.stringify(value)}`;
  }
  return `${name}={${toJs(value, 3, true)}}`;
}

export function reactSnippet(input: SnippetInput): string {
  const component = `Cyber${input.className}`;
  const props = [
    `${input.dataKey}={${input.dataKey}}`,
    ...Object.entries(input.options).map(([name, value]) => jsxProp(name, value)),
    ...(input.height === null ? [] : [`style={{ height: ${input.height} }}`]),
  ];

  // A constant of its own needs the type: without it, a theme in it is any text
  return `import { ${component}, type ${component}Props } from 'cybercore-charts/react';

const ${input.dataKey}: ${component}Props['${input.dataKey}'] = ${toJs(input.data, 0, true)};

export function Chart() {
  return (
    <${component}
${props.map((prop) => `      ${prop}`).join('\n')}
    />
  );
}`;
}

function emberArg(name: string, value: unknown): string {
  if (typeof value === 'string') {
    return `${name}=${JSON.stringify(value)}`;
  }
  // Objects, arrays and functions are module-level constants, referenced by name.
  return isPrimitive(value) ? `${name}=${String(value)}` : `${name}=${name}`;
}

export function emberSnippet(input: SnippetInput): string {
  const args = [
    `${input.dataKey}=${input.dataKey}`,
    ...Object.entries(input.options).map(([name, value]) => emberArg(name, value)),
  ];
  const tag = input.height === null ? 'span' : 'div';
  const style = input.height === null ? '' : ` style="height: ${input.height}px"`;
  // The types of React's constants, for the same reason: here every object is one
  const types = input.className === 'Sparkline' ? 'SparklineOptions' : `${input.className}Options`;
  const constants = [
    [input.dataKey, input.data] as const,
    ...Object.entries(input.options).filter(([, value]) => !isPrimitive(value)),
  ].map(([name, value]) => `const ${name}: ${types}['${name}'] = ${toJs(value, 0, true)};`);

  return `import { cyberChart, type ${types} } from 'cybercore-charts/ember';

${constants.join('\n')}

<template>
  <${tag}${style}
    {{cyberChart "${input.type}"
${args.map((arg) => `      ${arg}`).join('\n')}
    }}
  ></${tag}>
</template>`;
}

/** The `<cyber-chart>` element, with its data and options set as properties. */
export function elementSnippet(input: SnippetInput): string {
  const { type, height } = input;
  const all: Record<string, unknown> = { [input.dataKey]: input.data, ...input.options };
  // The element's `data` is the value of a gauge, and the `data` option of everything else.
  const dataOption = type === 'gauge' ? 'value' : 'data';
  const { [dataOption]: data, ...options } = all;
  const style = height === null ? '' : ` style="height: ${height}px"`;

  return `<cyber-chart id="chart" type="${type}"${style}></cyber-chart>

<script type="module">
${indented(`import 'cybercore-charts/element/auto';

const chart = document.querySelector('#chart');
chart.data = ${toJs(data)};
chart.options = ${toJs(options)};`)}
</script>`;
}
