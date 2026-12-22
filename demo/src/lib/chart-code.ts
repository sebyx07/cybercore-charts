import { CDN_ELEMENT_URL, CDN_VERSION } from '../site';

import { cdnSnippet, elementSnippet, emberSnippet, moduleSnippet, reactSnippet } from './snippets';

import type { SnippetInput } from './snippets';
import type { CodeTab } from '../components/CodeTabs';

/** What 0.3.0 has. The site is built from the sources, which can be ahead of npm. */
const IN_0_3 = new Set(['line', 'bar', 'donut', 'gauge', 'sparkline']);
const AHEAD_OF_NPM = CDN_VERSION.startsWith('0.');
const NEXT_RELEASE = `Part of 1.0.0. The latest version on npm and the CDNs is ${CDN_VERSION}.`;

/** One chart as code, in every way the package can be used. */
export function chartCodeTabs(input: SnippetInput): CodeTab[] {
  const isNew = !IN_0_3.has(input.type) || 'annotations' in input.options;
  const note = AHEAD_OF_NPM && isNew ? NEXT_RELEASE : undefined;

  return [
    { id: 'esm', label: 'ES module', language: 'js', code: moduleSnippet(input), note },
    { id: 'cdn', label: 'Script tag', language: 'html', code: cdnSnippet(input), note },
    { id: 'react', label: 'React', language: 'tsx', code: reactSnippet(input), note },
    { id: 'ember', label: 'Ember', language: 'gts', code: emberSnippet(input), note },
    {
      id: 'element',
      label: 'Element',
      language: 'html',
      code: elementSnippet(input),
      note: AHEAD_OF_NPM ? NEXT_RELEASE : `Without a bundler, import ${CDN_ELEMENT_URL} instead.`,
    },
  ];
}
