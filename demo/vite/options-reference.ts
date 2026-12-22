import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import ts from 'typescript';

import type { MemberDoc, OptionsReference, TypeDoc } from '../src/lib/reference-types.ts';
import type { Plugin } from 'vite';

/**
 * The options reference, read from the library's sources at build time.
 *
 * `virtual:options-reference` holds every exported interface and type alias of
 * src/types.ts with its TSDoc, and the default of every option as written in
 * the `DEFAULT_OPTIONS` of each chart class. Nothing on the site repeats an
 * option by hand, so a new option is documented by the comment above it.
 */

const VIRTUAL_ID = 'virtual:options-reference';
const RESOLVED_ID = `\0${VIRTUAL_ID}`;

/** "(default: 1000)" and "(0-1, default: 0.2)" inside a TSDoc sentence. */
const DEFAULT_IN_TEXT = /\(([^()]*?),?\s*\bdefault:?\s+((?:[^()]|\([^()]*\))+)\)/i;

/** Splits the default out of a doc line: it has a column of its own on the site. */
function splitDefault(text: string): { doc: string; default?: string } {
  const match = DEFAULT_IN_TEXT.exec(text);
  if (!match) {
    return { doc: text };
  }
  const rest = match[1].trim();
  return {
    doc: text
      .replace(match[0], rest ? `(${rest})` : '')
      .replace(/\s+([.,;]|$)/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim(),
    default: match[2].trim(),
  };
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
}

function docOf(node: ts.Node): { text: string; tags: Record<string, string> } {
  const tags: Record<string, string> = {};
  let text = '';
  for (const entry of ts.getJSDocCommentsAndTags(node)) {
    if (ts.isJSDoc(entry)) {
      text = ts.getTextOfJSDocComment(entry.comment) ?? '';
      for (const tag of entry.tags ?? []) {
        tags[tag.tagName.text] = ts.getTextOfJSDocComment(tag.comment) ?? '';
      }
    }
  }
  return { text: text.replace(/\s*\n\s*/g, ' ').trim(), tags };
}

/** One line of source: comments dropped, whitespace collapsed, trailing commas gone. */
function sourceText(node: ts.Node): string {
  return node
    .getText()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/,\s*([}\]])/g, ' $1')
    .replace(/^\| /, '')
    .trim();
}

function membersOf(node: ts.InterfaceDeclaration | ts.TypeLiteralNode): MemberDoc[] {
  const members: MemberDoc[] = [];
  for (const member of node.members) {
    if (!member.name || !(ts.isPropertySignature(member) || ts.isMethodSignature(member))) {
      continue;
    }
    const { text, tags } = docOf(member);
    const split = splitDefault(text);
    const type = ts.isMethodSignature(member)
      ? sourceText(member)
          .replace(/^[\w$]+\??/, '')
          .replace(/;$/, '')
      : member.type
        ? sourceText(member.type)
        : 'unknown';
    members.push({
      name: member.name.getText(),
      type,
      required: !member.questionToken,
      doc: split.doc,
      default: tags.default ?? tags.defaultValue ?? split.default,
    });
  }
  return members;
}

function typesIn(file: string): Record<string, TypeDoc> {
  const types: Record<string, TypeDoc> = {};
  parse(file).forEachChild((node) => {
    if (ts.isInterfaceDeclaration(node)) {
      types[node.name.text] = {
        kind: 'interface',
        doc: docOf(node).text,
        extends: (node.heritageClauses ?? []).flatMap((clause) => clause.types.map(sourceText)),
        members: membersOf(node),
      };
    } else if (ts.isTypeAliasDeclaration(node)) {
      types[node.name.text] = {
        kind: 'alias',
        doc: docOf(node).text,
        type: sourceText(node.type),
        extends: [],
        members: ts.isTypeLiteralNode(node.type) ? membersOf(node.type) : [],
      };
    }
  });
  return types;
}

/** Top-level `const NAME = { … }` objects of a file, following relative imports for spreads. */
function objectNamed(source: ts.SourceFile, name: string): ts.ObjectLiteralExpression | null {
  let found: ts.ObjectLiteralExpression | null = null;
  source.forEachChild((node) => {
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        let value = declaration.initializer;
        while (value && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value))) {
          value = value.expression;
        }
        if (declaration.name.getText() === name && value && ts.isObjectLiteralExpression(value)) {
          found = value;
        }
      }
    }
    if (!found && ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const bindings = node.importClause?.namedBindings;
      const imported =
        bindings && ts.isNamedImports(bindings)
          ? bindings.elements.find((element) => element.name.text === name)
          : undefined;
      const target = `${resolve(dirname(source.fileName), node.moduleSpecifier.text)}.ts`;
      if (imported && existsSync(target)) {
        found = objectNamed(parse(target), (imported.propertyName ?? imported.name).getText());
      }
    }
  });
  return found;
}

/** `{ xAxis: { show: true } }` → `{ 'xAxis.show': 'true' }`, as source text. */
function flatten(node: ts.ObjectLiteralExpression, prefix = ''): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const property of node.properties) {
    if (ts.isSpreadAssignment(property)) {
      const spread = objectNamed(node.getSourceFile(), property.expression.getText());
      Object.assign(defaults, spread ? flatten(spread, prefix) : {});
    } else if (ts.isPropertyAssignment(property)) {
      const path = `${prefix}${property.name.getText()}`;
      const value = property.initializer;
      if (ts.isObjectLiteralExpression(value)) {
        Object.assign(defaults, flatten(value, `${path}.`));
      }
      defaults[path] = sourceText(value);
    }
  }
  return defaults;
}

function defaultsIn(chartsDir: string): Record<string, Record<string, string>> {
  const defaults: Record<string, Record<string, string>> = {};
  for (const file of readdirSync(chartsDir).filter((name) => /^[A-Z]\w*\.ts$/.test(name))) {
    const object = objectNamed(parse(resolve(chartsDir, file)), 'DEFAULT_OPTIONS');
    if (object) {
      defaults[file.replace(/\.ts$/, '')] = flatten(object);
    }
  }
  return defaults;
}

function readReference(srcDir: string): OptionsReference {
  return {
    types: typesIn(resolve(srcDir, 'types.ts')),
    defaults: defaultsIn(resolve(srcDir, 'charts')),
  };
}

export function optionsReference(srcDir: string): Plugin {
  return {
    name: 'cybercore-options-reference',
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_ID) {
        return undefined;
      }
      this.addWatchFile(resolve(srcDir, 'types.ts'));
      const chartsDir = resolve(srcDir, 'charts');
      for (const file of readdirSync(chartsDir)) {
        this.addWatchFile(resolve(chartsDir, file));
      }
      const json = JSON.stringify(readReference(srcDir));
      return `export const reference = JSON.parse(${JSON.stringify(json)});`;
    },
  };
}
