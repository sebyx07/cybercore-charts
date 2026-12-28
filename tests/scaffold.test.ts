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
const SCRIPT = 'bin/_new-chart.mjs';
const scaffold = (name: string) => run('node', SCRIPT, name);
/** Every file of the copy with its content, to show that a failed run left no trace. */
function snapshot(): Record<string, string> {
  return Object.fromEntries(
    ['.', 'demo/src', 'src', 'tests']
      .flatMap((path) =>
        readdirSync(join(dir, path), { recursive: path !== '.' }).map((file) =>
          join(path, String(file))
        )
      )
      .filter((file) => statSync(join(dir, file)).isFile())
      .map((file) => [file, readFileSync(join(dir, file), 'utf8')])
  );
}

beforeAll(() => {
  for (const path of [
    '.prettierrc',
    'CHANGELOG.md',
    'README.md',
    'bin/_docs-check.mjs',
    'bin/_new-chart.mjs',
    'bunfig.toml',
    'demo',
    'llms.txt',
    'package.json',
    'scripts',
    'src',
    'tests/ember',
    'tests/helpers',
    'tsconfig.ember.json',
    'tsconfig.json',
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
  it.each(['tests/funnel.test.ts', 'src/cdn.ts'])(
    'does not overwrite what somebody saves meanwhile (%s)',
    async (file) => {
      // It formats between reading and writing: that is when they save.
      const tools = mkdtempSync(join(tmpdir(), 'cybercore-charts-tools-'));
      const { output: bun } = await run('bun', '-p', 'process.execPath');
      const editor = `#!/bin/sh\necho '// mine' >> ${file}\nexec '${bun.trim()}' "$@"\n`;
      writeFileSync(join(tools, 'bun'), editor, { mode: 0o755 });
      const before = snapshot();
      const path = `${tools}:${process.env['PATH']}`;
      const { code, output } = await run('env', `PATH=${path}`, 'node', SCRIPT, 'funnel');
      const mine = readFileSync(join(dir, file), 'utf8');
      const original = before[file];
      if (original === undefined) rmSync(join(dir, file));
      else writeFileSync(join(dir, file), original);
      rmSync(tools, { recursive: true });
      expect(output).toContain(file);
      expect(output).toContain('Nothing was written');
      expect(code).toBe(1);
      expect(mine).toMatch(/\/\/ mine\n$/);
      expect(mine.replaceAll('// mine\n', '')).toBe(original ?? '');
      expect(snapshot()).toEqual(before);
    }
  );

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
  it('starts the docs, whose snippets are right', async () => {
    const { code, output } = await run('node', 'bin/_docs-check.mjs', 'README.md', 'llms.txt');
    expect(output).toMatch(/\d+ snippet\(s\) type-checked/);
    expect(code).toBe(0);
    for (const [file, text] of [
      ['README.md', '(https://sebyx07.github.io/cybercore-charts/charts/orbit/)'],
      ['llms.txt', '## Orbit chart'],
      ['CHANGELOG.md', '- **Orbit chart.** TODO:'],
    ]) {
      expect(readFileSync(join(dir, file), 'utf8')).toContain(text);
    }
  });

  it.each(['tsconfig.json', 'tsconfig.ember.json', 'demo/tsconfig.json'])(
    'type-checks against %s',
    async (project) => {
      const { code, output } = await run('bun', 'check', '--no-script', '-p', project);
      expect(output).toContain('No type errors in');
      expect(code).toBe(0);
    }
  );

  it('passes the tests it writes', async () => {
    const { code, output } = await run('bun', 'run', 'test', 'funnel.test.ts', 'orbit.test.ts');
    expect(output).toContain('across 2 files');
    expect(code).toBe(0);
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
