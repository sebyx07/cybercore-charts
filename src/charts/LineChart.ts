/**
 * CyberCore Charts - Line Chart
 * SVG line chart with cyberpunk styling, area fills, and glow effects
 */

import { annotationValues } from '../features/annotations';
import { appendWindow } from '../features/stream';
import { fitLabel, formatNumber, textWidth } from '../utils/format';
import {
  clamp,
  createBandScale,
  createLinearScale,
  niceExtent,
  simplifyIndices,
  smoothPath,
  stepPath,
  sum,
} from '../utils/math';
import {
  createCircle,
  createClipPath,
  createGroup,
  createLine,
  createLinearGradient,
  createPath,
  createRect,
  createText,
  pointsToPath,
} from '../utils/svg';
import { uiColors } from '../utils/theme';

import { axisTitles } from './axes';
import { CartesianChart } from './CartesianChart';
import { GROWN, playEntry, SHRUNK } from './motion';
import { mergeOptions } from './options';
import { clockOf, hasPlace, hasValue, isPresent, normalizeSeries, xKey } from './series';
import { apart, leftLabels, leftPadding, NAME_GAP, TICK_FONT_SIZE, ticksOn } from './ticks';

import type { ChartItem } from './BaseChart';
import type { UndefaultedOptionKeys } from './series';
import type {
  AppendOptions,
  DataPoint,
  DataSeries,
  LineChartOptions,
  LineInterpolation,
  Point,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';

// ============================================================================
// Types and Defaults
// ============================================================================

type LineDefaults = Required<
  Omit<LineChartOptions, 'data' | 'annotations' | 'syncGroup' | UndefaultedOptionKeys>
>;
type ResolvedLineOptions = LineDefaults & LineChartOptions;

/** A data point placed on screen */
interface Plotted extends Point {
  datum: DataPoint;
}

/** A drawn point. Streaming moves it to another datum instead of replacing it. */
interface PointMark extends ChartItem {
  datum: DataPoint;
  showTooltip(): void;
}

/** The elements of a drawn series */
interface SeriesPlot {
  group: SVGGElement;
  area?: SVGPathElement;
  line?: SVGPathElement;
  points?: SVGGElement;
  marks: PointMark[];
}

/** A value on the x axis: its place, and the name with its centre and its room */
interface XTick {
  x: number;
  at: number;
  room: number;
  text: string;
}

interface LineScales {
  width: number;
  height: number;
  /** Screen position of an x value; NaN when it cannot be placed */
  xPos: (x: DataPoint['x']) => number;
  yScale: (value: number) => number;
  yTicks: number[];
  yNames: string[];
  yMin: number;
  yMax: number;
  xGrid: { x: number }[];
  xTicks: XTick[];
}

const DEFAULT_OPTIONS: LineDefaults = {
  width: 400,
  height: 300,
  padding: { top: 20, right: 20, bottom: 40 },
  theme: 'accent',
  animate: true,
  animation: {
    enabled: true,
    duration: 1000,
    easing: 'easeOutCubic',
    delay: 0,
    stagger: 50,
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
  showArea: false,
  areaOpacity: 0.2,
  showPoints: true,
  pointRadius: 4,
  lineWidth: 2,
  interpolation: 'linear',
  xAxis: {
    show: true,
    showGrid: true,
    showLabels: true,
    ticks: 5,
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
  connectNulls: false,
  maxPoints: 1000,
  simplifyTolerance: 1,
};

/** Rounding error a point on the edge of the plot may have */
const EDGE = 0.01;

/**
 * What a pixel column can show of a run: its first, lowest, highest and last point. Simplifying
 * every point of a long run is slow, and this loses none that stands out.
 */
function visiblePoints<T extends Point>(run: T[]): T[] {
  const visible: T[] = [];
  let start = 0;
  while (start < run.length) {
    const column = Math.round(run[start].x);
    let low = start;
    let high = start;
    let end = start + 1;
    for (; end < run.length && Math.round(run[end].x) === column; end++) {
      if (run[end].y < run[low].y) low = end;
      if (run[end].y > run[high].y) high = end;
    }
    const picks = new Set([start, Math.min(low, high), Math.max(low, high), end - 1]);
    picks.forEach((i) => visible.push(run[i]));
    start = end;
  }
  return visible;
}

function linePath(points: Point[], interpolation: LineInterpolation): string {
  // A lone point has no curve
  switch (points.length > 1 ? interpolation : 'linear') {
    case 'smooth':
      return smoothPath(points, 0.5);
    case 'step':
      return stepPath(points, 'middle');
    case 'stepBefore':
      return stepPath(points, 'before');
    case 'stepAfter':
      return stepPath(points, 'after');
    default:
      return pointsToPath(points);
  }
}

// ============================================================================
// LineChart Class
// ============================================================================

export class LineChart extends CartesianChart<ResolvedLineOptions> {
  /** Drawn series by index; streaming updates them in place */
  private plots: SeriesPlot[] = [];
  private entryAnimated = false;
  /**
   * Marks that still have the styles of an entry animation are built again. The first marks come
   * with a full render: the role of the chart changes, and it may hold the focus for them.
   */
  private readonly drawLive = (): void => this.draw(!this.entryAnimated);

  constructor(container: HTMLElement | string, options: LineChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 400, height: 300 });
    this.applyDimensions();
    this.series = normalizeSeries(this.options.data);
    this.createRoot(this.options.classPrefix, this.options.width, this.options.height);
    this.createDefinitions();
    this.render();
    this.syncResponsive();
  }

  // ==========================================================================
  // Options
  // ==========================================================================

  private applyDimensions(): void {
    const { width, height } = this.options;
    Object.assign(this.options, this.validateDimensions(width, height, 'LineChart'));
  }

  // ==========================================================================
  // Definitions
  // ==========================================================================

  /**
   * Glow filter, scanlines pattern and one area gradient per series.
   */
  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
    this.series.forEach((series, index) => {
      const color = this.colorOf(series, index);
      this.defs?.appendChild(
        createLinearGradient(this.ref(`area-${index}`), [
          { offset: '0%', color, opacity: this.options.areaOpacity },
          { offset: '100%', color, opacity: 0 },
        ])
      );
    });
  }

  // ==========================================================================
  // Rendering
  // ==========================================================================

  /**
   * Renders the chart.
   */
  render(): void {
    this.draw(false);
  }

  /**
   * @param live - Redraw after append(): lines and points are moved to the new
   * data instead of built again, so a frame is cheap and keyboard focus stays
   */
  private draw(live: boolean): void {
    if (!this.svg) {
      return;
    }
    const animate = this.takeEntryAnimation();
    if (live && this.chartArea) {
      for (const layer of [...this.chartArea.children]) {
        if (!layer.hasAttribute('data-series-id')) {
          layer.remove();
        }
      }
    } else {
      this.resetItems();
      this.plots = [];
      this.chartArea?.remove();
      this.chartArea = createGroup(`${this.options.classPrefix}__area`);
      this.svg.appendChild(this.chartArea);
    }

    const scales = this.calculateScales();
    const empty = live && this.items.length === 0;
    const complete = this.renderSeries(scales, animate);
    if (!complete || (empty && this.items.length)) {
      // Let resetItems see the focus waiting on the empty chart.
      if (empty) this.items = [];
      this.render();
      return;
    }
    const { firstElementChild: first, lastElementChild: last } = this.chartArea;
    this.chartArea.prepend(...this.renderAxes(scales));

    if (this.options.legend.show && this.series.length > 1) {
      this.renderLegend(
        this.series.map((series, i) => ({ name: series.name, color: this.colorOf(series, i) })),
        'line'
      );
    }
    this.renderAnnotations(first, last);
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.syncLink();
    const describe = () => this.describe('Line chart');
    if (live) {
      this.describeLive(describe);
      // The mark under the pointer or the focus shows another point now, or went
      const active = this.activeItem as PointMark | null;
      if (active?.element.parentNode) {
        active.showTooltip();
        this.activeItemChanged(active);
      } else if (active) {
        this.leaveActiveItem();
      }
    } else {
      describe();
    }
  }

  private calculateScales(): LineScales {
    const { yAxis, xAxis, annotations } = this.options;
    const marked = annotationValues(annotations);
    let dataMin = Math.min(...marked);
    let dataMax = Math.max(...marked);
    const xs = new Map<string | number, DataPoint['x']>();

    for (const series of this.series) {
      for (const point of series.data) {
        if (!isPresent(point) || !hasPlace(point.x)) {
          continue;
        }
        // Like the bars, a hidden series keeps its categories but not its values
        if (hasValue(point) && series.visible !== false) {
          dataMin = Math.min(dataMin, point.y);
          dataMax = Math.max(dataMax, point.y);
        }
        const key = xKey(point.x);
        if (!xs.has(key)) {
          xs.set(key, point.x);
        }
      }
    }

    const [niceMin, niceMax] = niceExtent(
      yAxis.min ?? Math.min(0, dataMin),
      // Without any value the axis runs to 100
      yAxis.max ?? (dataMin <= dataMax ? Math.max(0, dataMax) : 100),
      yAxis.ticks
    );
    const yMin = yAxis.min ?? niceMin;
    const yMax = yAxis.max ?? niceMax;
    const yTicks = ticksOn(yMin, yMax, yAxis.ticks);
    const yNames = leftLabels(yTicks, yAxis, this.options);
    this.nameRoom = leftPadding(yNames, this.options);

    const padding = this.getPadding();
    const width = Math.max(0, this.options.width - padding.left - padding.right);
    const height = Math.max(0, this.options.height - padding.top - padding.bottom);
    const yScale = createLinearScale(yMin, yMax, height, 0);

    let xValues = [...xs.values()];
    const first = xValues[0];
    const isNumeric = typeof first === 'number' || first instanceof Date;
    let xPos: (x: DataPoint['x']) => number;
    // Half the room a category has on the axis; none on a continuous one
    let reach = 0;

    if (isNumeric) {
      const toNumber = (x: DataPoint['x']): number => (typeof x === 'string' ? NaN : Number(x));
      // In order, whatever series they come from
      xValues = xValues
        .filter((x) => Number.isFinite(toNumber(x)))
        .sort((a, b) => toNumber(a) - toNumber(b));
      let lo = xAxis.min ?? toNumber(xValues[0]);
      let hi = xAxis.max ?? toNumber(xValues[xValues.length - 1]);
      if (lo === hi) {
        // A single x value sits in the middle of the axis
        lo -= 1;
        hi += 1;
      }
      const scale = createLinearScale(lo, hi, 0, width);
      xPos = (x) => scale(toNumber(x));
    } else {
      const band = createBandScale(
        xValues.map((x) => xKey(x)),
        0,
        width,
        0.1
      );
      reach = width / xValues.length / 2;
      xPos = (x) => (xs.has(xKey(x)) ? band.scale(xKey(x)) + band.bandwidth / 2 : NaN);
    }
    this.xValues = xValues;
    this.dates = clockOf(xValues);
    this.frame = {
      width,
      height,
      flipped: false,
      value: yScale,
      slot: (x) => {
        const centre = xPos(x);
        return Number.isFinite(centre) ? [centre - reach, centre, centre + reach] : null;
      },
    };

    // Only what the axis shows gets a tick: every n-th value when they are evenly spread, else the
    // ones that are as far apart
    const shown = xValues
      .map((value) => ({ value, x: xPos(value) }))
      .filter(({ x }) => x > -EDGE && x < width + EDGE);
    const count = xAxis.ticks || 5;
    const span = Math.abs(shown[shown.length - 1]?.x - shown[0]?.x);
    const gap = shown.length > count ? span / count + EDGE : 0;
    const spread = apart(shown, (a, b) => Math.abs(b.x - a.x) > gap);
    const named = xAxis.show && xAxis.showLabels;
    // Dates and numbers are only told apart when they are written in full
    const room = isNumeric && !xAxis.formatLabel ? Infinity : width / spread.length - 4;
    // How far names reach to the right and to the left of their place
    let [right, left] = [0, 0];
    const names = spread.map(({ value, x }) => {
      // The type is that of 0.3, which left out the dates
      const text =
        (named ? xAxis.formatLabel?.(value as number | string) : undefined) ?? this.tickText(value);
      const half = Math.min(textWidth(text, TICK_FONT_SIZE), room) / 2;
      // A name at the end of the axis moves in rather than leave the chart
      const at = clamp(x, half - padding.left, width + padding.right - half);
      right = Math.max(right, at + half - x);
      left = Math.max(left, x + half - at);
      return { x, at, room, text };
    });
    // The same distance for all
    const xTicks = apart(names, (a, b) => Math.abs(b.x - a.x) > right + left + 4 - EDGE);

    return { width, height, xPos, yScale, yTicks, yNames, yMin, yMax, xGrid: spread, xTicks };
  }

  private renderAxes(scales: LineScales): SVGGElement[] {
    const { classPrefix: prefix, xAxis, yAxis } = this.options;
    if (!xAxis.show && !yAxis.show) {
      return [];
    }
    const { width, height } = scales;
    const { left, top } = this.getPadding();
    const axes = createGroup(`${prefix}__axes`, `translate(${left}, ${top})`);
    axes.setAttribute('aria-hidden', 'true');
    let axis = axes;
    const line = (kind: 'axis' | 'grid', x1: number, y1: number, x2: number, y2: number) =>
      axis.appendChild(
        createLine(x1, y1, x2, y2, {
          stroke: uiColors[kind],
          strokeDasharray: kind === 'grid' ? '4 4' : undefined,
          className: `${prefix}__${kind}-line`,
        })
      );
    const label = (
      x: number,
      y: number,
      text: string,
      maxWidth: number,
      textAnchor: 'end' | 'middle'
    ) =>
      axis.appendChild(
        createText(x, y, fitLabel(text, maxWidth, TICK_FONT_SIZE), {
          fill: uiColors.text,
          fontSize: TICK_FONT_SIZE,
          textAnchor,
          className: `${prefix}__tick-label`,
          title: text,
        })
      );

    if (yAxis.show) {
      axis = axes.appendChild(createGroup(`${prefix}__y-axis`));
      line('axis', 0, 0, 0, height);
      scales.yTicks.forEach((tick, i) => {
        const y = scales.yScale(tick);
        if (yAxis.showGrid) {
          line('grid', 0, y, width, y);
        }
        if (yAxis.showLabels) {
          label(-10, y, scales.yNames[i], this.nameRoom - NAME_GAP, 'end');
        }
      });
    }

    if (xAxis.show) {
      axis = axes.appendChild(createGroup(`${prefix}__x-axis`));
      line('axis', 0, height, width, height);
      if (xAxis.showGrid) {
        for (const { x } of scales.xGrid) {
          line('grid', x, 0, x, height);
        }
      }
      if (xAxis.showLabels) {
        for (const { at, room, text } of scales.xTicks) {
          label(at, height + 20, text, room, 'middle');
        }
      }
    }

    axes.append(...axisTitles(xAxis, yAxis, width, height, prefix));
    return [axes];
  }

  /**
   * Splits a series into runs of plottable points. Missing values break the
   * line unless connectNulls is set.
   */
  private plotRuns(series: DataSeries, scales: LineScales): Plotted[][] {
    const runs: Plotted[][] = [];
    let run: Plotted[] = [];
    for (const datum of series.data) {
      const x = hasValue(datum) ? scales.xPos(datum.x) : NaN;
      if (!Number.isFinite(x)) {
        if (!this.options.connectNulls && run.length > 0) {
          runs.push(run);
          run = [];
        }
        continue;
      }
      run.push({ x, y: scales.yScale(datum.y), datum });
    }
    if (run.length > 0) {
      runs.push(run);
    }
    return runs;
  }

  /**
   * Thins runs to at most maxPoints in total. The simplification keeps the ends and the points
   * that stand out, and gets coarser until few enough are left.
   */
  private reduceRuns(runs: Plotted[][]): Plotted[][] {
    const { maxPoints, simplifyTolerance } = this.options;
    if (!(maxPoints > 0) || sum(runs.map((run) => run.length)) <= maxPoints) {
      return runs;
    }
    let reduced = runs.map(visiblePoints);
    let tolerance = simplifyTolerance;
    do {
      reduced = reduced.map((run) => simplifyIndices(run, tolerance).map((i) => run[i]));
      tolerance = Math.max(1, tolerance * 1.5);
      // The two ends of a run always stay
    } while (sum(reduced.map((run) => run.length)) > Math.max(maxPoints, runs.length * 2));
    return reduced;
  }

  /**
   * @returns false when the mark with the tab stop would have to go. It is still there, and a full
   * render passes on its tab stop and focus
   */
  private renderSeries(scales: LineScales, animate: boolean): boolean {
    const { classPrefix: prefix, showArea, showPoints } = this.options;
    const { left, top } = this.getPadding();
    const baseline = scales.yScale(clamp(0, scales.yMin, scales.yMax));
    const { width, height } = scales;
    const inside = ({ x, y }: Point) =>
      x >= -EDGE && x <= width + EDGE && y >= -EDGE && y <= height + EDGE;
    let clip: SVGClipPathElement | undefined;
    let complete = true;

    this.series.forEach((series, seriesIndex) => {
      const plot = (this.plots[seriesIndex] ??= {
        group: createGroup(`${prefix}__series`),
        marks: [],
      });
      if (series.visible === false) {
        return;
      }
      const { group, marks } = plot;
      group.setAttribute('data-series-id', series.id);
      group.setAttribute('transform', `translate(${left}, ${top})`);
      const color = this.colorOf(series, seriesIndex);
      const runs = this.reduceRuns(this.plotRuns(series, scales));
      const paths = runs.map((run) => linePath(run, this.options.interpolation));

      /** Draws a path under what is there, or moves the one drawn before */
      const drawPath = (
        part: 'line' | 'area',
        d: string,
        style: Parameters<typeof createPath>[1]
      ): SVGPathElement | null => {
        const drawn = plot[part];
        drawn?.setAttribute('d', d);
        if (drawn || !d) {
          return null;
        }
        const path = createPath(d, style);
        path.setAttribute('aria-hidden', 'true');
        group.prepend(path);
        return (plot[part] = path);
      };

      if (showPoints) {
        const points = (plot.points ??= group.appendChild(createGroup(`${prefix}__points`)));
        const plotted = runs.flat().filter(inside);
        plotted.forEach((point, i) => {
          if (marks[i]) {
            this.moveMark(marks[i], point, color);
          } else {
            marks.push(this.createMark(seriesIndex, point, color, points));
          }
          if (animate) {
            this.animatePoint(marks[i].element, i, plotted.length);
          }
        });
        for (const { element } of marks.splice(plotted.length)) {
          if (element.getAttribute('tabindex') === '0') {
            complete = false;
          } else {
            element.remove();
          }
        }
      }

      const line = drawPath('line', runs.some((run) => run.length > 1) ? paths.join(' ') : '', {
        stroke: color,
        strokeWidth: this.options.lineWidth,
        className: `${prefix}__line`,
      });
      if (line) {
        this.applyGlow(line);
        if (animate) {
          this.animatePath(line);
        }
      }

      if (showArea) {
        const area = runs
          .map((run, i) =>
            run.length < 2
              ? ''
              : `${paths[i]} L ${run[run.length - 1].x} ${baseline} L ${run[0].x} ${baseline} Z`
          )
          .join('');
        drawPath('area', area, {
          fill: this.url(`area-${seriesIndex}`),
          stroke: 'none',
          className: `${prefix}__area-fill`,
        });
      }

      // A fixed axis can cut the data: the line ends at the edge of the plot
      const cut = !runs.flat().every(inside);
      if (cut && !clip) {
        clip = createClipPath(this.ref('clip'), createRect(0, 0, width, height));
        this.chartArea?.prepend(clip);
      }
      for (const path of [plot.line, plot.area]) {
        if (cut) {
          path?.setAttribute('clip-path', this.url('clip'));
        } else {
          path?.removeAttribute('clip-path');
        }
      }

      if (!group.parentNode) {
        this.chartArea?.appendChild(group);
      }
    });
    if (complete) {
      this.items = this.plots.flatMap((plot) => plot.marks);
    }
    this.entryAnimated = animate;
    return complete;
  }

  private createMark(
    seriesIndex: number,
    { x, y, datum }: Plotted,
    color: string,
    points: SVGGElement
  ): PointMark {
    const { locale } = this.options;
    const nameOf = () => this.nameOf(mark.datum);
    const element = createCircle(x, y, this.options.pointRadius, {
      fill: this.markColor(datum, color),
      className: `${this.options.classPrefix}__point`,
    });
    const single = this.series.length === 1;
    // Read when they are used: streaming changes the datum and the series
    const seriesOf = () => this.series[seriesIndex];
    const emit = (type: 'pointHover' | 'pointClick', originalEvent?: MouseEvent) =>
      this.emit(type, {
        type,
        target: element,
        data: { point: mark.datum, series: seriesOf() },
        originalEvent,
      });
    const mark: PointMark = {
      element,
      datum,
      get x() {
        return mark.datum.x;
      },
      get label() {
        const text = `${nameOf()}: ${formatNumber(mark.datum.y, locale)}`;
        return single ? text : `${seriesOf().name}, ${text}`;
      },
      showTooltip: () => {
        const swatch = this.markColor(mark.datum, color);
        this.showTooltip(this.tooltipContent(mark.datum, seriesOf(), swatch), element);
      },
      enter: (event) => {
        emit('pointHover', event);
        // A handler may have taken the series away
        if (element.isConnected) {
          mark.showTooltip();
        }
      },
      leave: () => this.hideTooltip(),
      activate: (event) => emit('pointClick', event),
    };
    points.appendChild(element);
    this.addItem(mark);
    return mark;
  }

  /** Shows another point with a drawn mark */
  private moveMark(mark: PointMark, { x, y, datum }: Plotted, color: string): void {
    mark.element.setAttribute('cx', String(x));
    mark.element.setAttribute('cy', String(y));
    if (mark.datum.color !== datum.color) {
      mark.element.style.setProperty('fill', this.markColor(datum, color));
    }
    mark.datum = datum;
  }

  private animatePath(path: SVGPathElement): void {
    const length = typeof path.getTotalLength === 'function' ? path.getTotalLength() : 0;
    if (length > 0) {
      const { animation } = this.options;
      path.style.setProperty('stroke-dasharray', String(length));
      playEntry(
        path,
        { 'stroke-dashoffset': String(length) },
        { 'stroke-dashoffset': '0' },
        animation,
        animation.delay ?? 0,
        (run) => this.nextFrame(run)
      );
    }
  }

  private animatePoint(circle: SVGElement, index: number, count: number): void {
    const { duration } = this.options.animation;
    circle.style.transformBox = 'fill-box';
    circle.style.transformOrigin = 'center';
    playEntry(circle, SHRUNK, GROWN, { duration }, this.staggerDelay(index, count), (run) =>
      this.nextFrame(run)
    );
  }

  protected override getTableData(): ChartDataTable {
    return this.dataTableOf('Line chart', this.options.xAxis.label);
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update chart with new data
   */
  update(data: DataPoint[] | DataSeries[]): void {
    this.options.data = data;
    this.series = normalizeSeries(data);
    this.requestEntryAnimation();
    this.rebuildDefinitions();
    this.render();
  }

  /**
   * Adds points to the end of a series without replaying the entry animation.
   * Calls between two frames are drawn together.
   */
  append(points: DataPoint | DataPoint[], options: AppendOptions = {}): void {
    if (!this.svg) {
      return;
    }
    const { window, series: id = this.series[0]?.id ?? 'series-0' } = options;
    const known = this.series.find((series) => series.id === id);
    const target = known ?? { id, name: options.series ?? 'Series 1', data: [] };
    const extended = { ...target, data: appendWindow(target.data, points, window) };
    if (known) {
      this.series = this.series.map((series) => (series === known ? extended : series));
      this.queueRedraw(this.drawLive);
    } else {
      this.series = [...this.series, extended];
      this.rebuildDefinitions();
      this.render();
    }
  }

  /**
   * Update chart options. Data, theme, size and effects may all change.
   */
  setOptions(options: Partial<LineChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.series = normalizeSeries(options.data);
      this.requestEntryAnimation();
    }
    this.refresh();
  }

  /**
   * Destroy chart and clean up
   */
  override destroy(): void {
    this.plots = [];
    super.destroy();
  }
}

export default LineChart;
