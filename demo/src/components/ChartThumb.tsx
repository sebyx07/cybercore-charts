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
    padding: inset(20), // room for the glow
  },
  sparkline: { data: SPARK_NOISY, width: 200, height: 56, showArea: true, showMinMax: true },
  timeline: {
    ...QUIET,
    data: [
      {
        label: 'a',
        items: [
          { start: 0, end: 34, status: 'a' },
          { start: 34, end: 70, status: 'b' },
        ],
      },
      {
        label: 'b',
        items: [
          { start: 14, end: 52, status: 'c' },
          { start: 60, end: 60, status: 'a' },
        ],
      },
      { label: 'c', items: [{ start: 40, end: 88, status: 'a', progress: 0.6 }] },
      {
        label: 'd',
        items: [
          { start: 6, end: 26, status: 'b' },
          { start: 66, status: 'c' },
        ],
      },
    ],
    now: 94,
    xAxis: { showLabels: false, showGrid: false },
    padding: inset(12),
  },
  sankey: {
    ...QUIET,
    data: [
      { source: 'a', target: 'd', value: 5 },
      { source: 'a', target: 'e', value: 2 },
      { source: 'b', target: 'd', value: 2 },
      { source: 'b', target: 'e', value: 4 },
      { source: 'd', target: 'f', value: 4 },
      { source: 'd', target: 'g', value: 3 },
      { source: 'e', target: 'g', value: 6 },
    ],
    nodeWidth: 6,
    nodePadding: 12,
    showLabels: false,
    padding: inset(12),
  },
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
