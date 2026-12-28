// Runs the unit tests some files are about: the tests among them, those whose imports reach one,
// and those that run one as a script. `bun test` has no such selection. Used by `bin/check files`.
//
//   bun scripts/related-tests.ts src/utils/math.ts
//   bun scripts/related-tests.ts --list src/utils/math.ts    only prints them
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const list = process.argv[2] === '--list';
const paths = process.argv.slice(list ? 3 : 2);

/** Tests that run or copy these files instead of importing them */
const RUN_BY: Record<string, RegExp> = {
  'tests/bin-scripts.test.ts': /^bin\//,
  'tests/gate-tools.test.ts':
    /^(\.prettierrc|bunfig\.toml|eslint(\.leaks)?\.config\.js|package\.json|scripts\/ember-modules\.ts|(demo\/)?tsconfig(\.\w+)?\.json)$/,
  'tests/gate.test.ts':
    /^(bin\/(_dx\.sh|check|docs-check|repo-guards)|\.github\/.+|scripts\/(visual\.sh|related-tests\.ts))$/,
  'tests/release.test.ts': /^scripts\/changelog-notes\.sh$/,
  'tests/scaffold.test.ts': /^bin\/(_new-chart\.mjs|new)$/,
};

// `<T>(x)` is a generic function in a .ts file and markup in a .tsx one. JavaScript may hold markup.
const typescript = new Bun.Transpiler({ loader: 'ts' });
const markup = new Bun.Transpiler({ loader: 'tsx' });
const known = new Map<string, string[]>();

/** The files of this repository a module imports. An import of types only is none. */
function importsOf(file: string): string[] {
  let files = known.get(file);
  if (!files) {
    files = /\.[cm]?[jt]sx?$/.test(file)
      ? (/^\.[cm]?ts$/.test(extname(file)) ? typescript : markup)
          .scanImports(readFileSync(file, 'utf8'))
          .filter(({ path }) => path.startsWith('.'))
          .map(({ path }) => Bun.resolveSync(path, dirname(file)))
      : [];
    known.set(file, files);
  }
  return files;
}

const wanted = new Set(paths.map((path) => resolve(ROOT, path)));
function reaches(file: string, seen = new Set<string>()): boolean {
  if (wanted.has(file)) {
    return true;
  }
  seen.add(file);
  return importsOf(file).some((next) => !seen.has(next) && reaches(next, seen));
}

const tests = [...new Bun.Glob('tests/**/*.test.ts').scanSync(ROOT)]
  .filter((test) => paths.some((path) => RUN_BY[test]?.test(path)) || reaches(resolve(ROOT, test)))
  .sort();

if (list) {
  console.log(tests.join('\n'));
} else if (tests.length === 0) {
  console.log('no unit test is about these files');
} else {
  const args = ['run', '--silent', 'test', ...tests.map((test) => `./${test}`)];
  process.exit(spawnSync('bun', args, { cwd: ROOT, stdio: 'inherit' }).status ?? 1);
}
