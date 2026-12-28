// The gate itself: bin/repo-guards must notice when CI stops running a part of bin/check, and
// bin/check must report what its steps did. Each case runs the real scripts on a copy.
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import playwright from '../playwright.config';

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
  return runWith({}, dir, command, ...args);
}

/** `run` with extra environment variables. A command that hangs is ended and reported as -1. */
function runWith(
  extra: Record<string, string>,
  dir: string,
  command: string,
  ...args: string[]
): Promise<Result> {
  return new Promise((done) => {
    const options = { cwd: dir, env: { ...env, ...extra }, timeout: 30_000 };
    execFile(join(dir, command), args, options, (error, stdout, stderr) => {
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
  await new Promise((done) => execFile('git', ['init', '--quiet', '--template=', dir], done));
  return run(dir, 'bin/repo-guards');
}

const CI = '.github/workflows/ci.yml';
const RELEASE = '.github/workflows/release.yml';
const steps = [
  ...readFileSync(join(ROOT, 'bin/check'), 'utf8').matchAll(/^ {2}'([a-z:]+)\|([a-z]+)\|.*'$/gm),
].map(([row, name, shard]) => ({ row, name: String(name), shard: String(shard) }));
const shards = [...new Set(steps.map(({ shard }) => shard))];

const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
};
/** The scripts a command runs: `bun run --silent x`, `bun run --parallel 'x:*'`, and theirs. */
function scriptsOf(command: string): string[] {
  return [...command.matchAll(/bun run (?:--[\w-]+ )+'?([\w:*]+)'?/g)]
    .flatMap(([, name = '']) =>
      name.endsWith('*')
        ? Object.keys(scripts).filter((script) => script.startsWith(name.slice(0, -1)))
        : [name]
    )
    .flatMap((name) => [name, ...scriptsOf(scripts[name] ?? '')]);
}
const gateScripts = [...new Set(steps.flatMap(({ row }) => scriptsOf(row)))];

describe.concurrent('bin/repo-guards: CI runs the whole gate', () => {
  it('passes on this repository', async ({ expect }) => {
    expect(steps.length).toBeGreaterThan(10);
    expect(shards).toEqual(['static', 'test', 'build', 'visual', 'behaviour']);
    expect(await guards()).toMatchObject({ code: 0 });
  });

  it('fails for every step bin/check loses', async ({ expect }) => {
    const { code, output } = await guards({ 'bin/check': [/^ {2}'[a-z:]+\|[a-z]+\|.*'\n/gm, ''] });
    const missing = steps.filter(({ name }) => !output.includes(`does not run the step '${name}'`));
    expect(missing).toEqual([]);
    expect(code).toBe(1);
  });

  it('fails when bin/check loses one step', async ({ expect }) => {
    const { row, name } = steps[0];
    const { code, output } = await guards({ 'bin/check': [`${row}\n`, ''] });
    expect(output.match(/does not run the step/g)).toHaveLength(1);
    expect(output).toContain(`does not run the step '${name}'`);
    expect(code).toBe(1);
  });

  it('fails for every script that runs nothing', async ({ expect }) => {
    const body = new RegExp(`^( {4}"(?:${gateScripts.join('|')})": )".*"`, 'gm');
    const { code, output } = await guards({ 'package.json': [body, '$1"true"'] });
    const accepted = gateScripts.filter(
      (name) => !output.includes(`package.json's "${name}" script is not what the gate pins`)
    );
    expect(accepted).toEqual([]);
    expect(code).toBe(1);
  });

  it('knows every script the gate reaches', () => {
    expect(gateScripts).toEqual(
      expect.arrayContaining(['test', 'typecheck:src', 'build:umd', 'lint:leaks'])
    );
  });

  it('fails when a docs-only change would skip more than the screenshots', async () => {
    const { code, output } = await guards({
      'bin/check': ["'build:demo|build|", "'build:demo|visual|"],
    });
    expect(output).toContain('a docs-only change would skip');
    expect(output).toContain('build:demo');
    expect(code).toBe(1);
  });

  it('fails for every shard no CI job runs', async ({ expect }) => {
    const { code, output } = await guards({ [CI]: [/bin\/check --shard [a-z]+\n/g, 'true\n'] });
    const run = shards.filter((shard) => !output.includes(`runs the shard '${shard}' 0 times`));
    expect(run).toEqual([]);
    expect(code).toBe(1);
  });

  it('fails for every job that does not gate CI OK', async ({ expect }) => {
    const needs = new RegExp(`^ {6}- (?:${shards.join('|')})\\n`, 'gm');
    const { code, output } = await guards({ [CI]: [needs, ''] });
    const [, jobs = ''] = output.split("does not gate 'CI OK'\n");
    expect(shards.filter((shard) => !jobs.includes(`    ${shard}\n`))).toEqual([]);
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
      "outputs.code != 'false'",
      "outputs.code != 'false' && github.event_name == 'push'",
    ],
    ['more than prose counts as docs', CI, 'endswith(".md")', 'endswith(".ts")'],
    [
      'the docs-only skip moves to another shard',
      CI,
      '- run: bin/check --shard test',
      "- if: steps.changes.outputs.code != 'false'\n        run: bin/check --shard test",
    ],
    [
      'the condition of the report moves to a shard',
      CI,
      '- run: bin/check --shard test',
      '- if: failure()\n        run: bin/check --shard test',
    ],
    [
      'the condition is a quoted key',
      CI,
      '- run: bin/check --shard test',
      '- run: bin/check --shard test\n        "if": false',
    ],
    [
      'its step runs in a shell that ignores the command',
      CI,
      '- run: bin/check --shard test',
      '- run: bin/check --shard test\n        shell: "true {0}"',
    ],
    ['every step does', CI, 'jobs:\n', 'defaults:\n  run:\n    shell: "true {0}"\njobs:\n'],
    [
      'its job runs in no configuration',
      CI,
      '  test:\n',
      '  test:\n    strategy:\n      matrix:\n        exclude: [a]\n',
    ],
    ['its job is conditional', CI, '  test:\n', '  test:\n    if: github.ref_name == github.sha\n'],
    ['its failure is forgiven', CI, '  test:\n', '  test:\n    continue-on-error: true\n'],
    ['it runs twice', CI, '--shard test\n', '--shard test\n      - run: bin/check --shard test\n'],
    [
      'the gate of the visual shard has the condition of its report',
      CI,
      "if: steps.changes.outputs.code != 'false'",
      'if: failure()',
    ],
    [
      'an unreadable change counts as docs',
      CI,
      "outputs.code != 'false'",
      "outputs.code == 'true'",
    ],
    ['CI OK no longer always runs', CI, '    if: always()\n', ''],
    ['CI OK accepts a skipped job', CI, '!= success', '= failure'],
    ['a cache is switched on', CI, 'no-cache: true', 'no-cache: false'],
    ['the release skips CI', RELEASE, 'uses: ./.github/workflows/ci.yml', ''],
    ['publishing does not wait for CI', RELEASE, 'needs: [version, verify]', 'needs: [version]'],
    ['the release publishes nothing', RELEASE, 'run: npm publish', 'run: npm pack'],
    ['provenance is dropped', RELEASE, ' --provenance', ''],
    ['the hash of the CDN snippet is not checked', RELEASE, 'run: bun run check:cdn', 'run: true'],
    [
      'the CDN snippet is checked before the build',
      RELEASE,
      /( {6}- name: Build the library\n.*\n)([^]*?check:cdn\n)/,
      '$2$1',
    ],
    [
      'the publish step is switched off',
      RELEASE,
      '- name: Publish\n',
      '- name: Publish\n        if: false\n',
    ],
    [
      'publishing ignores the result of CI',
      RELEASE,
      "needs: [version, verify]\n    if: needs.version.outputs.publish == 'true'",
      "needs: [version, verify]\n    if: always() && needs.version.outputs.publish == 'true'",
    ],
    [
      'another job publishes',
      RELEASE,
      '  github-release:\n',
      '  early:\n    steps:\n      - run: npm publish\n  github-release:\n',
    ],
    [
      'a script is defined twice',
      'package.json',
      '"test:watch"',
      '"test": "true",\n    "test:watch"',
    ],
    ['a script is softened', 'package.json', '--timeout=60000",', '--timeout=60000 || true",'],
    ['text of bin/new is left', 'README.md', '# ', '# TODO: '],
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

describe.concurrent('bin/repo-guards: the files agents read', () => {
  /** Runs the guards with one more file, and a grep that fails when an argument matches `pattern`. */
  async function guardsWith(files: Record<string, string>, pattern: string): Promise<Result> {
    const dir = copy();
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    const tools = mkdtempSync(join(work, 'grep-'));
    const fails = `for a; do case "$a" in ${pattern}) echo "grep: $a" >&2; exit 2 ;; esac; done`;
    const grep = `#!/bin/sh\n${fails}\nexec /usr/bin/grep "$@"\n`;
    writeFileSync(join(tools, 'grep'), grep, { mode: 0o755 });
    await new Promise((done) => execFile('git', ['init', '--quiet', '--template=', dir], done));
    return runWith({ PATH: `${tools}:${env['PATH']}` }, dir, 'bin/repo-guards');
  }
  /** What grep on macOS does not have */
  const PERL = '-*P*';

  it('cannot hold an invisible character, also where grep has no -P', async ({ expect }) => {
    const invisible = [0x200b, 0x200c, 0x200d, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060]
      .concat([0x2066, 0x2067, 0x2068, 0x2069, 0xfeff])
      .map((code) => `U+${code.toString(16)} ${String.fromCodePoint(code)}`);
    const text = ['visible … – — ’ é', ...invisible].join('\n');
    const { code, output } = await guardsWith({ '.claude/a.md': text }, PERL);
    expect(invisible.filter((line) => !output.includes(line))).toEqual([]);
    expect(output).not.toContain('visible …');
    expect(code).toBe(1);
    expect(await guardsWith({}, PERL)).toMatchObject({ code: 0 });
  });

  it('are found whatever they are called', async ({ expect }) => {
    const files = {
      '.claude/skills/résumé/SKILL.md': '<!-- a -->',
      '.claude/a "b"\n.md': '<!-- b -->',
    };
    const { code, output } = await guardsWith(files, PERL);
    expect(output).toContain('<!-- a -->');
    expect(output).toContain('<!-- b -->');
    expect(code).toBe(1);
  });

  it('are not passed as clean by a grep that cannot read them', async ({ expect }) => {
    const { code, output } = await guardsWith({}, 'llms.txt');
    expect(output).toContain('could not be searched');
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
    expect(output).toMatch(/– after +not run: bad did not pass/);
    expect(output).toMatch(/– later +not run: after did not pass/);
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
    const serial = await runWith({ BIN_CHECK_JOBS: '1' }, dir, 'bin/check');
    expect(serial.output).toContain('up to 1 at once');
    expect(serial.code).toBe(0);
  });

  it.each(['0', '-1', '08', '1.5', 'abc', ' ', '99999999999999999999'])(
    'refuses BIN_CHECK_JOBS=%s instead of starting nothing',
    async (jobs) => {
      const dir = runner('one|static||echo x >one.txt');
      const { code, output } = await runWith({ BIN_CHECK_JOBS: jobs }, dir, 'bin/check');
      expect(output).toContain(`BIN_CHECK_JOBS must be a number from 1 to 999; it is '${jobs}'`);
      expect(output).not.toContain(': GREEN');
      expect(code).toBe(2);
    }
  );

  // The step's process group is a bash that records the exit code ($PPID here) and the command.
  it.each([
    ['is killed before it reports', 'KILL'],
    ['is stopped', 'STOP'],
  ])('fails, and does not wait, when a step %s', async (_name, signal) => {
    const dir = runner(
      `gone|static||echo $$ >pid; kill -${signal} $PPID; sleep 50`,
      'after|static|gone|true',
      'other|test||true'
    );
    const { code, output } = await run(dir, 'bin/check');
    // What the step had started is gone too.
    const orphan = Number(readFileSync(join(dir, 'pid'), 'utf8'));
    expect(() => process.kill(orphan, 0)).toThrow();
    expect(output).toContain('killed before it could report');
    expect(output).toMatch(/✗ gone .*exit 137/);
    expect(output).toMatch(/– after +not run: gone did not pass/);
    expect(output).not.toContain(': GREEN');
    expect(code).toBe(1);
  });

  it.each([
    ['steps wait for each other', ['a|static|b|true', 'b|static|a|true', 'c|test||true'], 'b'],
    ['a step waits for itself', ['a|static|a|true', 'c|test||true'], 'a'],
    ['a step waits for one that does not exist', ['a|static|typo|true', 'c|test||true'], 'typo'],
  ])('fails when %s', async (_name, rows, need) => {
    const { code, output } = await run(runner(...rows), 'bin/check');
    expect(output).toContain(`not run: ${need} did not pass`);
    expect(output).toMatch(/✔ c /);
    expect(output).not.toContain(': GREEN');
    expect(code).toBe(1);
  });

  it('fails when there is nothing to run', async () => {
    const { code, output } = await run(runner(), 'bin/check');
    expect(output).not.toContain(': GREEN');
    expect(code).toBe(1);
  });

  it('--shard runs that shard only, and rejects one that does not exist', async () => {
    const dir = runner('one|static||echo x >one.txt', 'two|test||echo x >two.txt');
    expect((await run(dir, 'bin/check', '--shard', 'test')).code).toBe(0);
    expect(() => readFileSync(join(dir, 'one.txt'))).toThrow();
    expect(readFileSync(join(dir, 'two.txt'), 'utf8')).toBe('x\n');
    expect((await run(dir, 'bin/check', '--shard', 'tests')).code).toBe(2);
  });

  it('--shard also runs the steps its own ones need from another shard', async () => {
    const dir = runner(
      'shots|visual|site docker-free|cat site.txt',
      'docker-free|static||true',
      'site|build|base|cp base.txt site.txt',
      'base|build||echo x >base.txt',
      'other|build||echo x >other.txt'
    );
    const { code, output } = await run(dir, 'bin/check', '--shard', 'visual');
    expect(output).toContain('4 step(s)');
    expect(code).toBe(0);
    expect(() => readFileSync(join(dir, 'other.txt'))).toThrow();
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

/** A commit of `files` as origin/main, on which the tests then change something */
async function repository(files: Record<string, string>): Promise<string> {
  const dir = runner('guards|static||true');
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  Object.entries(files).forEach(([path, text]) => write(path, text));
  const git = (...args: string[]) =>
    new Promise((done) => execFile('git', args, { cwd: dir, env }, done));
  await git('init', '--quiet', '--template=');
  await git('add', '.');
  await git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '--message=base');
  await git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return dir;
}

describe.concurrent('bin/check files and changed', () => {
  const lines = ({ output }: Result) =>
    Object.fromEntries(
      output
        .trim()
        .split('\n')
        .map((line) => line.split('\t') as [step: string, command: string])
    );

  it('grades the named files, each by the tools that know its type', async ({ expect }) => {
    const dir = await repository({
      'src/a.ts': '',
      'src/ember/b.ts': '',
      'demo/src/c.tsx': 'a && b',
      'demo/src/d.tsx': 'a',
      'docs/e.md': '',
      LICENSE: '',
    });
    const paths = ['./src/a.ts', join(dir, 'src/ember/b.ts'), 'demo/src/c.tsx', 'demo/src/d.tsx'];
    const steps = await run(dir, 'bin/check', 'files', ...paths, 'docs/e.md', 'LICENSE', '--list');
    const only = '--no-follow-imports';
    expect(lines(steps)).toEqual({
      lint: "bun lint --no-script 'src/a.ts' 'src/ember/b.ts' 'demo/src/c.tsx' 'demo/src/d.tsx'",
      'lint:leaks':
        "bunx --no-install eslint --quiet --config eslint.leaks.config.js 'demo/src/c.tsx'",
      'format:check':
        "bun fmt --no-script --check 'src/a.ts' 'src/ember/b.ts' 'demo/src/c.tsx' 'demo/src/d.tsx' 'docs/e.md'",
      'types tsconfig': `bun check --no-script -p tsconfig.json ${only} 'src/a.ts'`,
      'types tsconfig.ember': `bun check --no-script -p tsconfig.ember.json ${only} 'src/ember/b.ts'`,
      'types demo/tsconfig': `bun check --no-script -p demo/tsconfig.json ${only} 'demo/src/c.tsx' 'demo/src/d.tsx'`,
      test: "bun scripts/related-tests.ts 'src/a.ts' 'src/ember/b.ts'",
    });
  });

  it('grades a configuration by the tests that use it, not by its format alone', async ({
    expect,
  }) => {
    const paths = ['.prettierrc', 'bunfig.toml', 'demo/tsconfig.json', 'package.json'];
    const dir = await repository(Object.fromEntries(paths.map((path) => [path, '{}'])));
    for (const path of paths) {
      const steps = await run(dir, 'bin/check', 'files', path, '--list');
      expect(lines(steps).test).toBe(`bun scripts/related-tests.ts '${path}'`);
    }
  });

  it('refuses files nothing would check, and files that do not exist', async ({ expect }) => {
    const dir = await repository({ LICENSE: '' });
    const nothing = await run(dir, 'bin/check', 'files', 'LICENSE');
    expect(nothing.output).toContain('nothing in this tier checks LICENSE');
    expect(nothing.code).toBe(2);
    expect((await run(dir, 'bin/check', 'files', 'src/typo.ts')).code).toBe(2);
  });

  it('changed takes what is edited and new, not what is deleted or ignored', async ({ expect }) => {
    const dir = await repository({
      '.gitignore': 'out/\n',
      'docs/edited one.md': 'a\n',
      'docs/gone.md': 'a\n',
      'docs/same.md': 'a\n',
    });
    writeFileSync(join(dir, 'docs/edited one.md'), 'b\n');
    writeFileSync(join(dir, 'docs/new.md'), 'a\n');
    rmSync(join(dir, 'docs/gone.md'));
    mkdirSync(join(dir, 'out'));
    writeFileSync(join(dir, 'out/built.md'), 'a\n');
    const { output } = await run(dir, 'bin/check', 'changed', '--list');
    expect(output).toBe(
      "guards\ttrue\nformat:check\tbun fmt --no-script --check 'docs/edited one.md' 'docs/new.md'\n"
    );
  });

  it('changed says which staged content it did not see', async ({ expect }) => {
    const dir = await repository({ 'docs/restored.md': 'a\n', 'docs/same.md': 'a\n' });
    const git = (...args: string[]) =>
      new Promise((done) => execFile('git', args, { cwd: dir, env }, done));
    for (const file of ['docs/restored.md', 'docs/gone.md']) writeFileSync(join(dir, file), 'b\n');
    await git('add', 'docs');
    writeFileSync(join(dir, 'docs/restored.md'), 'a\n');
    rmSync(join(dir, 'docs/gone.md'));
    const { code, output } = await run(dir, 'bin/check', 'changed');
    expect(output).toMatch(/not graded, staged .*: docs\/gone\.md docs\/restored\.md \n/);
    expect(code).toBe(0);
  });

  it('changed exits 75 where there is no origin/main', async ({ expect }) => {
    const { code, output } = await run(runner(), 'bin/check', 'changed');
    expect(output).toContain('git fetch origin main');
    expect(code).toBe(75);
  });
});

describe.concurrent('scripts/related-tests.ts', () => {
  const related = (path: string) =>
    new Promise<string>((done) => {
      const args = ['scripts/related-tests.ts', '--list', path];
      execFile('bun', args, { cwd: ROOT }, (_error, stdout) => done(stdout));
    });

  it.each([
    ['a test itself', 'tests/ticks.test.ts', 'tests/ticks.test.ts'],
    ['what a test imports', 'src/ember/cyber-chart.ts', 'tests/ember/cyber-chart.test.ts'],
    ['what that imports in turn', 'src/utils/math.ts', 'tests/ember/cyber-chart.test.ts'],
    ['a script a test runs', 'bin/repo-guards', 'tests/gate.test.ts'],
    ['a shell script a test runs', 'scripts/changelog-notes.sh', 'tests/release.test.ts'],
    ['a configuration a test copies', 'eslint.config.js', 'tests/gate-tools.test.ts'],
    ['a preload a test copies', 'scripts/ember-modules.ts', 'tests/gate-tools.test.ts'],
    ['a tsconfig a test copies', 'demo/tsconfig.node.json', 'tests/gate-tools.test.ts'],
    ['the configuration of bun', 'bunfig.toml', 'tests/gate-tools.test.ts'],
    ['the scripts a test runs', 'package.json', 'tests/gate-tools.test.ts'],
    ['the configuration of the formatter', '.prettierrc', 'tests/gate-tools.test.ts'],
    ['a module with a generic arrow function', 'scripts/live.ts', 'tests/live.test.ts'],
  ])('finds the tests of %s', async (_what, path, test) => {
    expect(await related(path)).toContain(`${test}\n`);
  });

  it('leaves out the tests that do not reach a file', async ({ expect }) => {
    const adapter = await related('src/react/GaugeChart.tsx');
    expect(adapter).toContain('tests/react/components.test.ts\n');
    expect(adapter).not.toContain('tests/ticks.test.ts');
    expect(await related('LICENSE')).toBe('\n');
  });
});

it('bin/docs-check reads the migration guide too, when there is one', async () => {
  const dir = runner();
  // A stand-in for the checker: it prints the files it is given.
  writeFileSync(join(dir, 'bin/_docs-check.mjs'), 'console.log(process.argv.slice(2).join());\n');
  expect((await run(dir, 'bin/docs-check')).output).toContain('README.md,llms.txt\n');

  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs/MIGRATION.md'), '');
  const { output } = await run(dir, 'bin/docs-check');
  expect(output).toContain('README.md,llms.txt,docs/MIGRATION.md\n');
});

describe('the browser tests', () => {
  it('run every file in one of the two halves', () => {
    const projects = playwright.projects ?? [];
    const half = (names: string[]) => projects.filter(({ name }) => names.includes(name ?? ''));
    // As scripts/visual.sh starts them
    const script = readFileSync(join(ROOT, 'scripts/visual.sh'), 'utf8');
    expect(script).toContain('--project=pages "$@"');
    expect(script).toContain('--project=behaviour --project=webkit "$@"');
    expect(projects.map(({ name }) => name).sort()).toEqual(['behaviour', 'pages', 'webkit']);
    // The first half takes all but one file, whatever it is called, and the second takes that one.
    expect(half(['pages'])).toMatchObject([{ testIgnore: 'behaviour.spec.ts' }]);
    expect(half(['pages'])[0]).not.toHaveProperty('testMatch');
    for (const project of half(['behaviour', 'webkit'])) {
      expect(project).toMatchObject({ testMatch: 'behaviour.spec.ts' });
      expect(project).not.toHaveProperty('testIgnore');
    }
  });
});
