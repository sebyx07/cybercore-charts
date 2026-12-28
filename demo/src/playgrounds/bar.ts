import { BAR_SERIES, BAR_SINGLE } from '../data/samples';
import { BAR_ANNOTATIONS } from '../data/series';

import {
  ANIMATE,
  ariaLabel,
  axisScale,
  GLOW,
  KEYBOARD,
  LEGEND,
  MOTION,
  SCANLINES,
  SHOW_GRID_Y,
  TABLE,
  THEME,
} from './shared';
import { validatePointsOrSeries } from './validate';

import type { PlaygroundDef } from './types';

export const bar: PlaygroundDef = {
  slug: 'bar',
  lead: 'Bars for one series or several, standing or lying down. Several series sit side by side or stack into a total.',
  useWhen: [
    'Use it to compare amounts across categories. Bars start at zero, so lengths can be compared honestly; on a logarithmic scale only their ends can.',
    'Go horizontal when category names are long, or when there are more than seven or eight of them.',
    'Stack only when the total matters as much as the parts. Grouped bars make the parts easier to compare.',
  ],
  controls: [
    {
      kind: 'select',
      key: 'orientation',
      label: 'Orientation',
      options: [
        { value: 'vertical', label: 'Vertical' },
        { value: 'horizontal', label: 'Horizontal' },
      ],
      default: 'vertical',
      help: 'Direction the bars grow in.',
    },
    {
      kind: 'select',
      key: 'groupMode',
      label: 'Several series',
      options: [
        { value: 'grouped', label: 'Grouped' },
        { value: 'stacked', label: 'Stacked' },
      ],
      default: 'grouped',
      help: 'Side by side, or stacked into one bar per category.',
    },
    {
      kind: 'switch',
      key: 'showValues',
      label: 'Value labels',
      default: false,
      initial: true,
      help: 'Prints each value on its bar.',
    },
    {
      kind: 'select',
      key: 'valuePosition',
      label: 'Label position',
      options: [
        { value: 'outside', label: 'Outside' },
        { value: 'inside', label: 'Inside' },
        { value: 'center', label: 'Centre' },
      ],
      default: 'outside',
      help: 'Where the value label sits relative to the end of the bar.',
    },
    {
      kind: 'range',
      key: 'borderRadius',
      label: 'Corner radius',
      min: 0,
      max: 12,
      step: 1,
      default: 2,
      help: 'Rounding of the bar corners, in pixels.',
    },
    {
      kind: 'range',
      key: 'barGap',
      label: 'Bar gap',
      min: 0,
      max: 0.6,
      step: 0.05,
      default: 0.1,
      help: 'Space between bars of one group, as a share of the bar width.',
    },
    {
      kind: 'range',
      key: 'groupGap',
      label: 'Group gap',
      min: 0,
      max: 0.6,
      step: 0.05,
      default: 0.2,
      help: 'Space between categories, as a share of the category width.',
    },
    {
      kind: 'switch',
      key: 'annotations',
      label: 'Annotations',
      default: false,
      value: BAR_ANNOTATIONS,
      help: 'A limit line drawn over the bars.',
    },
    axisScale('yAxis', 'Y axis scale', 'For vertical bars. '),
    axisScale('xAxis', 'X axis scale', 'For horizontal bars, whose values are on the x axis. '),
    THEME,
    SHOW_GRID_Y,
    LEGEND,
    GLOW,
    SCANLINES,
    ANIMATE,
    ariaLabel('Requests per region'),
  ],
  dataKey: 'data',
  dataLabel: 'Data',
  dataShape:
    'An array of { "x", "y" } points, or an array of { "id", "name", "data" } series for grouped or stacked bars.',
  presets: [
    { id: 'single', label: 'One series', value: BAR_SINGLE },
    { id: 'series', label: 'Three series', value: BAR_SERIES },
  ],
  validate: validatePointsOrSeries,
  height: 340,
  fixed: { responsive: true },
  accessibility: [
    'The SVG is a labelled group; each bar is announced with its category, series and value.',
    KEYBOARD,
    TABLE,
    MOTION,
    'Value labels put the number next to the bar, so the chart does not depend on reading the axis.',
  ],
};
