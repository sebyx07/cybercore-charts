/**
 * The code the demo site prints for a chart: run as it is, it gives the data the page draws.
 */

import { basename, resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RECIPES } from '../demo/src/data/recipes';
import { reactSnippet, toJs } from '../demo/src/lib/snippets';
import { CHART_ROUTES } from '../demo/src/routes';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** What the printed literal evaluates to on a reader's page */
const run = (value: unknown) => runInThisContext(`(${toJs(value)})`) as unknown;

/** 30 records, one every `hours` hours from a local midnight */
const every = (hours: number, more: object = {}) =>
  Array.from({ length: 30 }, (_, i) => ({ x: new Date(2026, 5, 1, i * hours), y: i, ...more }));

describe('a long list of records with dates', () => {
  it.each([
    ['days', () => every(24)],
    ['hours, midnight among them', () => every(3)],
    ['days beside a text with a capital T', () => every(24, { label: 'Total' })],
  ])('keeps local time: %s', (_name, records) => {
    for (const zone of ['America/New_York', 'UTC', 'Asia/Tokyo']) {
      vi.stubEnv('TZ', zone);
      const data = records();
      expect(run(data), zone).toEqual(data);
    }
  });
});

/** Every type error of the files, by name, with the package resolved to its sources */
function typeErrors(files: Map<string, string>): string[] {
  const root = resolve(import.meta.dirname, '..');
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: [],
    paths: { 'cybercore-charts/react': [resolve(root, 'src/react/index.ts')] },
  };
  const disk = ts.createCompilerHost(options);
  const host: ts.CompilerHost = {
    ...disk,
    fileExists: (path) => files.has(path) || disk.fileExists(path),
    getSourceFile: (path, version) => {
      const text = files.get(path);
      return text === undefined
        ? disk.getSourceFile(path, version)
        : ts.createSourceFile(path, text, version, true);
    },
  };
  const program = ts.createProgram([...files.keys()], options, host);
  return [...files.keys()].flatMap((path) =>
    program
      .getSemanticDiagnostics(program.getSourceFile(path))
      .map(
        ({ messageText }) =>
          `${basename(path)}: ${ts.flattenDiagnosticMessageText(messageText, ' ')}`
      )
  );
}

describe('the React code of the gallery', () => {
  it('has no type error in a TypeScript project', () => {
    const files = new Map(
      RECIPES.map(({ id, type, options, dataKey = 'data', data, height }) => {
        const className = CHART_ROUTES.find(({ slug }) => slug === type)?.className ?? '';
        return [
          resolve(import.meta.dirname, `${id}.tsx`),
          reactSnippet({ type, className, options, dataKey, data, height }),
        ];
      })
    );
    expect(files.size).toBe(RECIPES.length);
    expect(typeErrors(files)).toEqual([]);
  });
});
