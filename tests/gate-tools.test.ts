// The tools of the gate, with this repository's configuration: each must report what is planted in
// a copy of the layout. A tool that looks at no file, or skips a rule, would pass everything.
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { afterAll, describe, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'cybercore-charts-tools-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let copies = 0;

/** Runs a package.json script where only the configuration and `files` exist */
function runOn(
  files: Record<string, string>,
  script: string
): Promise<{ code: number; output: string }> {
  const dir = join(work, String(copies++));
  mkdirSync(dir);
  for (const path of [
    '.gitignore',
    '.prettierignore',
    '.prettierrc',
    'bunfig.toml',
    'demo/tsconfig.json',
    'demo/tsconfig.node.json',
    'eslint.config.js',
    'eslint.leaks.config.js',
    'package.json',
    'scripts/ember-modules.ts',
    'tsconfig.ember.json',
    'tsconfig.json',
    'tsconfig.node.json',
    'tsconfig.test.json',
  ]) {
    cpSync(join(ROOT, path), join(dir, path));
  }
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return new Promise((done) => {
    execFile('bun', ['run', '--silent', script], { cwd: dir }, (error, stdout, stderr) => {
      const code = typeof error?.code === 'number' ? error.code : error ? -1 : 0;
      done({ code, output: stdout + stderr });
    });
  });
}

/** One file per project of `typecheck` */
const PROJECTS = [
  'src/planted.ts',
  'src/ember/planted.ts',
  'tests/planted.test.ts',
  'tests/ember/planted.test.ts',
  'scripts/planted.ts',
  'demo/src/planted.ts',
  'demo/vite/planted.ts',
];
const inEach = (text: string) => Object.fromEntries(PROJECTS.map((path) => [path, text]));

describe.concurrent('the tools of the gate', () => {
  it('typecheck finds an error under every tsconfig', async ({ expect }) => {
    const { code, output } = await runOn(inEach("export const n: number = 'x';\n"), 'typecheck');
    expect(PROJECTS.filter((path) => !output.includes(path))).toEqual([]);
    expect(code).not.toBe(0);
  });

  it('typecheck passes the same files without the error', async ({ expect }) => {
    expect(await runOn(inEach('export const n: number = 1;\n'), 'typecheck')).toMatchObject({
      code: 0,
    });
  });

  it('format:check finds a badly formatted file of every type', async ({ expect }) => {
    const bad: Record<string, string> = {
      cjs: 'module.exports = {a:1}',
      html: '<p   class="a" >x</p>',
      js: 'export  const a = "x"',
      json: '{"a":1}',
      md: '#   Title\n* a\n* b\n',
      mjs: 'export  const a = "x"',
      scss: '.a{color:red}',
      ts: 'export  const a = "x"',
      tsx: 'export  const a = "x"',
      yaml: 'a:   1\n',
      yml: 'a:   1\n',
    };
    const files = Object.entries(bad).flatMap(([type, text]) =>
      ['', 'demo/src/', '.github/'].map((dir) => [`${dir}planted.${type}`, text] as const)
    );
    const { code, output } = await runOn(Object.fromEntries(files), 'format:check');
    expect(files.filter(([path]) => !output.includes(` ${path}\n`))).toEqual([]);
    expect(code).toBe(1);
  });

  it('lint finds a problem of every family of rules', async ({ expect }) => {
    const { code, output } = await runOn(
      {
        ...inEach('debugger;\nexport const n: any = 1;\nvoid 0;\nPromise.resolve(1);\n'),
        'bin/planted.mjs': 'debugger;\n',
        'demo/src/planted.tsx':
          "import { useState } from 'react';\n" +
          'export function Planted({ on, all }: { on: boolean; all: number[] }) {\n' +
          '  const [n] = on ? useState(0) : [1];\n' +
          '  return <p>{n}<img src="x" />{all.map((one) => <b>{one}</b>)}</p>;\n}\n',
      },
      'lint'
    );
    for (const rule of [
      'no-debugger',
      '@typescript-eslint/no-explicit-any',
      '@typescript-eslint/no-floating-promises',
      '@eslint-react/no-missing-key',
      'jsx-a11y-x/alt-text',
      'react-hooks/rules-of-hooks',
    ]) {
      // Without quotes: bun writes another format for coding agents than for people and CI
      expect(output, rule).toContain(rule);
    }
    expect([...PROJECTS, 'bin/planted.mjs'].filter((path) => !output.includes(path))).toEqual([]);
    expect(code).toBe(1);
  });

  // ESLint runs this one rule, because `bun lint` stops at either component: eslint.leaks.config.js
  it('lint finds a number that JSX would print, and accepts a condition', async ({ expect }) => {
    const on = (type: string) => ({
      'demo/src/planted.tsx': "export { Planted } from '@cybercore-charts/react/planted';\n",
      'src/react/planted.tsx': `export const Planted = ({ on }: { on: ${type} }) => <p>{on && <b>x</b>}</p>;\n`,
    });
    const leaking = await runOn(on('number'), 'lint');
    expect(leaking.output).toContain('no-leaked-conditional-rendering');
    expect(leaking.code).toBe(1);
    expect(await runOn(on('boolean'), 'lint')).toMatchObject({ code: 0 });
  });

  it('test fails for a wrong value, a rejected promise and a suite that is empty', async ({
    expect,
  }) => {
    const planted = (body: string) => ({
      'tests/planted.test.ts': `import { expect, it } from 'vitest';\nit('planted', ${body});\n`,
    });
    for (const body of [
      '() => expect(1).toBe(2)',
      'async () => { await expect(Promise.reject(new Error())).resolves.toBe(1); }',
      '() => Promise.reject(new Error())',
    ]) {
      expect((await runOn(planted(body), 'test')).code, body).toBe(1);
    }
    expect((await runOn(planted('() => expect(1).toBe(1)'), 'test')).code).toBe(0);
    expect((await runOn({}, 'test')).code).toBe(1);
  });
});
