import { TREEMAP_BUNDLE, TREEMAP_FLAT } from '../data/series';
import { code } from '../lib/snippets';

import { ANIMATE, ariaLabel, GLOW, KEYBOARD, MOTION, SCANLINES, TABLE, THEME } from './shared';
import { validateTiles } from './validate';

import type { PlaygroundDef } from './types';

export const treemap: PlaygroundDef = {
  slug: 'treemap',
  lead: 'Parts of a whole as tiles whose area is their value, grouped when the parts belong together.',
  useWhen: [
    'Use it for a whole with many parts, or with parts inside parts: disk usage, a bundle, spending by team.',
    'Big against small is obvious at a glance. Close values are not: compare those in a bar chart.',
    'Up to five or six parts without groups fit in a donut just as well.',
  ],
  controls: [
    {
      kind: 'range',
      key: 'tileGap',
      label: 'Tile gap',
      min: 0,
      max: 12,
      step: 1,
      default: 3,
      help: 'Space between tiles, in pixels.',
    },
    {
      kind: 'switch',
      key: 'showLabels',
      label: 'Labels',
      default: true,
      help: 'Names in the tiles they fit in.',
    },
    {
      kind: 'switch',
      key: 'showValues',
      label: 'Values',
      default: true,
      help: 'The value under the name, when it fits.',
    },
    {
      kind: 'switch',
      key: 'formatValue',
      label: 'Unit',
      default: false,
      initial: true,
      value: code('(value) => `${value} KB`', (value: number) => `${value} KB`),
      help: 'A value formatter for the tiles, the tooltip and the data table.',
    },
    THEME,
    GLOW,
    SCANLINES,
    ANIMATE,
    ariaLabel('Bundle size by module, in kilobytes'),
  ],
  dataKey: 'data',
  dataLabel: 'Data',
  dataShape:
    'An array of { "label", "value" } tiles, or of { "label", "children" } groups of tiles.',
  presets: [
    {
      id: 'groups',
      label: 'Groups',
      value: TREEMAP_BUNDLE,
      controls: { formatValue: true, ariaLabel: 'Bundle size by module, in kilobytes' },
    },
    {
      id: 'flat',
      label: 'One level',
      value: TREEMAP_FLAT,
      controls: { formatValue: false, ariaLabel: 'Cloud spending by service' },
    },
  ],
  validate: validateTiles,
  height: 380,
  fixed: { responsive: true },
  accessibility: [
    'Each tile is announced with its group, its name, its value and its share of the total.',
    KEYBOARD,
    TABLE,
    MOTION,
    'Tiles are separated by a gap and named directly. A tile too small for its name still has it in the tooltip and in the data table.',
  ],
};
