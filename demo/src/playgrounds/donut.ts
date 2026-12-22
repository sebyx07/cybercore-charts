import { DONUT_PROTOCOLS, DONUT_STORAGE } from '../data/samples';

import { ANIMATE, ariaLabel, GLOW, KEYBOARD, MOTION, TABLE } from './shared';
import { validateSegments } from './validate';

import type { PlaygroundDef } from './types';

export const donut: PlaygroundDef = {
  slug: 'donut',
  lead: 'Segments of a whole, with a readout in the centre. Set the inner radius to zero for a pie.',
  useWhen: [
    'Use it for a handful of parts that add up to something meaningful: up to five or six segments.',
    'With many small segments, or when the parts must be compared precisely, a horizontal bar chart reads better.',
    'The centre is the place for the total or the one number the chart is about.',
  ],
  controls: [
    {
      kind: 'range',
      key: 'innerRadius',
      label: 'Inner radius',
      min: 0,
      max: 0.85,
      step: 0.05,
      default: 0.6,
      help: 'Size of the hole as a share of the radius. 0 draws a pie.',
    },
    {
      kind: 'range',
      key: 'segmentGap',
      label: 'Segment gap',
      min: 0,
      max: 8,
      step: 1,
      default: 2,
      help: 'Gap between segments, in degrees.',
    },
    {
      kind: 'switch',
      key: 'showLabels',
      label: 'Labels',
      default: true,
      help: 'A label for each segment.',
    },
    {
      kind: 'select',
      key: 'labelPosition',
      label: 'Label position',
      options: [
        { value: 'outside', label: 'Outside' },
        { value: 'inside', label: 'Inside' },
      ],
      default: 'outside',
      help: 'Labels around the ring, or on the segments.',
    },
    {
      kind: 'switch',
      key: 'showPercentages',
      label: 'Percentages',
      default: true,
      help: 'Shows each share as a percentage in its label.',
    },
    {
      kind: 'text',
      key: 'centerText',
      label: 'Centre text',
      default: '',
      initial: '2.4k',
      help: 'The big readout in the hole of the donut.',
    },
    {
      kind: 'text',
      key: 'centerSubtext',
      label: 'Centre caption',
      default: '',
      initial: 'req/s',
      help: 'The small line under the centre text.',
    },
    {
      kind: 'select',
      key: 'sortSegments',
      label: 'Sort',
      options: [
        { value: 'none', label: 'As given' },
        { value: 'desc', label: 'Largest first' },
        { value: 'asc', label: 'Smallest first' },
      ],
      default: 'none',
      help: 'Order of the segments around the ring.',
    },
    {
      kind: 'switch',
      key: 'legend.show',
      label: 'Legend',
      default: true,
      initial: false,
      help: 'A legend listing every segment.',
    },
    GLOW,
    ANIMATE,
    ariaLabel('Traffic by protocol'),
  ],
  dataKey: 'data',
  dataLabel: 'Data',
  dataShape: 'An array of { "label", "value" } segments. Add "color" to pin a segment’s colour.',
  presets: [
    { id: 'protocols', label: 'Five segments', value: DONUT_PROTOCOLS },
    { id: 'storage', label: 'Three segments', value: DONUT_STORAGE },
  ],
  validate: validateSegments,
  height: 340,
  fixed: { responsive: true },
  accessibility: [
    'Each segment is announced with its label, value and share of the total.',
    KEYBOARD,
    TABLE,
    MOTION,
    'Segments are separated by a gap as well as by colour, and labels name them directly, so the chart survives colour-blind viewing.',
  ],
};
