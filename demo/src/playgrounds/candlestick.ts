import { CANDLES } from '../data/series';
import { datesAsText, reviveDates } from '../lib/dates';
import { code } from '../lib/snippets';

import {
  ANIMATE,
  ariaLabel,
  GLOW,
  KEYBOARD,
  MOTION,
  SCANLINES,
  SHOW_GRID_Y,
  TABLE,
} from './shared';
import { validateSessions } from './validate';

import type { Control, PlaygroundDef } from './types';

const HUES = ['green', 'cyan', 'yellow', 'magenta'].map((value) => ({
  value,
  label: value.charAt(0).toUpperCase() + value.slice(1),
}));

function hue(key: string, label: string, initial: string, help: string): Control {
  return { kind: 'select', key, label, options: HUES, default: initial, help };
}

const TEXT = datesAsText(CANDLES);

export const candlestick: PlaygroundDef = {
  slug: 'candlestick',
  lead: 'Open, high, low and close of every session in one mark, with volume underneath. Rising sessions are hollow, falling ones solid.',
  useWhen: [
    'Use it when the range inside each period matters, not only where it ended: prices, bids, temperatures of a run.',
    'For the closing value alone, a line chart says the same with less ink.',
    'Give sessions real dates: the chart then knows which days are missing and leaves weekends out.',
  ],
  controls: [
    hue('upTheme', 'Rising', 'green', 'Hue of sessions that close at or above their open.'),
    hue('downTheme', 'Falling', 'magenta', 'Hue of sessions that close below their open.'),
    {
      kind: 'switch',
      key: 'showVolume',
      label: 'Volume',
      default: true,
      help: 'Volume bars under the prices.',
    },
    {
      kind: 'switch',
      key: 'crosshair',
      label: 'Crosshair',
      default: true,
      help: 'Projects the active session onto the price axis.',
    },
    {
      kind: 'switch',
      key: 'showGaps',
      label: 'Gaps',
      default: true,
      help: 'Leaves an empty slot for a missing session.',
    },
    {
      kind: 'switch',
      key: 'formatValue',
      label: 'Currency',
      default: false,
      initial: true,
      value: code(
        '(value) => `${value.toFixed(0)} cr`',
        (value: number) => `${value.toFixed(0)} cr`
      ),
      help: 'A price formatter for the axis, the tooltip and the data table.',
    },
    SHOW_GRID_Y,
    {
      kind: 'switch',
      key: 'legend.show',
      label: 'Legend',
      default: true,
      help: 'Explains the two kinds of candle.',
    },
    GLOW,
    SCANLINES,
    ANIMATE,
    ariaLabel('Energy credit price, March and April 2026'),
  ],
  dataKey: 'data',
  dataLabel: 'Sessions',
  dataShape:
    'An array of { "x", "open", "high", "low", "close" } sessions, with "volume" if you have it. "x" is a day like "2026-03-02", a label or a number.',
  presets: [
    { id: 'all', label: '42 sessions', value: TEXT },
    { id: 'week', label: 'Two weeks', value: TEXT.slice(0, 10) },
  ],
  validate: validateSessions,
  revive: (value) => reviveDates(value as Record<string, unknown>[], 'x'),
  height: 400,
  fixed: { responsive: true },
  accessibility: [
    'Each session is announced with its date, its four prices and its volume.',
    KEYBOARD,
    TABLE,
    MOTION,
    'Rising candles are hollow and falling ones solid, so direction does not depend on colour.',
  ],
};
