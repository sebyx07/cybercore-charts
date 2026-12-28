# Stack

- **Library:** TypeScript (`src/`), built by Vite into ESM, CommonJS and a UMD
  bundle with a minified copy under `dist/`; `scripts/build-types.ts` writes the
  type declarations. The optional stylesheet is SCSS, shipped as source
  (`src/styles/`).
- **Adapters:** React components and hooks (`src/react/`) and an Ember modifier
  (`src/ember/`), both over `src/adapters/chart-binding.ts`. React, React DOM,
  `ember-source` and `ember-modifier` are optional peer dependencies.
- **Demo site:** React, React Router and Vite (`demo/`), TypeScript, styled by
  the published cybercore-css package (a devDependency).
- **Tests:** `bun test` with Vitest's API and happy-dom (`tests/`: charts,
  behaviour, accessibility, theme, server import, utilities, adapters);
  Playwright screenshots of every demo page (`tests/visual/`, run in a pinned
  Docker image by `scripts/visual.sh`; CI compares without the image first, and
  the image judges anything that is not green).
- **Lint, format, types:** `bun lint` with `eslint.config.js`, `bun fmt` with
  `.prettierrc`, `bun check` over each `tsconfig`. ESLint itself runs the one
  rule bun cannot (`eslint.leaks.config.js`), and TypeScript writes the
  declarations.
- **Toolchain:** bun as package manager, script runner, test runner, linter,
  formatter and type checker (`bun.lock`; the version is pinned in
  `package.json` `packageManager`), Node 24 (`.nvmrc`) as the runtime of the
  build and of `scripts/`. The published package declares its own Node floor in
  `package.json` `engines`. npm publishes the package: it has trusted publishing
  and provenance, bun does not.
- **Gate:** `bin/check` locally. `.github/workflows/ci.yml` runs the same steps
  as four parallel shards behind the `CI OK` job; `bin/repo-guards` fails when
  one is missing there.
- **Runtime dependencies:** none, by rule (`bin/repo-guards`).

Exact versions are in `package.json`; Dependabot keeps them current.
