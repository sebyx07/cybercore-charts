import { GAUGE_ZONES } from '../data/samples';

import { ANIMATE, ariaLabel, GLOW, MOTION } from './shared';
import { validateThresholds } from './validate';

import type { PlaygroundDef } from './types';

export const gauge: PlaygroundDef = {
  slug: 'gauge',
  lead: 'One value on an arc between a minimum and a maximum. Threshold zones colour the arc as the value climbs.',
  useWhen: [
    'Use it for a single reading with known limits: load, temperature, quota used.',
    'For a value without a natural maximum, or for several readings side by side, a stat with a sparkline says more in less space.',
    'Give the zones meaning the reader already knows, and say the state in words nearby: colour alone is not a status.',
  ],
  controls: [
    {
      kind: 'range',
      key: 'value',
      label: 'Value',
      min: 0,
      max: 100,
      step: 1,
      default: -1,
      initial: 72,
      help: 'The reading. Required.',
    },
    {
      kind: 'text',
      key: 'label',
      label: 'Label',
      default: '',
      initial: 'Core load',
      help: 'Caption under the value.',
    },
    {
      kind: 'range',
      key: 'thickness',
      label: 'Thickness',
      min: 6,
      max: 40,
      step: 2,
      default: 20,
      help: 'Width of the arc, in pixels.',
    },
    {
      kind: 'range',
      key: 'startAngle',
      label: 'Start angle',
      min: -180,
      max: -90,
      step: 15,
      default: -135,
      help: 'Where the arc begins, in degrees from the top.',
    },
    {
      kind: 'range',
      key: 'endAngle',
      label: 'End angle',
      min: 90,
      max: 180,
      step: 15,
      default: 135,
      help: 'Where the arc ends, in degrees from the top.',
    },
    {
      kind: 'switch',
      key: 'showTicks',
      label: 'Ticks',
      default: true,
      help: 'Tick marks around the arc.',
    },
    {
      kind: 'range',
      key: 'tickCount',
      label: 'Tick count',
      min: 2,
      max: 20,
      step: 1,
      default: 10,
      help: 'How many tick marks to draw.',
    },
    {
      kind: 'switch',
      key: 'showValue',
      label: 'Value text',
      default: true,
      help: 'Prints the value in the centre.',
    },
    {
      kind: 'switch',
      key: 'showMinMax',
      label: 'Min and max',
      default: true,
      help: 'Prints the ends of the range under the arc.',
    },
    GLOW,
    ANIMATE,
    ariaLabel('Core load'),
  ],
  dataKey: 'thresholds',
  dataLabel: 'Threshold zones',
  dataShape:
    'An array of { "value", "theme" } zones, each ending at its value. Themes: cyan, magenta, green, yellow. Use [] for a single colour.',
  presets: [
    { id: 'zones', label: 'Three zones', value: GAUGE_ZONES },
    { id: 'none', label: 'No zones', value: [] },
  ],
  validate: validateThresholds,
  height: 320,
  fixed: { responsive: true },
  accessibility: [
    'The gauge is exposed as `role="meter"` with `aria-valuenow`, `aria-valuemin` and `aria-valuemax`, kept current as the value changes.',
    'Pass `formatValue` and the same text is what a screen reader hears: "72%", not "72".',
    MOTION,
    'Zones change the colour of the arc. Pair them with a label or a status in text, because colour alone does not say "critical".',
  ],
};
