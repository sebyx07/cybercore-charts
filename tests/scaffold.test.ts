// bin/new: a scaffolded chart must type-check in every registry and pass its own test, untouched.
import { execFile } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');
const dir = mkdtempSync(join(tmpdir(), 'cybercore-charts-scaffold-'));

function run(command: string, ...args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((done) => {
    execFile(command, args, { cwd: dir }, (error, stdout, stderr) => {
      const code = typeof error?.code === 'number' ? error.code : error ? -1 : 0;
      done({ code, output: stdout + stderr });
    });
  });
}
const scaffold = (name: string) => run(process.execPath, 'bin/_new-chart.mjs', name);
/** Every file of the copy with its content, to show that a failed run left no trace. */
function snapshot(): Record<string, string> {
  return Object.fromEntries(
    ['demo/src', 'src', 'tests']
      .flatMap((path) =>
        readdirSync(join(dir, path), { recursive: true }).map((file) => join(path, String(file)))
      )
      .filter((file) => statSync(join(dir, file)).isFile())
      .map((file) => [file, readFileSync(join(dir, file), 'utf8')])
  );
}
const bin = (tool: string, ...args: string[]) => run(join('node_modules/.bin', tool), ...args);

beforeAll(() => {
  for (const path of [
    '.prettierrc',
    'bin/_new-chart.mjs',
    'demo',
    'llms.txt',
    'package.json',
    'src',
    'tests/ember',
    'tests/helpers',
    'tsconfig.ember.json',
    'tsconfig.json',
    'vitest.config.ts',
  ]) {
    cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  }
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  writeFileSync(join(dir, 'tests/theme.test.ts'), '// a test that is not about a chart\n');
  appendFileSync(
    join(dir, 'src/types.ts'),
    '\nexport type TakenChartOptions = BaseChartOptions;\n'
  );
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// In order, and before the checks below: they grade the two charts written here.
describe('bin/new chart writes', () => {
  // The last registry it writes: everything before it has to be undone.
  it('takes back what it wrote when a file cannot be written, and works once it can', async () => {
    const before = snapshot();
    const last = join(dir, 'src/react/index.ts');
    chmodSync(last, 0o444);
    const { code, output } = await scaffold('funnel');
    chmodSync(last, 0o644);
    expect(output).toContain('Nothing was written');
    expect(output).toContain('src/react/index.ts');
    expect(code).toBe(1);
    expect(snapshot()).toEqual(before);

    expect(await scaffold('funnel')).toMatchObject({ code: 0 });
  });

  it('adds a second chart next to the first', async () => {
    const { code, output } = await scaffold('orbit');
    expect(output).toContain('OrbitChart is scaffolded');
    expect(code).toBe(0);
  });
});

describe.concurrent('bin/new chart', () => {
  it.each(['tsconfig.json', 'tsconfig.ember.json', 'demo/tsconfig.json'])(
    'type-checks against %s',
    async (project) => {
      expect(await bin('tsc', '-p', project)).toEqual({ code: 0, output: '' });
    }
  );

  it('passes the tests it writes', async () => {
    const tests = ['tests/funnel.test.ts', 'tests/orbit.test.ts'];
    expect(await bin('vitest', 'run', ...tests)).toMatchObject({ code: 0 });
  });

  it.each([
    ['is a chart already', 'funnel', 'a chart named "funnel" exists'],
    ['is Sparkline, the one without the suffix', 'sparkline', 'a chart named "sparkline" exists'],
    ['is the base class', 'base', 'src/charts/BaseChart.ts exists'],
    ['has a test of its own already', 'theme', 'tests/theme.test.ts exists'],
    ['names a type the package has', 'taken', 'src/types.ts has a TakenChartOptions already'],
    ['is a word JavaScript reserves', 'switch', 'reserves'],
    ['has a digit', 'orbit2', 'is not a chart name'],
    ['has a hyphen', 'orbit-2', 'is not a chart name'],
    ['has a space', 'Box Plot', 'is not a chart name'],
    ['is empty', '', 'is not a chart name'],
  ])('refuses a name that %s, and writes nothing', async (_why, name, reason) => {
    const before = snapshot();
    const { code, output } = await scaffold(name);
    expect(output).toContain(reason);
    expect(output).toContain('Nothing was written');
    expect(code).toBe(1);
    expect(snapshot()).toEqual(before);
  });
});
