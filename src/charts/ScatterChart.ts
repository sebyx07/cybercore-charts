/**
 * CyberCore Charts - Scatter Chart
 * SVG scatter and bubble chart: x/y points with an optional size, per series
 */

import { MAX_TABLE_ROWS } from '../utils/a11y';
import { fitLabel, formatNumber, textWidth } from '../utils/format';
import {
  clamp,
  createInvertedScale,
  createLinearScale,
  cssEasing,
  extent,
  round,
} from '../utils/math';
import { createGroup, createLine, createPath, createText } from '../utils/svg';
import { safeColor, uiColors } from '../utils/theme';
import { dataPointContent } from '../utils/Tooltip';

import { BaseChart } from './BaseChart';
import { mergeOptions } from './options';
import {
  bindArrowKeys,
  createMarkerLegend,
  createReticle,
  formatQuantity,
  markerPath,
  seriesMarker,
  softenGlow,
} from './markers';
import { hasValue, normalizeSeries, seriesPaint } from './series';
import { tickLabels, ticksWithin, timeTicks } from './ticks';

import type {
  AxisConfig,
  ChartPadding,
  MarkerShape,
  Point,
  ScaleFunction,
  ScatterChartOptions,
  ScatterPoint,
  ScatterSeries,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

type ScatterDefaults = Required<Omit<ScatterChartOptions, 'data' | UndefaultedOptionKeys>>;
type ResolvedScatterOptions = ScatterDefaults & ScatterChartOptions;

/** A point with usable coordinates, placed on screen by render() */
interface Plotted extends Point {
  datum: ScatterPoint;
  series: number;
  xValue: number;
  radius: number;
}

interface Tick {
  value: number;
  text: string;
}

interface Axis {
  min: number;
  max: number;
  scale: ScaleFunction;
  ticks: Tick[];
}

/** Least-squares line through a series, in data coordinates */
interface Trend {
  slope: number;
  /** The line passes through the mean point */
  meanX: number;
  meanY: number;
  /** Share of the variance the line explains, 0 to 1 */
  fit: number;
}

const DEFAULT_OPTIONS: ScatterDefaults = {
  width: 400,
  height: 300,
  padding: { top: 20, right: 20, bottom: 40, left: 50 },
  theme: 'accent',
  animate: true,
  animation: {
    enabled: true,
    duration: 600,
    easing: 'easeOutCubic',
    delay: 0,
    stagger: 20,
  },
  tooltip: {
    enabled: true,
    followCursor: false,
  },
  glow: true,
  scanlines: false,
  classPrefix: 'cyber-chart',
  responsive: false,
  dataTable: true,
  keyboard: true,
  pointRadius: 5,
  maxRadius: 22,
  sizeLabel: 'Size',
  showTrendLine: false,
  crosshair: true,
  xAxis: {
    show: true,
    showGrid: true,
    showLabels: true,
    ticks: 6,
  },
  yAxis: {
    show: true,
    showGrid: true,
    showLabels: true,
    ticks: 5,
  },
  legend: {
    show: true,
    position: 'top',
    align: 'end',
  },
  maxPoints: 1000,
};

const TICK_FONT_SIZE = 11;
const TITLE_FONT_SIZE = 12;
/** Smallest marker a `size` can produce: a zero stays findable */
const MIN_RADIUS = 2;
/** Space between the outermost marker and the plot edge */
const EDGE_GAP = 6;
const DAY_MS = 864e5;
/** Paths per series that points without an own mark are spread over */
const CROWD_LAYERS = 8;

function toNumber(x: unknown): number {
  return x instanceof Date ? x.getTime() : typeof x === 'number' ? x : NaN;
}

/** Width of an axis readout chip around its text */
function readoutWidth(text: string): number {
  return Math.ceil(textWidth(text, TICK_FONT_SIZE)) + 10;
}

/** Fit through at least two distinct x values, or null */
function fitTrend(points: Plotted[]): Trend | null {
  const count = points.length;
  // Means first: epoch milliseconds squared would lose the slope to rounding
  const meanX = points.reduce((sum, point) => sum + point.xValue / count, 0);
  const meanY = points.reduce((sum, point) => sum + point.datum.y / count, 0);
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const point of points) {
    const dx = point.xValue - meanX;
    const dy = point.datum.y - meanY;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }
  const slope = xy / xx;
  if (!(xx > 0) || !Number.isFinite(slope)) {
    return null;
  }
  return { slope, meanX, meanY, fit: yy > 0 ? clamp((slope * xy) / yy, 0, 1) : 1 };
}

