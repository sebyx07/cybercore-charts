import { SITE_NAME, SITE_TAGLINE } from './site.ts';

/**
 * The route table as data. The app reads it for navigation and document
 * titles; the build reads it to write one HTML file and one sitemap entry per
 * page.
 */
export interface RouteMeta {
  /** Path under the site base, with a leading slash and no trailing one. */
  path: string;
  title: string;
  description: string;
}

export type ChartSlug =
  | 'line'
  | 'bar'
  | 'donut'
  | 'gauge'
  | 'sparkline'
  | 'radar'
  | 'scatter'
  | 'heatmap'
  | 'candlestick'
  | 'treemap'
  | 'sankey'
  | 'timeline';

export interface ChartRoute extends RouteMeta {
  /** Also the name `createChart`, the Ember modifier and `<cyber-chart type>` take. */
  slug: ChartSlug;
  /** Short name for navigation: "Line". */
  name: string;
  /** One line for cards and link lists. */
  summary: string;
  /** Chart class in the core package: "LineChart". */
  className: string;
  /** Options interface in src/types.ts, where the reference is read from. */
  optionsType: string;
}

export const CHART_ROUTES: ChartRoute[] = [
  {
    slug: 'line',
    name: 'Line',
    path: '/charts/line',
    className: 'LineChart',
    optionsType: 'LineChartOptions',
    title: `Line and area chart playground | ${SITE_NAME}`,
    summary: 'Trends over time: smooth, straight or stepped, with an optional area fill.',
    description:
      'Edit a live SVG line chart: curves, area fill, points, axes and several series. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'bar',
    name: 'Bar',
    path: '/charts/bar',
    className: 'BarChart',
    optionsType: 'BarChartOptions',
    title: `Bar chart playground | ${SITE_NAME}`,
    summary: 'Compare categories: vertical or horizontal, grouped or stacked.',
    description:
      'Edit a live SVG bar chart: orientation, grouped or stacked series, value labels and gaps. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'donut',
    name: 'Donut',
    path: '/charts/donut',
    className: 'DonutChart',
    optionsType: 'DonutChartOptions',
    title: `Donut and pie chart playground | ${SITE_NAME}`,
    summary: 'Parts of a whole, as a donut with a centre readout or a full pie.',
    description:
      'Edit a live SVG donut or pie chart: inner radius, segment gap, labels, legend and centre text. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'gauge',
    name: 'Gauge',
    path: '/charts/gauge',
    className: 'GaugeChart',
    optionsType: 'GaugeChartOptions',
    title: `Gauge chart playground | ${SITE_NAME}`,
    summary: 'One value against a range, with threshold zones and tick marks.',
    description:
      'Edit a live SVG gauge: value, range, sweep angle, thickness, ticks and threshold zones. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'sparkline',
    name: 'Sparkline',
    path: '/charts/sparkline',
    className: 'Sparkline',
    optionsType: 'SparklineOptions',
    title: `Sparkline playground | ${SITE_NAME}`,
    summary: 'A word-sized trend line for table cells, stat tiles and sentences.',
    description:
      'Edit a live SVG sparkline: area fill, end point, min and max markers and curve. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'radar',
    name: 'Radar',
    path: '/charts/radar',
    className: 'RadarChart',
    optionsType: 'RadarChartOptions',
    title: `Radar chart playground | ${SITE_NAME}`,
    summary: 'A profile across several qualities, for one thing or a few side by side.',
    description:
      'Edit a live SVG radar chart: axes, rings, scale, fill and several series. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'scatter',
    name: 'Scatter',
    path: '/charts/scatter',
    className: 'ScatterChart',
    optionsType: 'ScatterChartOptions',
    title: `Scatter and bubble chart playground | ${SITE_NAME}`,
    summary: 'Two quantities per point, a third as bubble size, with trend lines.',
    description:
      'Edit a live SVG scatter or bubble chart: sizes, marker shapes, trend lines, axis titles and crosshair. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'heatmap',
    name: 'Heatmap',
    path: '/charts/heatmap',
    className: 'HeatmapChart',
    optionsType: 'HeatmapChartOptions',
    title: `Heatmap and calendar chart playground | ${SITE_NAME}`,
    summary: 'Patterns across two categories, or across the days of a year.',
    description:
      'Edit a live SVG heatmap: matrix or calendar, sequential or diverging colours, steps and cell values. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'candlestick',
    name: 'Candlestick',
    path: '/charts/candlestick',
    className: 'CandlestickChart',
    optionsType: 'CandlestickChartOptions',
    title: `Candlestick chart playground | ${SITE_NAME}`,
    summary: 'Open, high, low, close and volume of every session.',
    description:
      'Edit a live SVG candlestick chart: volume, gaps, hues, price format and crosshair. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'treemap',
    name: 'Treemap',
    path: '/charts/treemap',
    className: 'TreemapChart',
    optionsType: 'TreemapChartOptions',
    title: `Treemap chart playground | ${SITE_NAME}`,
    summary: 'Many parts of a whole, and parts inside parts, as areas.',
    description:
      'Edit a live SVG treemap: groups, gaps, labels and value format. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'sankey',
    name: 'Sankey',
    path: '/charts/sankey',
    className: 'SankeyChart',
    optionsType: 'SankeyChartOptions',
    title: `Sankey chart playground | ${SITE_NAME}`,
    summary: 'Flows between steps, as ribbons as thick as what they carry.',
    description:
      'Edit a live SVG Sankey diagram: direction, node order, link colours, labels and moving lights. Copy the code for a script tag, React, Ember or a custom element.',
  },
  {
    slug: 'timeline',
    name: 'Timeline',
    path: '/charts/timeline',
    className: 'TimelineChart',
    optionsType: 'TimelineChartOptions',
    title: `Timeline chart playground | ${SITE_NAME}`,
    summary: 'What happened when, and for how long: incidents, plans, traces.',
    description:
      'Edit a live SVG timeline or Gantt chart: lanes, statuses, progress, milestones, deadlines and the current moment. Copy the code for a script tag, React, Ember or a custom element.',
  },
];

