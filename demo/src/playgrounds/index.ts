import { bar } from './bar';
import { candlestick } from './candlestick';
import { donut } from './donut';
import { gauge } from './gauge';
import { heatmap } from './heatmap';
import { line } from './line';
import { radar } from './radar';
import { scatter } from './scatter';
import { sparkline } from './sparkline';
import { timeline } from './timeline';
import { sankey } from './sankey';
import { treemap } from './treemap';

import type { PlaygroundDef } from './types';
import type { ChartSlug } from '../routes';

export const PLAYGROUNDS: Record<ChartSlug, PlaygroundDef> = {
  line,
  bar,
  donut,
  gauge,
  sparkline,
  timeline,
  sankey,
  radar,
  scatter,
  heatmap,
  candlestick,
  treemap,
};
