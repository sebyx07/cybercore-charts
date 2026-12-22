import { BAR_SINGLE, DONUT_STORAGE, GAUGE_ZONES, LINE_SINGLE, SPARK_NOISY } from '../data/samples';
import {
  CANDLES,
  HEATMAP_WEEK,
  RADAR_SERIES,
  SCATTER_SERIES,
  TREEMAP_BUNDLE,
} from '../data/series';

import LazyChart from './LazyChart';

import type { ChartSlug } from '../routes';

// Thumbnails are pictures of a chart next to a link that names it: no
// tooltip, no tab stops, no hidden data table, no axis text.
const QUIET = {
  responsive: true,
  tooltip: { enabled: false },
  keyboard: false,
  dataTable: false,
  legend: { show: false },
};
const inset = (size: number) => ({ top: size, right: size, bottom: size, left: size });
const PLOT = {
  ...QUIET,
  xAxis: { showLabels: false, showGrid: false },
  yAxis: { showLabels: false },
  padding: inset(12),
};

const THUMBS: Record<ChartSlug, Record<string, unknown>> = {
  line: { ...PLOT, data: LINE_SINGLE, interpolation: 'smooth', showArea: true },
  bar: { ...PLOT, data: BAR_SINGLE },
  donut: { ...QUIET, data: DONUT_STORAGE, showLabels: false, centerText: '68%', padding: inset(8) },
  gauge: {
    ...QUIET,
    value: 72,
    thresholds: GAUGE_ZONES,
    thickness: 14,
    showMinMax: false,
    showTicks: false,
    padding: inset(8),
  },
  sparkline: { data: SPARK_NOISY, width: 200, height: 56, showArea: true, showMinMax: true },
  radar: {
    ...QUIET,
    data: RADAR_SERIES,
    showLabels: false,
    showLevelLabels: false,
    pointRadius: 2,
  },
  scatter: { ...PLOT, data: SCATTER_SERIES, pointRadius: 4 },
  heatmap: { ...PLOT, data: HEATMAP_WEEK, xAxis: { show: false }, yAxis: { show: false } },
  candlestick: { ...PLOT, data: CANDLES.slice(0, 18), showVolume: false },
  treemap: {
    ...QUIET,
    data: TREEMAP_BUNDLE,
    showLabels: false,
    showValues: false,
    padding: inset(12),
  },
};

/** A small, non-interactive rendering of one chart type. */
function ChartThumb({ slug }: { slug: ChartSlug }) {
  return <LazyChart type={slug} options={THUMBS[slug]} />;
}

export default ChartThumb;
