import { CDN_ELEMENT_URL } from '../site';

import { cdnSnippet, elementSnippet, emberSnippet, moduleSnippet, reactSnippet } from './snippets';

import type { SnippetInput } from './snippets';
import type { CodeTab } from '../components/CodeTabs';

/** One chart as code, in every way the package can be used. */
export function chartCodeTabs(input: SnippetInput): CodeTab[] {
  return [
    { id: 'esm', label: 'ES module', language: 'js', code: moduleSnippet(input) },
    { id: 'cdn', label: 'Script tag', language: 'html', code: cdnSnippet(input) },
    { id: 'react', label: 'React', language: 'tsx', code: reactSnippet(input) },
    { id: 'ember', label: 'Ember', language: 'gts', code: emberSnippet(input) },
    {
      id: 'element',
      label: 'Element',
      language: 'html',
      code: elementSnippet(input),
      note: `Without a bundler, import ${CDN_ELEMENT_URL} instead.`,
    },
  ];
}
