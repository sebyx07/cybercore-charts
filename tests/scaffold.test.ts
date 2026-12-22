// bin/new: a scaffolded chart must type-check in every registry and pass its own test, untouched.
import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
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
const bin = (tool: string, ...args: string[]) => run(join('node_modules/.bin', tool), ...args);

beforeAll(async () => {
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
  expect(await scaffold('funnel')).toMatchObject({ code: 0 });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.concurrent('bin/new chart', () => {
  it.each(['tsconfig.json', 'tsconfig.ember.json', 'demo/tsconfig.json'])(
    'type-checks against %s',
    async (project) => {
      expect(await bin('tsc', '-p', project)).toEqual({ code: 0, output: '' });
    }
  );

  it('passes the test it writes', async () => {
    expect(await bin('vitest', 'run', 'tests/funnel.test.ts')).toMatchObject({ code: 0 });
  });

  it('refuses a name that is taken or malformed, and writes nothing', async () => {
    const before = readFileSync(join(dir, 'src/index.ts'), 'utf8');
    for (const name of ['funnel', 'sparkline', 'Box Plot', '']) {
      const { code, output } = await scaffold(name);
      expect(code).toBe(1);
      expect(output).toContain('Nothing was written');
    }
    expect(readFileSync(join(dir, 'src/index.ts'), 'utf8')).toBe(before);
    expect(existsSync(join(dir, 'src/charts/SparklineChart.ts'))).toBe(false);
  });
});
