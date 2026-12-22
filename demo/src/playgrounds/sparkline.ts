import { SPARK_DOWN, SPARK_NOISY, SPARK_UP } from '../data/samples';

import { ANIMATE, ariaLabel, GLOW, MOTION, THEME } from './shared';
import { validateNumbers } from './validate';

import type { PlaygroundDef } from './types';

export const sparkline: PlaygroundDef = {
  slug: 'sparkline',
  lead: 'A trend line the size of a word, with no axes and no labels. It goes inside a table cell, a stat tile or a sentence.',
  useWhen: [
    'Use it to show the shape of a series next to the number it led to.',
    'It has no axis, so it shows direction and volatility, not values. Put the current value in text beside it.',
    'The end point marks "now"; the min and max markers show the range the series moved through.',
  ],
  controls: [
    {
      kind: 'select',
      key: 'interpolation',
      label: 'Curve',
      options: [
        { value: 'linear', label: 'Linear' },
        { value: 'smooth', label: 'Smooth' },
      ],
      default: 'linear',
      help: 'Straight segments or a smooth curve.',
    },
    {
      kind: 'switch',
      key: 'showArea',
      label: 'Area fill',
      default: false,
      initial: true,
      help: 'Fills under the line.',
    },
    {
      kind: 'switch',
      key: 'showEndPoint',
      label: 'End point',
      default: true,
      help: 'A dot on the last value.',
    },
    {
      kind: 'switch',
      key: 'showMinMax',
      label: 'Min and max',
      default: false,
      help: 'Dots on the lowest and the highest value.',
    },
    {
      kind: 'range',
      key: 'lineWidth',
      label: 'Line width',
      min: 1,
      max: 4,
      step: 0.5,
      default: 1.5,
      help: 'Stroke width of the line, in pixels.',
    },
    {
      kind: 'range',
      key: 'width',
      label: 'Width',
      min: 60,
      max: 320,
      step: 10,
      default: 120,
      initial: 240,
      help: 'Width of the sparkline, in pixels.',
    },
    {
      kind: 'range',
      key: 'height',
      label: 'Height',
      min: 16,
      max: 96,
      step: 4,
      default: 32,
      initial: 64,
      help: 'Height of the sparkline, in pixels.',
    },
    THEME,
    GLOW,
    ANIMATE,
    ariaLabel('Requests per minute, last hour'),
  ],
  dataKey: 'data',
  dataLabel: 'Data',
  dataShape: 'An array of numbers, oldest first.',
  presets: [
    { id: 'up', label: 'Rising', value: SPARK_UP },
    { id: 'down', label: 'Falling', value: SPARK_DOWN },
    { id: 'noisy', label: 'Noisy', value: SPARK_NOISY },
  ],
  validate: validateNumbers,
  height: null,
  fixed: {},
  accessibility: [
    'The SVG is an image with the accessible name you give it and a generated description of the trend: direction, first and last value.',
    'A sparkline is not interactive and takes no tab stop.',
    'When the value is already in text next to it, hide the sparkline from assistive technology with `aria-hidden="true"` on its container.',
    MOTION,
  ],
};
