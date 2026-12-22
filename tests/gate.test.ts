// The gate itself: bin/repo-guards must notice when CI stops running a part of bin/check, and
// bin/check must report what its steps did. Each case runs the real scripts on a copy.
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'cybercore-charts-gate-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

interface Result {
  code: number;
  output: string;
}

// CI and GITHUB_ACTIONS change what bin/check prints: the cases must not depend on where they run.
const { CI: _ci, GITHUB_ACTIONS: _actions, ...env } = process.env;

function run(dir: string, command: string, ...args: string[]): Promise<Result> {
  return new Promise((done) => {
    execFile(join(dir, command), args, { cwd: dir, env }, (error, stdout, stderr) => {
      const code = typeof error?.code === 'number' ? error.code : error ? -1 : 0;
      done({ code, output: stdout + stderr });
    });
  });
}

let copies = 0;

/** A copy of what the scripts read, with `edits` applied: file → [text to find, replacement]. */
function copy(edits: Record<string, [find: string | RegExp, replacement: string]> = {}): string {
  const dir = join(work, String(copies++));
  mkdirSync(dir);
  for (const path of [
    '.claude',
    '.devcontainer',
    '.dz',
    '.github',
    '.mcp.json',
    '.nvmrc',
    'AGENTS.md',
    'CLAUDE.md',
    'README.md',
    'bin',
    'bun.lock',
    'llms.txt',
    'package.json',
    'src/index.ts',
  ]) {
    cpSync(join(ROOT, path), join(dir, path), { recursive: true, verbatimSymlinks: true });
  }
  for (const [file, [find, replacement]] of Object.entries(edits)) {
    const before = readFileSync(join(dir, file), 'utf8');
    const after = before.replace(find, replacement);
    expect(after, `the edit of ${file} matched nothing`).not.toBe(before);
    writeFileSync(join(dir, file), after);
  }
  return dir;
}

async function guards(edits?: Parameters<typeof copy>[0]): Promise<Result> {
  const dir = copy(edits);
  await new Promise((done) => execFile('git', ['init', '--quiet', dir], done));
  return run(dir, 'bin/repo-guards');
}

const CI = '.github/workflows/ci.yml';
const steps = [
  ...readFileSync(join(ROOT, 'bin/check'), 'utf8').matchAll(/^ {2}'([a-z:]+)\|([a-z]+)\|.*'$/gm),
].map(([row, name, shard]) => ({ row, name: String(name), shard: String(shard) }));
const shards = [...new Set(steps.map(({ shard }) => shard))];

describe.concurrent('bin/repo-guards: CI runs the whole gate', () => {
  it('passes on this repository', async ({ expect }) => {
    expect(steps.length).toBeGreaterThan(10);
    expect(shards).toEqual(['static', 'test', 'build', 'visual']);
    expect(await guards()).toMatchObject({ code: 0 });
  });

  it.each(steps)('fails when bin/check loses the step $name', async ({ row, name }) => {
    const { code, output } = await guards({ 'bin/check': [`${row}\n`, ''] });
    expect(output).toContain(`does not run the step '${name}'`);
    expect(code).toBe(1);
  });

  it.each(shards)('fails when no CI job runs the shard %s', async (shard) => {
    const { code, output } = await guards({ [CI]: [`bin/check --shard ${shard}\n`, 'true\n'] });
    expect(output).toContain(`runs the shard '${shard}' 0 times`);
    expect(code).toBe(1);
  });

  it.each(shards)('fails when the job %s does not gate CI OK', async (shard) => {
    const { code, output } = await guards({ [CI]: [`      - ${shard}\n`, ''] });
    expect(output).toContain("does not gate 'CI OK'");
    expect(code).toBe(1);
  });

  it.each<[string, string, string | RegExp, string]>([
    ['its exit code is swallowed', CI, 'shard test\n', 'shard test || true\n'],
    ['it runs another tier', CI, 'bin/check --shard test\n', 'bin/check fast\n'],
    [
      'its step is conditional',
      CI,
      '- run: bin/check --shard test',
      '- if: false\n        run: bin/check --shard test',
    ],
    [
      'the condition follows the command',
      CI,
      '- run: bin/check --shard test',
      '- run: bin/check --shard test\n        if: false',
    ],
    [
      'the docs-only skip widens',
      CI,
      "outputs.code == 'true'",
      "outputs.code == 'true' && github.event_name == 'push'",
    ],
    ['its job is conditional', CI, '  test:\n', '  test:\n    if: github.ref_name == github.sha\n'],
    ['its failure is forgiven', CI, '  test:\n', '  test:\n    continue-on-error: true\n'],
    ['it runs twice', CI, '--shard test\n', '--shard test\n      - run: bin/check --shard test\n'],
    ['CI OK no longer always runs', CI, '    if: always()\n', ''],
    ['CI OK accepts a skipped job', CI, '!= success', '= failure'],
    ['a cache is switched on', CI, 'no-cache: true', 'no-cache: false'],
    [
      'the release skips CI',
      '.github/workflows/release.yml',
      'uses: ./.github/workflows/ci.yml',
      '',
    ],
    ['bun is not pinned exactly', 'package.json', /"bun@[\d.]+"/, '"bun@latest"'],
    ['a second step list appears', 'package.json', '"bin/check"', '"bun run lint && bun run test"'],
  ])('fails when %s', async (_name, file, find, replacement) => {
    expect((await guards({ [file]: [find, replacement] })).code).toBe(1);
  });

  it('fails when a new step is not in the required list', async () => {
    const { code, output } = await guards({
      'bin/check': ['STEPS=(\n', "STEPS=(\n  'extra|static||true'\n"],
    });
    expect(output).toContain('REQUIRED_STEPS does not know');
    expect(code).toBe(1);
  });
});

