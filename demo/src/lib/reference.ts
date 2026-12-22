import { reference } from 'virtual:options-reference';

import type { MemberDoc, TypeDoc } from './reference-types';

/** Reads over the options reference generated from src/types.ts. */

export interface OptionRow extends MemberDoc {
  /** Interface the option is declared in, which is also half of its anchor. */
  owner: string;
}

const SHARED = 'BaseChartOptions';

function typeDoc(name: string): TypeDoc | undefined {
  return reference.types[name];
}

export function anchorOf(owner: string, option?: string): string {
  return option ? `${owner}.${option}` : owner;
}

/** Options an interface declares itself, with the default its chart class sets. */
export function ownOptions(typeName: string, className?: string): OptionRow[] {
  const defaults = className ? reference.defaults[className] : undefined;
  return (typeDoc(typeName)?.members ?? []).map((member) => ({
    ...member,
    owner: typeName,
    default: defaults?.[member.name] ?? member.default,
  }));
}

/** Options every chart that extends BaseChartOptions accepts. */
export function sharedOptions(className?: string): OptionRow[] {
  return ownOptions(SHARED, className);
}

export function usesSharedOptions(typeName: string): boolean {
  return typeDoc(typeName)?.extends.includes(SHARED) ?? false;
}

/** Every named type that is not an options interface of its own section. */
export function supportingTypes(optionsTypes: string[]): [string, TypeDoc][] {
  const sections = new Set([SHARED, ...optionsTypes]);
  return Object.entries(reference.types).filter(([name]) => !sections.has(name));
}

/** Splits a type into plain text and the names the reference documents. */
export function typeParts(type: string): { at: number; text: string; known: boolean }[] {
  let end = 0;
  return type
    .split(/\b([A-Z]\w+)\b/)
    .filter(Boolean)
    .map((text) => {
      const at = end;
      end += text.length;
      return { at, text, known: text in reference.types };
    });
}
