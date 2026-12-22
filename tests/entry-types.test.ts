/**
 * Whatever a user needs to type an option, a callback or a ref is importable
 * from the entry they use.
 */

import { resolve } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const source = (file: string) => resolve(import.meta.dirname, '../src', file);
const ENTRIES = ['index.ts', 'react/index.ts', 'ember/index.ts', 'element/index.ts'];

const program = ts.createProgram([...ENTRIES, 'types.ts'].map(source), {
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  noLib: true,
  types: [],
});
const checker = program.getTypeChecker();

function exportsOf(file: string): string[] {
  const module = checker.getSymbolAtLocation(program.getSourceFile(source(file))!)!;
  return checker.getExportsOfModule(module).map((symbol) => symbol.name);
}

describe('types of an entry', () => {
  it.each(ENTRIES)('%s exports every type of src/types.ts', (entry) => {
    const types = exportsOf('types.ts');
    expect(types).toContain('ChartAnnotation');
    expect(types.filter((name) => !exportsOf(entry).includes(name))).toEqual([]);
  });

  it('element/index.ts exports what types a <cyber-chart>', () => {
    expect(exportsOf('element/index.ts')).toEqual(
      expect.arrayContaining(['ChartType', 'ChartOptionsMap', 'ChartInstanceMap'])
    );
  });
});