// ============================================================================
// ScatterChart Class
// ============================================================================

export class ScatterChart extends BaseChart<
  ResolvedScatterOptions,
  ScatterPoint[] | ScatterSeries[]
> {
  private series: ScatterSeries[] = [];
  private points: Plotted[] = [];
  private trends: Array<Trend | null> = [];
  /** Format of x values when they are dates */
  private timeFormat: Intl.DateTimeFormat | null = null;
  /** Interactive points, in the order of `items` */
  private marks: Plotted[] = [];
  private plot: { element: SVGGElement; left: number; height: number } | null = null;
  private cursor: SVGGElement | null = null;

  constructor(container: HTMLElement | string, options: ScatterChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 400, height: 300 });
    this.applyDimensions();
    this.setData(this.options.data);
    const { classPrefix, width, height } = this.options;
    const svg = this.createRoot(`${classPrefix} ${classPrefix}--scatter`, width, height);
    bindArrowKeys(
      svg,
      () => this.items,
      (index, key) => this.neighbour(index, key)
    );
    this.createDefinitions();
    this.render();
    this.syncResponsive();
  }

  // ==========================================================================
  // Options and Data
  // ==========================================================================

  private applyDimensions(): void {
    const dims = this.validateDimensions(this.options.width, this.options.height, 'ScatterChart');
    this.options.width = dims.width;
    this.options.height = dims.height;
  }

  /** Keeps the points that have both coordinates; hidden series keep only their colour slot */
  private setData(data: ScatterPoint[] | ScatterSeries[] | undefined): void {
    this.series = normalizeSeries(data) as ScatterSeries[];
    let dates = false;
    this.points = this.series.flatMap((series, index) =>
      series.visible === false
        ? []
        : series.data.flatMap((datum) => {
            const xValue = hasValue(datum) ? toNumber(datum.x) : NaN;
            if (!Number.isFinite(xValue)) {
              return [];
            }
            dates ||= datum.x instanceof Date;
            return [{ datum, series: index, xValue, x: 0, y: 0, radius: 0 }];
          })
    );
    const [first, last] = extent(this.points.map((point) => point.xValue));
    this.timeFormat = dates
      ? new Intl.DateTimeFormat(this.options.locale, {
          dateStyle: 'medium',
          // Points hours apart are told apart by the time of day
          timeStyle: last - first < 3 * DAY_MS ? 'short' : undefined,
        })
      : null;
    this.trends = this.series.map((_, index) =>
      fitTrend(this.points.filter((point) => point.series === index))
    );
  }

  private colorOf(index: number): string {
    return safeColor(
      seriesPaint(this.series[index], index, this.series.length, this.options.theme)
    );
  }

  private shapeOf(index: number): MarkerShape {
    return this.series[index].marker ?? seriesMarker(index);
  }

  private formatXValue(value: number): string {
    return this.timeFormat?.format(value) ?? formatQuantity(value, this.options.locale);
  }

  // ==========================================================================
  // Definitions
  // ==========================================================================

  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
    softenGlow(this.defs);
  }

  // ==========================================================================
  // Scales
  // ==========================================================================

  /** Marker area is proportional to `size`; the largest size gets the maximum radius */
  private assignRadii(plotWidth: number, plotHeight: number): number {
    const { pointRadius, maxRadius } = this.options;
    const limit = Math.max(pointRadius, Math.min(maxRadius, Math.min(plotWidth, plotHeight) / 7));
    let largestSize = 0;
    for (const { datum } of this.points) {
      if (Number.isFinite(datum.size)) {
        largestSize = Math.max(largestSize, datum.size ?? 0);
      }
    }
    let largestRadius = pointRadius;
    for (const point of this.points) {
      const { size } = point.datum;
      point.radius =
        typeof size === 'number' && Number.isFinite(size) && largestSize > 0
          ? Math.max(MIN_RADIUS, limit * Math.sqrt(Math.max(0, size) / largestSize))
          : pointRadius;
      largestRadius = Math.max(largestRadius, point.radius);
    }
    return largestRadius;
  }

  /**
   * Domain of an axis: the data plus room for the outermost markers, or exactly the configured
   * bounds.
   */
  private domain(
    values: number[],
    config: AxisConfig,
    length: number,
    margin: number
  ): [number, number] {
    let [min, max] = values.length > 0 ? extent(values) : [0, 100];
    if (min === max) {
      // A lone value sits in the middle of the axis
      const isTime = this.timeFormat && config === this.options.xAxis;
      const spread = isTime ? DAY_MS / 2 : Math.abs(min) / 10 || 1;
      min -= spread;
      max += spread;
    }
    const room = Math.min(margin, length / 4);
    const pad = length > 0 ? ((max - min) * room) / (length - 2 * room) : 0;
    const from = config.min ?? min - pad;
    const to = config.max ?? max + pad;
    if (from === to || !Number.isFinite(to - from)) {
      return [from, from + 1];
    }
    return from < to ? [from, to] : [to, from];
  }

  private createXAxis(width: number, margin: number): Axis {
    const { xAxis, locale } = this.options;
    const [min, max] = this.domain(
      this.points.map((point) => point.xValue),
      xAxis,
      width,
      margin
    );
    const scale = createLinearScale(min, max, 0, width);
    let ticks: Tick[] = [];
    // Fewer ticks until neighbouring labels stop touching
    for (let count = Math.max(1, xAxis.ticks ?? 6); count >= 1; count--) {
      if (this.timeFormat) {
        ticks = timeTicks(min, max, count, locale);
      } else {
        const values = ticksWithin(min, max, count);
        const labels = tickLabels(values, width / Math.max(1, values.length) - 10, locale);
        ticks = values.map((value, i) => ({ value, text: labels[i] }));
      }
      const { formatLabel } = xAxis;
      if (formatLabel) {
        ticks = ticks.map(({ value }) => ({ value, text: formatLabel(value) }));
      }
      const clear = ticks.every((tick, i) => {
        const next = ticks[i + 1];
        return (
          !next ||
          scale(next.value) - scale(tick.value) >=
            (textWidth(tick.text, TICK_FONT_SIZE) + textWidth(next.text, TICK_FONT_SIZE)) / 2 + 6
        );
      });
      if (clear) {
        break;
      }
    }
    return { min, max, scale, ticks };
  }

  private createYAxis(height: number, margin: number): Axis {
    const { yAxis, locale } = this.options;
    const [min, max] = this.domain(
      this.points.map((point) => point.datum.y),
      yAxis,
      height,
      margin
    );
    const values = ticksWithin(min, max, Math.max(1, yAxis.ticks ?? 5));
    const labels = yAxis.formatLabel
      ? values.map(yAxis.formatLabel)
      : tickLabels(values, this.labelRoom(), locale);
    return {
      min,
      max,
      scale: createInvertedScale(min, max, 0, height),
      ticks: values.map((value, i) => ({ value, text: labels[i] })),
    };
  }

  /** Width left of the y axis for its tick labels */
  private labelRoom(): number {
    return (this.options.padding.left ?? 0) - 12;
  }

  // ==========================================================================
  // Rendering
  // ==========================================================================

  render(): void {
    if (!this.svg) {
      return;
    }
    const animate = this.takeEntryAnimation();
    this.resetItems();
    this.marks = [];
    this.cursor = null;
    this.chartArea?.remove();
    const { classPrefix: prefix, legend: legendConfig } = this.options;
    this.chartArea = createGroup(`${prefix}__area`);
    this.svg.appendChild(this.chartArea);

    const legend = createMarkerLegend(
      legendConfig.show && this.series.length > 1
        ? this.series.flatMap((series, i) =>
            series.visible === false
              ? []
              : [{ name: series.name, color: this.colorOf(i), shape: this.shapeOf(i) }]
          )
        : [],
      legendConfig,
      this.options,
      prefix
    );
    const padding = this.options.padding as ChartPadding;
    const left = padding.left + legend.inset.left;
    const top = padding.top + legend.inset.top;
    const width = Math.max(0, this.options.width - left - padding.right - legend.inset.right);
    const height = Math.max(0, this.options.height - top - padding.bottom - legend.inset.bottom);

    const margin = this.assignRadii(width, height) + EDGE_GAP;
    const xAxis = this.createXAxis(width, margin);
    const yAxis = this.createYAxis(height, margin);
    // Configured bounds zoom in: what lies outside is not drawn over the axes
    const visible = this.points.filter((point) => {
      point.x = round(xAxis.scale(point.xValue), 2);
      point.y = round(yAxis.scale(point.datum.y), 2);
      return point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height;
    });

    const plot = createGroup(`${prefix}__plot`, `translate(${left}, ${top})`);
    this.plot = { element: plot, left, height };
    plot.appendChild(this.createAxes(xAxis, yAxis, width, height));
    this.renderMarks(plot, visible, animate);
    if (this.options.showTrendLine) {
      plot.appendChild(this.createTrendLines(xAxis, yAxis));
    }
    this.chartArea.append(plot, legend.element);
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.updateAccessibility('Scatter chart', this.summary());
  }

  private createAxes(xAxis: Axis, yAxis: Axis, width: number, height: number): SVGGElement {
    const { classPrefix: prefix, xAxis: xConfig, yAxis: yConfig } = this.options;
    const axes = createGroup(`${prefix}__axes`);
    axes.setAttribute('aria-hidden', 'true');
    const grid = (x1: number, y1: number, x2: number, y2: number, value: number) =>
      createLine(x1, y1, x2, y2, {
        // The zero line reads as an axis when the data crosses it
        stroke: value === 0 ? uiColors.axis : uiColors.grid,
        strokeDasharray: value === 0 ? undefined : '4 4',
        className: value === 0 ? `${prefix}__axis-line` : `${prefix}__grid-line`,
      });
    const label = (x: number, y: number, text: string, room: number, anchor: 'middle' | 'end') =>
      createText(x, y, fitLabel(text, room, TICK_FONT_SIZE), {
        fill: uiColors.text,
        fontSize: TICK_FONT_SIZE,
        textAnchor: anchor,
        className: `${prefix}__tick-label`,
        title: text,
      });

    if (yConfig.show) {
      const group = createGroup(`${prefix}__y-axis`);
      for (const { value, text } of yAxis.ticks) {
        const y = round(yAxis.scale(value), 2);
        if (yConfig.showGrid) {
          group.appendChild(grid(0, y, width, y, value));
        }
        if (yConfig.showLabels) {
          group.appendChild(label(-10, y, text, this.labelRoom(), 'end'));
        }
      }
      if (yConfig.label) {
        group.appendChild(this.createAxisTitle(yConfig.label, 0, -10, width, 'start'));
      }
      axes.appendChild(group);
    }
    if (xConfig.show) {
      const group = createGroup(`${prefix}__x-axis`);
      const { left = 0, right = 0 } = this.options.padding;
      for (const { value, text } of xAxis.ticks) {
        const x = round(xAxis.scale(value), 2);
        if (xConfig.showGrid) {
          group.appendChild(grid(x, 0, x, height, this.timeFormat ? NaN : value));
        }
        if (xConfig.showLabels) {
          // A label at the end of the axis moves in rather than leave the chart
          const shown = fitLabel(text, width + left + right, TICK_FONT_SIZE);
          const half = textWidth(shown, TICK_FONT_SIZE) / 2 + 2;
          const inside = clamp(x, half - left, Math.max(half - left, width + right - half));
          group.appendChild(label(inside, height + 16, text, width + left + right, 'middle'));
        }
      }
      if (xConfig.label) {
        group.appendChild(this.createAxisTitle(xConfig.label, width, height + 32, width, 'end'));
      }
      axes.appendChild(group);
    }
    if (xConfig.show || yConfig.show) {
      axes.appendChild(this.createFrame(width, height));
    }
    return axes;
  }

  /** Axis lines with a bracket on each corner of the plot */
  private createFrame(width: number, height: number): SVGPathElement {
    const { classPrefix, xAxis, yAxis } = this.options;
    const arm = Math.min(10, width / 4, height / 4);
    const axisLines =
      (yAxis.show ? `M0 0V${height}` : '') + (xAxis.show ? `M0 ${height}H${width}` : '');
    return createPath(
      `${axisLines}M0 ${arm}V0H${arm}M${width - arm} 0H${width}V${arm}` +
        `M${width} ${height - arm}V${height}H${width - arm}M${arm} ${height}H0V${height - arm}`,
      {
        stroke: uiColors.axis,
        strokeWidth: 1,
        strokeLinecap: 'butt',
        strokeLinejoin: 'miter',
        className: `${classPrefix}__axis-line`,
      }
    );
  }

  private createAxisTitle(
    text: string,
    x: number,
    y: number,
    room: number,
    textAnchor: 'start' | 'end'
  ): SVGTextElement {
    return createText(x, y, fitLabel(text, room, TITLE_FONT_SIZE), {
      fill: uiColors.text,
      fontSize: TITLE_FONT_SIZE,
      textAnchor,
      className: `${this.options.classPrefix}__axis-label`,
      title: text,
    });
  }

  /**
   * Splits the visible points into interactive marks and a static rest. A grid over the plot
   * keeps the first point of every cell, so outliers always stay interactive.
   */
  private splitCrowded(points: Plotted[]): { marks: Plotted[]; crowd: Plotted[] } {
    const { maxPoints } = this.options;
    if (!(maxPoints > 0) || points.length <= maxPoints) {
      return { marks: points, crowd: [] };
    }
    for (let cell = 2; ; cell *= 1.25) {
      const columns = Math.ceil(this.options.width / cell) + 1;
      const rows = Math.ceil(this.options.height / cell) + 1;
      const taken = new Set<number>();
      const marks: Plotted[] = [];
      const crowd: Plotted[] = [];
      for (const point of points) {
        const row = point.series * rows + Math.floor(point.y / cell);
        const key = row * columns + Math.floor(point.x / cell);
        (taken.has(key) ? crowd : marks).push(point);
        taken.add(key);
      }
      if (marks.length <= Math.max(maxPoints, this.series.length)) {
        return { marks, crowd };
      }
    }
  }

  private renderMarks(plot: SVGGElement, visible: Plotted[], animate: boolean): void {
    const { classPrefix: prefix } = this.options;
    const { marks, crowd } = this.splitCrowded(visible);
    const layer = createGroup(`${prefix}__markers`);
    if (crowd.length === 0) {
      this.applyGlow(layer);
    }

    // Overlap within one path does not add up: several see-through layers show the density
    this.series.forEach((_, index) => {
      const own = crowd.filter((point) => point.series === index);
      for (let i = 0; i < Math.min(CROWD_LAYERS, own.length); i++) {
        const path = own
          .filter((__, n) => n % CROWD_LAYERS === i)
          .map((point) => markerPath(this.shapeOf(index), point.x, point.y, point.radius))
          .join('');
        const cloud = createPath(path, {
          fill: this.colorOf(index),
          stroke: 'none',
          className: `${prefix}__marker-cloud`,
        });
        cloud.setAttribute('fill-opacity', '0.2');
        cloud.setAttribute('aria-hidden', 'true');
        cloud.setAttribute('pointer-events', 'none');
        layer.appendChild(cloud);
      }
    });

    // Keyboard order runs left to right; drawing order puts small markers on top of large ones
    const elements = new Map<Plotted, SVGPathElement>();
    this.marks = [...marks].sort((a, b) => a.x - b.x || b.y - a.y);
    this.marks.forEach((point, index) => {
      const color = safeColor(point.datum.color ?? this.colorOf(point.series));
      const element = this.createMarker(point, color);
      element.setAttribute('data-series-id', this.series[point.series].id);
      this.addPointItem(element, point, color);
      if (animate) {
        this.animateMarker(element, index);
      }
      elements.set(point, element);
    });
    layer.append(
      ...[...elements].sort(([a], [b]) => b.radius - a.radius).map(([, element]) => element)
    );
    plot.appendChild(layer);
  }

  /** Bright edge, translucent body: overlapping markers stay countable */
  private createMarker({ x, y, radius, series }: Plotted, color: string): SVGPathElement {
    const marker = createPath(markerPath(this.shapeOf(series), x, y, radius), {
      fill: color,
      stroke: color,
      strokeWidth: round(clamp(radius / 3, 0.75, 1.5), 2),
      strokeLinejoin: 'miter',
      className: `${this.options.classPrefix}__marker`,
    });
    marker.setAttribute('fill-opacity', '0.35');
    return marker;
  }

  private addPointItem(element: SVGPathElement, plotted: Plotted, color: string): void {
    const { datum: point } = plotted;
    const { xAxis, yAxis, sizeLabel, locale } = this.options;
    const series = this.series[plotted.series];
    const rows: Array<[string, string]> = [
      [xAxis.label || 'x', this.formatXValue(plotted.xValue)],
      [yAxis.label || 'y', formatQuantity(point.y, locale)],
    ];
    if (Number.isFinite(point.size)) {
      rows.push([sizeLabel, formatQuantity(point.size ?? 0, locale)]);
    }
    const name = [this.series.length > 1 ? series.name : '', point.label ?? '']
      .filter(Boolean)
      .join(', ');
    const values = rows.map(([key, value]) => `${key} ${value}`).join(', ');

    this.addItem({
      element,
      label: name ? `${name}: ${values}` : values,
      enter: (event) => {
        this.moveCursor(plotted, color);
        this.emit('pointHover', {
          type: 'pointHover',
          target: element,
          data: { point, series },
          originalEvent: event,
        });
        this.showTooltip(
          this.options.tooltip.formatter
            ? this.options.tooltip.formatter(point, series)
            : this.tooltipContent(name || series.name, color, rows),
          element
        );
      },
      leave: () => {
        this.clearCursor();
        this.hideTooltip();
      },
      activate: (event) =>
        this.emit('pointClick', {
          type: 'pointClick',
          target: element,
          data: { point, series },
          originalEvent: event,
        }),
    });
  }

  private tooltipContent(
    title: string,
    color: string,
    [first, ...rest]: Array<[string, string]>
  ): HTMLElement {
    const content = dataPointContent(title, color, first[0], first[1]);
    for (const [key, value] of rest) {
      const row = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = value;
      row.append(`${key}: `, strong);
      content.appendChild(row);
    }
    return content;
  }

  private animateMarker(element: SVGPathElement, index: number): void {
    const { duration, easing } = this.options.animation;
    element.style.opacity = '0';
    element.style.transform = 'scale(0)';
    element.style.transformBox = 'fill-box';
    element.style.transformOrigin = 'center';
    element.style.transition = `opacity ${duration}ms, transform ${duration}ms ${cssEasing(easing)}`;
    element.style.transitionDelay = `${this.staggerDelay(index, this.marks.length)}ms`;
    this.nextFrame(() => {
      element.style.opacity = '1';
      element.style.transform = 'scale(1)';
    });
  }

  /** Trend per series, over the span of its own points and cut at the plot edges */
  private createTrendLines(xAxis: Axis, yAxis: Axis): SVGGElement {
    const { classPrefix: prefix } = this.options;
    const group = createGroup(`${prefix}__trends`);
    group.setAttribute('aria-hidden', 'true');
    group.setAttribute('pointer-events', 'none');
    this.trends.forEach((trend, index) => {
      if (!trend) {
        return;
      }
      const own = this.points.filter((point) => point.series === index);
      const span = extent(own.map((point) => point.xValue));
      let from = Math.max(span[0], xAxis.min);
      let to = Math.min(span[1], xAxis.max);
      const { slope, meanX, meanY } = trend;
      if (slope !== 0) {
        const crossings = [yAxis.min, yAxis.max].map((y) => meanX + (y - meanY) / slope);
        from = Math.max(from, Math.min(...crossings));
        to = Math.min(to, Math.max(...crossings));
      }
      if (!(from < to)) {
        return;
      }
      const [start, end] = [from, to].map(
        (x) => `${round(xAxis.scale(x), 2)} ${round(yAxis.scale(meanY + slope * (x - meanX)), 2)}`
      );
      group.appendChild(
        createPath(`M${start}L${end}`, {
          stroke: this.colorOf(index),
          strokeWidth: 1.5,
          strokeDasharray: '8 4 2 4',
          strokeLinecap: 'butt',
          className: `${prefix}__trend-line`,
        })
      );
    });
    return group;
  }

  // ==========================================================================
  // Crosshair
  // ==========================================================================

  /** Brackets the active marker and projects it onto both axes */
  private moveCursor(point: Plotted, color: string): void {
    this.clearCursor();
    if (!this.plot) {
      return;
    }
    const { element: plot, left, height } = this.plot;
    const { classPrefix: prefix, crosshair, xAxis, yAxis, locale } = this.options;
    const { x, y, radius } = point;
    const cursor = createGroup(`${prefix}__cursor`);
    cursor.setAttribute('aria-hidden', 'true');
    cursor.setAttribute('pointer-events', 'none');
    if (crosshair) {
      const reach = radius + 6;
      cursor.appendChild(
        createPath(
          `M0 ${y}H${round(Math.max(0, x - reach), 2)}` +
            `M${x} ${height}V${round(Math.min(height, y + reach), 2)}`,
          {
            stroke: color,
            strokeWidth: 1,
            strokeDasharray: '2 3',
            strokeLinecap: 'butt',
            className: `${prefix}__cursor-line`,
          }
        )
      );
      if (yAxis.show && yAxis.showLabels) {
        const text = formatQuantity(point.datum.y, locale);
        const chip = readoutWidth(text);
        cursor.appendChild(this.createReadout(text, Math.max(2 - left, -4 - chip), y, color));
      }
      if (xAxis.show && xAxis.showLabels) {
        const text = this.formatXValue(point.xValue);
        const chip = readoutWidth(text);
        const end = this.options.width - left - chip - 2;
        const start = clamp(x - chip / 2, 2 - left, Math.max(2 - left, end));
        cursor.appendChild(this.createReadout(text, start, height + 16, color));
      }
    }
    cursor.appendChild(createReticle(x, y, radius, prefix));
    plot.appendChild(cursor);
    this.cursor = cursor;
  }

  /** Value chip on an axis, with a cut corner */
  private createReadout(text: string, x: number, y: number, color: string): SVGGElement {
    const prefix = this.options.classPrefix;
    const chip = createGroup(`${prefix}__readout`);
    const [left, right, top, bottom] = [x, x + readoutWidth(text), y - 9, y + 9].map((value) =>
      round(value, 2)
    );
    chip.append(
      createPath(`M${left} ${top}H${right - 5}L${right} ${top + 5}V${bottom}H${left}Z`, {
        fill: uiColors.tooltipBg,
        stroke: color,
        strokeWidth: 1,
        strokeLinejoin: 'miter',
      }),
      createText(round((left + right) / 2, 2), y, text, {
        fill: uiColors.tooltipText,
        fontSize: TICK_FONT_SIZE,
      })
    );
    return chip;
  }

  private clearCursor(): void {
    this.cursor?.remove();
    this.cursor = null;
  }

  // ==========================================================================
  // Keyboard and Accessibility
  // ==========================================================================

  /**
   * Left and right visit every point in x order. Up and down go to the closest point in that
   * direction, counting sideways distance double.
   */
  private neighbour(index: number, key: string): number {
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      return clamp(index + (key === 'ArrowRight' ? 1 : -1), 0, this.marks.length - 1);
    }
    const from = this.marks[index];
    const direction = key === 'ArrowUp' ? -1 : 1;
    let best = index;
    let bestCost = Infinity;
    this.marks.forEach((point, i) => {
      const ahead = (point.y - from.y) * direction;
      const cost = ahead + 2 * Math.abs(point.x - from.x);
      if (ahead > 0 && cost < bestCost) {
        best = i;
        bestCost = cost;
      }
    });
    return best;
  }

  private summary(): string {
    const { xAxis, yAxis, locale, showTrendLine } = this.options;
    const shown = this.series.filter((series) => series.visible !== false).length;
    const parts = [`${shown} series, ${this.points.length} points.`];
    if (this.points.length > 0) {
      const xs = extent(this.points.map((point) => point.xValue));
      const ys = extent(this.points.map((point) => point.datum.y));
      parts.push(
        `${xAxis.label || 'x'} ${xs.map((x) => this.formatXValue(x)).join(' to ')},`,
        `${yAxis.label || 'y'} ${ys.map((y) => formatQuantity(y, locale)).join(' to ')}.`
      );
    }
    if (showTrendLine) {
      this.trends.forEach((trend, i) => {
        if (trend) {
          const way = trend.slope > 0 ? 'rising' : trend.slope < 0 ? 'falling' : 'flat';
          const fit = formatNumber(trend.fit, locale);
          parts.push(`${this.series[i].name}: ${way} trend, R² ${fit}.`);
        }
      });
    }
    return parts.join(' ');
  }

  /** One row per point; the series column appears with several series, the size column with sizes */
  protected override getTableData(): ChartDataTable {
    const { ariaLabel, xAxis, yAxis, sizeLabel, locale } = this.options;
    const several = this.series.length > 1;
    const sized = this.points.some(({ datum }) => Number.isFinite(datum.size));
    return {
      caption: ariaLabel || 'Scatter chart',
      headers: [
        'Point',
        ...(several ? ['Series'] : []),
        xAxis.label || 'x',
        yAxis.label || 'y',
        ...(sized ? [sizeLabel] : []),
      ],
      rows: this.points.map(({ datum, series, xValue }, i) =>
        // The table only counts the rows past its limit
        i >= MAX_TABLE_ROWS
          ? []
          : [
              datum.label || String(i + 1),
              ...(several ? [this.series[series].name] : []),
              this.formatXValue(xValue),
              formatQuantity(datum.y, locale),
              ...(sized
                ? [Number.isFinite(datum.size) ? formatQuantity(datum.size ?? 0, locale) : '']
                : []),
            ]
      ),
    };
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update chart with new data
   */
  update(data: ScatterPoint[] | ScatterSeries[]): void {
    this.options.data = data;
    this.setData(data);
    this.requestEntryAnimation();
    this.render();
  }

  /**
   * Update chart options. Data, axes, theme, size and effects may all change.
   */
  setOptions(options: Partial<ScatterChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.setData(options.data);
      this.requestEntryAnimation();
    }
    this.refresh();
  }

  /**
   * Destroy chart and clean up
   */
  override destroy(): void {
    this.series = [];
    this.points = [];
    this.trends = [];
    this.marks = [];
    this.plot = null;
    this.cursor = null;
    super.destroy();
  }
}

export default ScatterChart;
