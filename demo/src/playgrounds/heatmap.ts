import { HEATMAP_CALENDAR, HEATMAP_CORRELATION, HEATMAP_WEEK } from '../data/series';
import { datesAsText, reviveDates } from '../lib/dates';

import { ANIMATE, ariaLabel, GLOW, MOTION, SCANLINES, TABLE, THEME } from './shared';
import { validateHeatmap } from './validate';

import type { PlaygroundDef } from './types';

export const heatmap: PlaygroundDef = {
  slug: 'heatmap',
  lead: 'A value for every combination of two categories, or for every day of a calendar, shown as colour.',
  useWhen: [
    'Use it to find patterns in many values at once: the busy hour, the quiet week, the metric that follows another.',
    'A diverging scale suits values with a meaningful middle, such as a correlation or a change. Set `midpoint` when the middle is not zero.',
    'Colour is read roughly. When the numbers matter, turn on the cell values or use a table.',
  ],
  controls: [
    {
      kind: 'select',
      key: 'scale',
      label: 'Colour scale',
      options: [
        { value: 'sequential', label: 'Sequential' },
        { value: 'diverging', label: 'Diverging' },
      ],
      default: 'sequential',
      help: 'Low to high, or away from a midpoint in two hues.',
    },
    {
      kind: 'range',
      key: 'levels',
      label: 'Colour steps',
      min: 0,
      max: 9,
      step: 1,
      default: -1,
      initial: 0,
      help: 'Number of colour steps. 0 is a continuous scale.',
    },
    {
      kind: 'range',
      key: 'cellGap',
      label: 'Cell gap',
      min: 0,
      max: 8,
      step: 1,
      default: 2,
      help: 'Space between cells, in pixels.',
    },
    {
      kind: 'range',
      key: 'cellRadius',
      label: 'Corner radius',
      min: 0,
      max: 10,
      step: 1,
      default: 2,
      help: 'Rounding of the cells, in pixels.',
    },
    {
      kind: 'switch',
      key: 'showValues',
      label: 'Cell values',
      default: false,
      help: 'Writes the value into every cell large enough for it.',
    },
    {
      kind: 'switch',
      key: 'legend.show',
      label: 'Scale legend',
      default: true,
      help: 'The colour scale with its ends.',
    },
    THEME,
    GLOW,
    SCANLINES,
    ANIMATE,
    ariaLabel('Load by weekday and hour, percent'),
  ],
  dataKey: 'data',
  dataLabel: 'Data',
  dataShape:
    'Cells { "x", "y", "value" } of a matrix, or days { "date", "value" } of a calendar, with dates like "2026-03-01". A null value is a missing cell.',
  presets: [
    {
      id: 'week',
      label: 'Matrix',
      value: HEATMAP_WEEK,
      controls: {
        scale: 'sequential',
        levels: 0,
        showValues: false,
        ariaLabel: 'Load by weekday and hour, percent',
      },
    },
    {
      id: 'calendar',
      label: 'Calendar',
      value: datesAsText(HEATMAP_CALENDAR),
      controls: {
        scale: 'sequential',
        levels: 5,
        showValues: false,
        ariaLabel: 'Deploys per day, January to June 2026',
      },
    },
    {
      id: 'correlation',
      label: 'Correlation',
      value: HEATMAP_CORRELATION,
      controls: {
        scale: 'diverging',
        levels: 0,
        showValues: true,
        ariaLabel: 'Correlation between service metrics',
      },
    },
  ],
  validate: validateHeatmap,
  revive: (value) => reviveDates(value as Record<string, unknown>[], 'date'),
  height: 340,
  fixed: { responsive: true },
  accessibility: [
    'Each cell is announced with its row, its column and its value; a day with its date.',
    'One tab stop per chart. The arrow keys move through the grid in two directions, Page Up and Page Down move ten cells, Home and End jump to the ends, Escape dismisses the tooltip.',
    TABLE,
    MOTION,
    'Neighbouring colours differ in lightness, not only in hue, so the pattern survives colour-blind viewing and a black-and-white print.',
  ],
};
