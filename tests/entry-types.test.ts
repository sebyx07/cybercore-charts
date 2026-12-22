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

/** Names of the class members in a file that say `@internal`, and of those that do not */
function membersOf(file: string): { internal: string[]; api: string[] } {
  const members = { internal: [] as string[], api: [] as string[] };
  program.getSourceFile(source(file))!.forEachChild((node) => {
    for (const member of ts.isClassDeclaration(node) ? node.members : []) {
      const hidden = ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Private;
      if (member.name && !hidden) {
        const internal = ts.getJSDocTags(member).some((tag) => tag.tagName.text === 'internal');
        members[internal ? 'internal' : 'api'].push(member.name.getText());
      }
    }
  });
  return members;
}

describe('class members that are no API', () => {
  it('are marked @internal, which leaves them out of the declarations', () => {
    const base = membersOf('charts/BaseChart.ts');
    expect(base.internal).toEqual(
      expect.arrayContaining(['activeItem', 'activeItemChanged', 'describeLive', 'settle'])
    );
    expect(base.api).toEqual(expect.arrayContaining(['svg', 'addItem', 'nextFrame', 'toSVG']));
    // What line and bar charts share is theirs alone: CartesianChart is not exported
    const shared = membersOf('charts/CartesianChart.ts');
    expect(shared.internal).toContain('showLinkedX');
    expect(shared.api.filter((name) => !base.api.includes(name))).toEqual([]);
  });
});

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
