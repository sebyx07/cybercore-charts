/**
 * Importing one chart must not bundle the others.
 */

import { resolve } from 'node:path';

import { rolldown } from 'rolldown';
import { describe, expect, it } from 'vitest';

import * as library from '../src/index';

const { BaseChart } = library;

const ENTRY = resolve(import.meta.dirname, '../src/index.ts');
const REACT_ENTRY = resolve(import.meta.dirname, '../src/react/index.ts');

const CHARTS = Object.entries(library)
  .filter(([, value]) => typeof value === 'function' && value.prototype instanceof BaseChart)
  .map(([name]) => name);

/** An entry as published: one chunk, in which only statements without side effects can go */
const published = new Map<string, Promise<string>>();

async function bundle(input: string, sources: Record<string, string> = {}): Promise<string> {
  const build = await rolldown({
    input,
    external: [/^react/],
    plugins: [
      {
        name: 'sources',
        resolveId: (id) => (id in sources ? id : null),
        load: (id) => sources[id] ?? null,
      },
    ],
  });
  const { output } = await build.generate({ codeSplitting: false });
  await build.close();
  return output[0].code;
}

/** What an app ships for `import { <name> } from <entry>` */
async function codeOf(name: string, entry = ENTRY): Promise<string> {
  const library = published.get(entry) ?? bundle(entry);
  published.set(entry, library);
  return bundle('virtual:app', {
    'virtual:app': `export { ${name} } from 'virtual:library';`,
    'virtual:library': await library,
  });
}

/** Whether the code declares a class, variable or function of that name */
function declares(code: string, name: string): boolean {
  return new RegExp(`\\b(?:class|var|let|const|function) ${name}\\b`).test(code);
}

describe('tree-shaking', () => {
  it('is checked for every chart', () => {
    expect(CHARTS).toEqual(expect.arrayContaining(['LineChart', 'Sparkline', 'TreemapChart']));
  });

  it.each(CHARTS)('bundles %s without any other chart', async (name) => {
    const code = await codeOf(name);
    expect(CHARTS.filter((chart) => declares(code, chart))).toEqual([name]);
  });

  it('leaves out of a line chart what only other charts and exports to a file need', async () => {
    const code = await codeOf('LineChart');
    expect(declares(code, 'BaseChart')).toBe(true);
    for (const other of ['toPNG', 'TooltipManager', 'cyberColors', 'ticksWithin', 'softenGlow']) {
      expect(declares(code, other), other).toBe(false);
    }
  });

  it.each(CHARTS)('bundles the React component of %s without any other', async (name) => {
    const code = await codeOf(`Cyber${name}`, REACT_ENTRY);
    expect(CHARTS.filter((chart) => declares(code, chart))).toEqual([name]);
    expect(CHARTS.filter((chart) => declares(code, `Cyber${chart}`))).toEqual([name]);
  });
});
