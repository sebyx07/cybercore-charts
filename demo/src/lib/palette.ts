import { RECIPES } from '../data/recipes';
import { CHART_ROUTES, DOC_ROUTES, ROUTES } from '../routes';
import { API_URL, CHANGELOG_URL, CSS_URL, NPM_INSTALL, NPM_URL, REPO_URL } from '../site';

import { anchorOf, ownOptions, sharedOptions, supportingTypes } from './reference';
import { applyTheme, THEMES, titleCase } from './theme';

/** Everything the command palette can find, and how it ranks matches. */

interface ItemText {
  id: string;
  group: string;
  label: string;
  /** Secondary text; searched too, with less weight. */
  hint: string;
}

/** Goes to a page of the site or an address outside it, or runs a command. */
export type PaletteItem = ItemText & ({ to: string } | { run: () => void });

const DOC_PATHS = new Set(DOC_ROUTES.map((route) => route.path));
const CHART_PATHS = new Set(CHART_ROUTES.map((route) => route.path));

function optionItems(): PaletteItem[] {
  const shared = sharedOptions().map((row) => ({ row, where: 'All charts' }));
  const own = CHART_ROUTES.flatMap((route) =>
    ownOptions(route.optionsType, route.className).map((row) => ({ row, where: route.name }))
  );
  // Fields of `xAxis`, `tooltip` and the like, each found by its own name.
  const fields = supportingTypes(CHART_ROUTES.map((route) => route.optionsType)).flatMap(([name]) =>
    ownOptions(name).map((row) => ({ row, where: name }))
  );
  return [...own, ...shared, ...fields].map(({ row, where }) => ({
    id: `option-${anchorOf(row.owner, row.name)}`,
    group: 'Options',
    label: row.name,
    hint: `${where}: ${row.doc.replace(/`/g, '')}`,
    to: `/docs/options#${anchorOf(row.owner, row.name)}`,
  }));
}

/** Built when the palette first opens. */
export function paletteItems(): PaletteItem[] {
  return [
    ...ROUTES.filter((route) => !DOC_PATHS.has(route.path) && !CHART_PATHS.has(route.path)).map(
      (route) => ({
        id: `page-${route.path}`,
        group: 'Pages',
        label: route.path === '/' ? 'Home' : (route.title.split(' | ')[0] ?? route.title),
        hint: route.description,
        to: route.path,
      })
    ),
    ...CHART_ROUTES.map((route) => ({
      id: `chart-${route.slug}`,
      group: 'Charts',
      label: `${route.name} chart`,
      hint: route.summary,
      to: route.path,
    })),
    ...DOC_ROUTES.flatMap((route) => [
      {
        id: `doc-${route.path}`,
        group: 'Docs',
        label: route.name,
        hint: route.description,
        to: route.path,
      },
      ...route.sections.map((section) => ({
        id: `doc-${route.path}-${section.id}`,
        group: 'Docs',
        label: section.title,
        hint: route.name,
        to: `${route.path}#${section.id}`,
      })),
    ]),
    ...THEMES.map((name) => ({
      id: `theme-${name}`,
      group: 'Commands',
      label: `Theme: ${titleCase(name)}`,
      hint: 'Retint this site and its charts',
      run: () => applyTheme(name),
    })),
    {
      id: 'copy-install',
      group: 'Commands',
      label: 'Copy install command',
      hint: NPM_INSTALL,
      run: () => void navigator.clipboard.writeText(NPM_INSTALL),
    },
    ...RECIPES.map((recipe) => ({
      id: `recipe-${recipe.id}`,
      group: 'Gallery',
      label: recipe.title,
      hint: recipe.text,
      to: `/gallery#${recipe.id}`,
    })),
    ...optionItems(),
    { id: 'link-repo', group: 'Links', label: 'GitHub', hint: 'Source and issues', to: REPO_URL },
    { id: 'link-npm', group: 'Links', label: 'npm', hint: 'Package page', to: NPM_URL },
    {
      id: 'link-changelog',
      group: 'Links',
      label: 'Changelog',
      hint: 'What changed in each release',
      to: CHANGELOG_URL,
    },
    {
      id: 'link-readme',
      group: 'Links',
      label: 'README',
      hint: 'The API in one page',
      to: API_URL,
    },
    {
      id: 'link-css',
      group: 'Links',
      label: 'Cybercore CSS',
      hint: 'The CSS framework this site is built with',
      to: CSS_URL,
    },
  ];
}

/** Splits camelCase, so "grid" finds `showGrid`. */
function words(text: string): string {
  return text.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase();
}

function scoreToken(token: string, label: string, spaced: string, hint: string): number {
  if (label === token) {
    return 100;
  }
  if (label.startsWith(token)) {
    return 60;
  }
  if (spaced.split(/[\s:.-]+/).some((word) => word.startsWith(token))) {
    return 40;
  }
  if (label.includes(token)) {
    return 20;
  }
  return hint.includes(token) ? 5 : 0;
}

const LIMIT = 40;

/** Items matching every word of the query, best first; groups keep their items together. */
export function searchPalette(items: PaletteItem[], query: string): PaletteItem[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return items.filter((item) => ['Pages', 'Charts', 'Commands'].includes(item.group));
  }

  const scored = items.flatMap((item) => {
    const label = item.label.toLowerCase();
    const spaced = words(item.label);
    const hint = item.hint.toLowerCase();
    const scores = tokens.map((token) => scoreToken(token, label, spaced, hint));
    return scores.includes(0)
      ? []
      : [{ item, score: scores.reduce((sum, score) => sum + score, 0) }];
  });
  const best = scored.sort((a, b) => b.score - a.score).slice(0, LIMIT);

  // Groups in the order of their best match.
  const groups = [...new Set(best.map(({ item }) => item.group))];
  return groups.flatMap((group) =>
    best.filter(({ item }) => item.group === group).map(({ item }) => item)
  );
}