export interface DocRoute extends RouteMeta {
  /** Name in the docs navigation. */
  name: string;
  /** Headings of the page, for its table of contents and the command palette. */
  sections: { id: string; title: string }[];
}

export const DOC_ROUTES: DocRoute[] = [
  {
    path: '/docs',
    name: 'Getting started',
    title: `Getting started | ${SITE_NAME}`,
    description:
      'Install Cybercore Charts from npm or a CDN and draw a first chart in vanilla JS, React, Ember or as a custom element. Sizing, updates and server rendering.',
    sections: [
      { id: 'install', title: 'Install' },
      { id: 'first-chart', title: 'First chart' },
      { id: 'sizing', title: 'Sizing' },
      { id: 'react', title: 'React' },
      { id: 'ember', title: 'Ember' },
      { id: 'element', title: 'Custom element' },
    ],
  },
  {
    path: '/docs/features',
    name: 'Live data and annotations',
    title: `Live data, annotations and export | ${SITE_NAME}`,
    description:
      'Stream points with append(), mark thresholds and events, zoom into a range, link the crosshairs of several charts, and save a chart as PNG or SVG.',
    sections: [
      { id: 'streaming', title: 'Streaming' },
      { id: 'annotations', title: 'Annotations' },
      { id: 'zoom', title: 'Zoom' },
      { id: 'linked', title: 'Linked charts' },
      { id: 'export', title: 'PNG and SVG export' },
      { id: 'events', title: 'Events' },
    ],
  },
  {
    path: '/docs/options',
    name: 'Options reference',
    title: `Options reference | ${SITE_NAME}`,
    description:
      'Every option, type and default of every Cybercore Charts chart, generated from the TypeScript sources of the library.',
    sections: [
      { id: 'shared', title: 'Shared options' },
      { id: 'types', title: 'Types' },
    ],
  },
  {
    path: '/docs/theming',
    name: 'Theming',
    title: `Theming | ${SITE_NAME}`,
    description:
      'Charts paint with CSS custom properties: follow a cybercore-css theme, scope an accent to a region, pin a hue or define the tokens yourself.',
    sections: [
      { id: 'accent', title: 'Follow the accent' },
      { id: 'scope', title: 'Theme one region' },
      { id: 'pin', title: 'Pin a colour' },
      { id: 'palette', title: 'Series palette' },
      { id: 'tokens', title: 'Every token' },
      { id: 'contrast', title: 'High contrast' },
    ],
  },
  {
    path: '/docs/accessibility',
    name: 'Accessibility',
    title: `Accessibility | ${SITE_NAME}`,
    description:
      'What each chart gives keyboard and screen reader users by default: names, descriptions, data tables, arrow-key navigation, reduced motion, contrast.',
    sections: [
      { id: 'try-it', title: 'Try it with a keyboard' },
      { id: 'screen-readers', title: 'What a screen reader gets' },
      { id: 'keys', title: 'Keys' },
      { id: 'motion-contrast', title: 'Motion and contrast' },
      { id: 'your-job', title: 'What stays your job' },
    ],
  },
  {
    path: '/docs/performance',
    name: 'Performance',
    title: `Performance | ${SITE_NAME}`,
    description:
      'Measured bundle sizes, render times and update costs of Cybercore Charts, with the script that measures them.',
    sections: [
      { id: 'size', title: 'What you download' },
      { id: 'render', title: 'First render' },
      { id: 'points', title: 'Large series' },
      { id: 'updates', title: 'Live updates' },
      { id: 'advice', title: 'Keeping it fast' },
    ],
  },
];

export const ROUTES: RouteMeta[] = [
  {
    path: '/',
    title: `${SITE_NAME}: ${SITE_TAGLINE}`,
    description: `Zero-dependency SVG charts with a neon look: ${CHART_ROUTES.length} chart types, live data, annotations and keyboard access, for plain pages, React, Ember or as a custom element.`,
  },
  {
    path: '/charts',
    title: `Chart types | ${SITE_NAME}`,
    description:
      'Every chart type with a live playground. Change options and data, then copy the code for a script tag, React, Ember or a custom element.',
  },
  ...CHART_ROUTES,
  {
    path: '/gallery',
    title: `Gallery | ${SITE_NAME}`,
    description:
      'Chart recipes for real jobs: service health, incidents, sales, storage, builds. Open one and copy its code.',
  },
  {
    path: '/dashboard',
    title: `Mission control dashboard | ${SITE_NAME}`,
    description:
      'A streaming mission-control dashboard built from Cybercore Charts and cybercore-css, with the source to copy.',
  },
  ...DOC_ROUTES,
];

export function normalizePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

// Where the pages of the previous hash-routed site (/#/line-charts) live now.
const LEGACY_PATHS: Record<string, string> = {
  '/line-charts': '/charts/line',
  '/bar-charts': '/charts/bar',
  '/radial-charts': '/charts/donut',
  '/realtime': '/dashboard',
};

export function legacyPath(path: string): string {
  return LEGACY_PATHS[normalizePath(path)] ?? path;
}
