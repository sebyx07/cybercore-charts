import { LINE_SERIES, LINE_SINGLE } from '../data/samples';
import { LINE_ANNOTATIONS } from '../data/series';

import {
  ANIMATE,
  ariaLabel,
  GLOW,
  KEYBOARD,
  LEGEND,
  MOTION,
  SCANLINES,
  SHOW_GRID_X,
  SHOW_GRID_Y,
  TABLE,
  THEME,
} from './shared';
import { validatePointsOrSeries } from './validate';

import type { PlaygroundDef } from './types';

export const line: PlaygroundDef = {
  slug: 'line',
  lead: 'A line for each series, straight, smooth or stepped, with an optional area fill. Pass points for one series or a list of series for several.',
  useWhen: [
    'Use it for change over an ordered axis: time, steps, versions.',
    'Turn on the area fill for a single series whose volume matters. With several series, lines alone stay readable.',
    'Step interpolation suits values that hold and then jump, such as a price or a replica count.',
  ],
  controls: [
    {
      kind: 'select',
      key: 'interpolation',
      label: 'Curve',
      options: [
        { value: 'linear', label: 'Linear' },
        { value: 'smooth', label: 'Smooth' },
        { value: 'step', label: 'Step' },
      ],
      default: 'linear',
      initial: 'smooth',
      help: 'How points are joined: straight segments, a smooth curve, or steps.',
    },
    {
      kind: 'switch',
      key: 'showArea',
      label: 'Area fill',
      default: false,
      initial: true,
      help: 'Fills from the line down to the baseline with a fading gradient.',
    },
    {
      kind: 'range',
      key: 'areaOpacity',
      label: 'Area opacity',
      min: 0.05,
      max: 0.6,
      step: 0.05,
      default: 0.2,
      help: 'Opacity of the area fill at the line.',
    },
    {
      kind: 'switch',
      key: 'showPoints',
      label: 'Points',
      default: true,
      help: 'A marker on every data point. Markers are also what the keyboard moves between.',
    },
    {
      kind: 'range',
      key: 'pointRadius',
      label: 'Point radius',
      min: 2,
      max: 8,
      step: 1,
      default: 4,
      help: 'Radius of the point markers, in pixels.',
    },
    {
      kind: 'range',
      key: 'lineWidth',
      label: 'Line width',
      min: 1,
      max: 6,
      step: 0.5,
      default: 2,
      help: 'Stroke width of the line, in pixels.',
    },
    {
      kind: 'switch',
      key: 'annotations',
      label: 'Annotations',
      default: false,
      value: LINE_ANNOTATIONS,
      help: 'A limit line, a target range and a marked point, drawn over the plot.',
    },
    THEME,
    SHOW_GRID_X,
    SHOW_GRID_Y,
    LEGEND,
    GLOW,
    SCANLINES,
    ANIMATE,
    ariaLabel('Inbound traffic over 24 hours'),
  ],
  dataKey: 'data',
  dataLabel: 'Data',
  dataShape:
    'An array of { "x", "y" } points, or an array of { "id", "name", "data" } series for several lines.',
  presets: [
    { id: 'single', label: 'One series', value: LINE_SINGLE },
    { id: 'series', label: 'Two series', value: LINE_SERIES },
  ],
  validate: validatePointsOrSeries,
  height: 340,
  fixed: { responsive: true },
  accessibility: [
    'The SVG carries the accessible name you give it and a generated description: how many points, the lowest and the highest value. Pass `description` to write your own.',
    KEYBOARD,
    TABLE,
    MOTION,
    'Series are told apart by colour and by the legend. With more than three or four series, label the lines directly or split the chart.',
  ],
};
