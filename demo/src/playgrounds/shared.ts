import type { Control } from './types';

/** Controls and notes every chart type shares, with the library's defaults. */

export const KEYBOARD =
  'One tab stop per chart. Arrow keys move between marks, Page Up and Page Down move ten, Home and End jump to the first and last, Enter or Space activates, Escape dismisses the tooltip.';
export const TABLE =
  'A visually hidden data table sits next to the SVG, so a screen reader can read every value. Turn it off with `dataTable: false` when the page already shows the numbers.';
export const MOTION =
  'Entrance animations are skipped under `prefers-reduced-motion: reduce` and inside `[data-motion="reduce"]`.';

export const GLOW: Control = {
  kind: 'switch',
  key: 'glow',
  label: 'Glow',
  default: true,
  help: 'Neon glow around the marks. Dropped automatically in high-contrast mode.',
};

export const ANIMATE: Control = {
  kind: 'switch',
  key: 'animate',
  label: 'Animate',
  default: true,
  help: 'Entrance animation. Never plays when the visitor asks for reduced motion.',
};

export const SCANLINES: Control = {
  kind: 'switch',
  key: 'scanlines',
  label: 'Scanlines',
  default: false,
  help: 'A CRT scanline overlay across the plot.',
};

export const THEME: Control = {
  kind: 'select',
  key: 'theme',
  label: 'Colour',
  options: [
    { value: 'accent', label: 'Accent' },
    { value: 'cyan', label: 'Cyan' },
    { value: 'magenta', label: 'Magenta' },
    { value: 'green', label: 'Green' },
    { value: 'yellow', label: 'Yellow' },
  ],
  default: 'accent',
  help: 'Hue of the chart. Left unset it follows the cybercore-css accent, so [data-theme] retints it.',
};

export function ariaLabel(initial: string): Control {
  return {
    kind: 'text',
    key: 'ariaLabel',
    label: 'Accessible name',
    default: '',
    initial,
    help: 'What a screen reader announces for the chart. Say what the data is, not what it looks like.',
  };
}

export const SHOW_GRID_X: Control = {
  kind: 'switch',
  key: 'xAxis.showGrid',
  label: 'Vertical grid',
  default: true,
  help: 'Grid lines from the x axis.',
};

export const SHOW_GRID_Y: Control = {
  kind: 'switch',
  key: 'yAxis.showGrid',
  label: 'Horizontal grid',
  default: true,
  help: 'Grid lines from the y axis.',
};

/**
 * How the values of an axis are spread
 * @param where - For a chart that has its values on this axis only sometimes: when that is
 */
export function axisScale(axis: 'xAxis' | 'yAxis', label: string, where = ''): Control {
  return {
    kind: 'select',
    key: `${axis}.scale`,
    label,
    options: [
      { value: 'linear', label: 'Linear' },
      { value: 'log', label: 'Logarithmic' },
    ],
    default: 'linear',
    help: `${where}Logarithmic gives every power of ten the same room. It has no place for zero and negative values: they are left out.`,
  };
}

export const LEGEND: Control = {
  kind: 'switch',
  key: 'legend.show',
  label: 'Legend',
  default: true,
  help: 'Names each series. Only drawn when there is more than one.',
};