// A copy whose steps are one-line stand-ins, so the runner is tested without the real tools.
function runner(...rows: string[]): string {
  const dir = copy({
    'bin/check': [/^STEPS=\(\n[^)]*\)$/m, `STEPS=(\n${rows.map((r) => `  '${r}'`).join('\n')}\n)`],
  });
  const { packageManager } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    packageManager: string;
  };
  writeFileSync(join(dir, 'package.json'), `{\n  "packageManager": "${packageManager}"\n}\n`);
  rmSync(join(dir, 'bun.lock'));
  return dir;
}

describe.concurrent('bin/check', () => {
  it('exits 0 and times every step', async () => {
    const { code, output } = await run(runner('one|static||true', 'two|test||true'), 'bin/check');
    expect(output).toMatch(/✔ one +\d+\.\ds\n +✔ two +\d+\.\ds\n.*GREEN/);
    expect(code).toBe(0);
  });

  it('exits 1, names the failure and still runs the independent steps', async () => {
    const dir = runner(
      'bad|static||echo reason; exit 3',
      'after|static|bad|echo ran-after',
      'later|static|after|echo ran-later',
      'other|test||echo done >other.txt'
    );
    const { code, output } = await run(dir, 'bin/check');
    expect(code).toBe(1);
    expect(output).toContain('reason');
    expect(output).toMatch(/✗ bad .*exit 3/);
    expect(output).toMatch(/– after +not run: bad failed/);
    expect(output).toMatch(/– later +not run: after failed/);
    expect(output).not.toMatch(/ran-(after|later)/);
    expect(output).toContain('rerun:           echo reason; exit 3');
    expect(readFileSync(join(dir, 'other.txt'), 'utf8')).toBe('done\n');
  });

  it('never interleaves the output of parallel steps', async () => {
    const talk = (name: string) =>
      `${name}|static||for i in 1 2 3 4; do echo ${name}$i; sleep 0.05; done; false`;
    const { output } = await run(runner(talk('a'), talk('b')), 'bin/check');
    expect(output).toContain('a1\na2\na3\na4\n');
    expect(output).toContain('b1\nb2\nb3\nb4\n');
  });

  it('runs a step only after what it needs, also with one job at a time', async () => {
    const dir = runner(
      'second|test|first|cat first.txt',
      'first|test||sleep 0.1; echo x >first.txt'
    );
    expect((await run(dir, 'bin/check')).code).toBe(0);
    rmSync(join(dir, 'first.txt'));
    writeFileSync(join(dir, 'bin/serial'), '#!/bin/sh\nCHECK_JOBS=1 exec bin/check\n', {
      mode: 0o755,
    });
    expect((await run(dir, 'bin/serial')).code).toBe(0);
  });

  it('--shard runs that shard only, and rejects one that does not exist', async () => {
    const dir = runner('one|static||echo x >one.txt', 'two|test||echo x >two.txt');
    expect((await run(dir, 'bin/check', '--shard', 'test')).code).toBe(0);
    expect(() => readFileSync(join(dir, 'one.txt'))).toThrow();
    expect(readFileSync(join(dir, 'two.txt'), 'utf8')).toBe('x\n');
    expect((await run(dir, 'bin/check', '--shard', 'tests')).code).toBe(2);
  });

  it('exits 75 without grading anything when the environment is missing', async () => {
    const dir = runner('one|static||echo x >one.txt');
    writeFileSync(join(dir, '.nvmrc'), '999\n');
    const { code, output } = await run(dir, 'bin/check');
    expect(code).toBe(75);
    expect(output).toContain('fix:');
    expect(() => readFileSync(join(dir, 'one.txt'))).toThrow();
  });
});
