/**
 * CyberCore Charts - Line Chart
 * SVG line chart with cyberpunk styling, area fills, and glow effects
 */

import { annotationValues } from '../features/annotations';
import { stackSeries } from '../features/stack';
import { appendWindow } from '../features/stream';
import { extentIn, nearView } from '../features/zoom';
import { fitLabel, formatNumber, textWidth } from '../utils/format';
import {
  clamp,
  createLinearScale,
  lerp,
  niceExtent,
  round,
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
import { themeColor, uiColors } from '../utils/theme';

import { axisTitles } from './axes';
import { GROWN, playEntry, SHRUNK } from './motion';
import { mergeOptions } from './options';
import { clockOf, hasValue, normalizeSeries, xKey } from './series';
import {
  apart,
  leftLabels,
  leftPadding,
  logExtent,
  logScale,
  logTicks,
  ticksFor,
  leftRoom,
  ROUNDED,
  TICK_FONT_SIZE,
  ticksOn,
} from './ticks';
import { ZoomChart } from './ZoomChart';

import type { ChartItem } from './BaseChart';
import type { UndefaultedOptionKeys } from './series';
import type { Line, Spot, Stack } from '../features/stack';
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

/** A spot on screen that has a data point */
interface Plotted extends Spot {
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
  /** The lines of the series in the units of the axes, and what puts them on screen */
  lines: Line[];
  xScale: (place: number) => number;
  yScale: (value: number) => number;
  yTicks: number[];
  yNames: string[];
  /** Vertical position of zero, or of the end of the axis next to it */
  baseline: number;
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
  stacked: false,
  zoom: false,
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

export class LineChart extends ZoomChart<ResolvedLineOptions> {
  /** Drawn series by index; streaming updates them in place */
  private plots: SeriesPlot[] = [];
  private entryAnimated = false;
  /** @internal Marks that still have the styles of an entry animation are built again */
  protected override readonly drawLive = (): void => this.draw(!this.entryAnimated);

  private stack: Stack | undefined;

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
          { offset: '100%', color, opacity: this.options.stacked ? this.options.areaOpacity : 0 },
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
    // A zoomed chart does not blink when a page loads data for the range
    const animate = this.takeEntryAnimation() && !this.zoomView;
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
      this.svg.insertBefore(this.chartArea, this.zoomButton);
    }

    const scales = this.calculateScales();
    const bare = live && this.items.length === 0;
    let complete = this.renderSeries(scales, animate);
    if (bare && this.items.length > 0) {
      // The first marks change the role of the chart, and it may hold the focus for them
      this.items = [];
      complete = false;
    }
    if (!complete) {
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
    const describe = () => this.describe(this.kind(), this.scaleSummary());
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
    this.renderZoom(this.svg);
    this.tellZoom();
  }

  private kind(): string {
    return this.options.stacked ? 'Stacked area chart' : 'Line chart';
  }

  /** What the description says about the axes */
  private scaleSummary(): string {
    const [from, to] = this.axisX.rangeOf(this.shownSpan()).map((x) => this.nameOf({ x, y: 0 }));
    const shown = this.zoomView ? ` Showing ${from} to ${to}.` : '';
    return (this.isLog() ? ' Logarithmic scale.' : '') + shown;
  }

  /** The parts of a stack are compared by their height, which a logarithmic scale does not allow */
  private isLog(): boolean {
    return this.options.yAxis.scale === 'log' && !this.options.stacked;
  }

  private calculateScales(): LineScales {
    const { yAxis, xAxis, annotations, stacked, connectNulls, interpolation } = this.options;
    this.readAxis();
    const { axisX, zoomView: view } = this;
    const { values: xValues, places, half } = axisX;
    const percent = stacked === 'percent';
    const log = this.isLog();
    const fits = (value: number) => !log || value > 0;

    /** Value of a line between two points, as it is drawn */
    const between = (a: number, b: number, share: number) => {
      const steps = { step: Math.round(share), stepBefore: 1, stepAfter: 0 };
      const at = steps[interpolation as keyof typeof steps] ?? share;
      return log ? 10 ** lerp(Math.log10(a), Math.log10(b), at) : lerp(a, b, at);
    };

    this.stack = stacked
      ? stackSeries(this.series, xValues, places, between, percent, connectNulls)
      : undefined;
    const lines =
      this.stack?.lines ??
      this.series.map(({ data, visible }) => {
        const line: Line = [];
        // Like the bars, a hidden series keeps its categories but not its values
        for (const datum of visible === false ? [] : data) {
          const x = hasValue(datum) && fits(datum.y) ? axisX.placeOf(datum.x) : NaN;
          // A name has no place among numbers
          if (Number.isFinite(x)) {
            line.push({ x, y: datum.y, datum });
          } else if (!connectNulls) {
            line.push(null);
          }
        }
        return line;
      });
    const marked = annotationValues(annotations).filter(fits);
    let dataMin = Math.min(...marked);
    let dataMax = Math.max(...marked);
    for (const line of lines) {
      const [lowest, highest] = extentIn(view ?? [-Infinity, Infinity], line, between);
      dataMin = Math.min(dataMin, lowest);
      dataMax = Math.max(dataMax, highest);
    }

    const low = yAxis.min ?? Math.min(0, dataMin);
    // Without any value the axis runs to 100
    const high = yAxis.max ?? (dataMin <= dataMax ? Math.max(0, dataMax) : 100);
    const [yMin, yMax] = log
      ? logExtent(dataMin, dataMax, yAxis)
      : niceExtent(low, high, yAxis.ticks).map((end, i) => [yAxis.min, yAxis.max][i] ?? end);
    const { top, bottom } = this.getPadding();
    const height = Math.max(0, this.options.height - top - bottom);
    const yCount = ticksFor(height, yAxis.ticks, log);
    const yTicks = log
      ? logTicks(yMin, yMax, yCount)
      : ticksOn(yMin, yMax, yCount, Math.abs(high - low) || undefined);
    const yNames = leftLabels(
      yTicks,
      yAxis,
      this.options,
      undefined,
      (tick) => yAxis.formatLabel?.(tick) ?? (percent ? this.percentText(tick) : undefined)
    );
    this.nameRoom = leftPadding(yNames, this.options);

    const padding = this.getPadding();
    const width = Math.max(0, this.options.width - padding.left - padding.right);
    const yScale = (log ? logScale : createLinearScale)(yMin, yMax, height, 0);

    const xScale = axisX.scale(this.shownSpan(), width);
    const reach = xScale(half) - xScale(0);
    this.frame = {
      width,
      height,
      flipped: false,
      value: yScale,
      slot: (x) => {
        const centre = xScale(axisX.placeOf(x));
        return Number.isFinite(centre) ? [centre - reach, centre, centre + reach] : null;
      },
    };

    // Only what the axis shows gets a tick: every n-th value when they are evenly spread, else the
    // ones that are as far apart
    const at = (i: number) => xScale(places[i]);
    const isShown = (i: number) => at(i) > -EDGE && at(i) < width + EDGE;
    let [start, end] = [0, places.length];
    while (start < end && !isShown(start)) {
      start++;
    }
    while (start < end && !isShown(end - 1)) {
      end--;
    }
    const count = end - start;
    this.dates = clockOf(xValues);
    if (count < places.length) {
      this.dates.oneDay = clockOf(xValues.slice(start, end)).oneDay;
    }
    const most = xAxis.ticks || 5;
    const gap = count > most ? Math.abs(at(end - 1) - at(start)) / most + EDGE : 0;
    // Names of a zoomed axis stay on their values while it moves
    const every = view ? 2 ** Math.round(Math.log2(Math.max(1, count / most))) : 0;
    const spread: Array<{ value: DataPoint['x']; x: number }> = [];
    let last = NaN;
    for (let i = start; i < end; i++) {
      const x = at(i);
      if (every ? (i + this.zoomGone) % every === 0 : !(Math.abs(x - last) <= gap)) {
        spread.push({ value: xValues[i], x });
        last = x;
      }
    }
    const named = xAxis.show && xAxis.showLabels;
    // Dates and numbers are only told apart when they are written in full
    const nameRoom = !half && !xAxis.formatLabel ? Infinity : width / spread.length - 4;
    // How far names reach to the right and to the left of their place
    let [right, left] = [0, 0];
    const names = spread.map(({ value, x }) => {
      // The type is that of 0.3, which left out the dates
      const text =
        (named ? xAxis.formatLabel?.(value as number | string) : undefined) ?? this.tickText(value);
      const reach = Math.min(textWidth(text, TICK_FONT_SIZE), nameRoom) / 2;
      // A name at the end of the axis moves in rather than leave the chart
      const drawn = reach * ROUNDED;
      const at = clamp(x, drawn - padding.left, width + padding.right - drawn);
      right = Math.max(right, at + reach - x);
      left = Math.max(left, x + reach - at);
      return { x, at, room: nameRoom, text };
    });
    // The same distance for all
    const xTicks = apart(names, (a, b) => Math.abs(b.x - a.x) > right + left + 4 - EDGE);

    const baseline = yScale(clamp(0, yMin, yMax));
    return { width, height, lines, xScale, yScale, yTicks, yNames, baseline, xTicks };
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
          label(-10, y, scales.yNames[i], leftRoom(this.nameRoom, this.options), 'end');
        }
      });
    }

    if (xAxis.show) {
      axis = axes.appendChild(createGroup(`${prefix}__x-axis`));
      line('axis', 0, height, width, height);
      const { axisX, zoomView: view } = this;
      if (view) {
        // The part that is shown, of the whole axis
        const at = axisX.scale(axisX.ends, width);
        const track = line('axis', at(view[0]), height, at(view[1]), height);
        track.classList.add(`${prefix}__zoom-track`);
        track.style.cssText = `stroke: ${themeColor(this.options.theme)}; stroke-width: 3`;
      }
      for (const { x, at, room, text } of scales.xTicks) {
        if (xAxis.showGrid) {
          line('grid', x, 0, x, height);
        }
        if (xAxis.showLabels) {
          label(at, height + 20, text, room, 'middle');
        }
      }
    }

    axes.append(...axisTitles(xAxis, yAxis, width, height, prefix));
    return [axes];
  }

  /** Puts the part of a line that is shown on screen, in runs without a gap */
  private plotRuns(line: Line, { xScale, yScale, baseline }: LineScales): Spot[][] {
    const runs: Spot[][] = [[]];
    for (const spot of this.zoomView ? nearView(this.zoomView, line) : line) {
      const x = spot ? xScale(spot.x) : NaN;
      const y = spot ? yScale(spot.y) : NaN;
      const base = this.stack ? yScale(spot?.base ?? NaN) : baseline;
      if (!spot || !Number.isFinite(x + y + base)) {
        runs.push([]);
      } else if (this.stack) {
        runs[runs.length - 1].push({ ...spot, x, y, base });
      } else {
        // Moved, not copied: only a stack is asked for its heights later
        spot.x = x;
        spot.y = y;
        runs[runs.length - 1].push(spot);
      }
    }
    return runs.filter((run) => run.length > 0);
  }

  /** The runs to draw of every series. In a stack all are thinned alike, so their edges meet */
  private visibleRuns(scales: LineScales): Spot[][][] {
    const { maxPoints } = this.options;
    const all = scales.lines.map((line) => this.plotRuns(line, scales));
    if (!this.stack || !all.some((runs) => runs.flat().length > maxPoints)) {
      return all.map((runs) => this.reduceRuns(runs, maxPoints));
    }
    const reduced = all.flatMap((runs) => this.reduceRuns(runs, maxPoints / all.length).flat());
    const kept = new Set(reduced.map(({ x }) => x));
    return all.map((runs) => runs.map((run) => run.filter(({ x }) => kept.has(x))));
  }

  /**
   * Thins runs to at most maxPoints in total. The simplification keeps the ends and the points
   * that stand out, and gets coarser until few enough are left.
   */
  private reduceRuns(runs: Spot[][], maxPoints: number): Spot[][] {
    const { simplifyTolerance } = this.options;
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
    const { classPrefix: prefix, interpolation, showPoints, stacked } = this.options;
    const { left, top } = this.getPadding();
    const { width, height, baseline } = scales;
    const allRuns = this.visibleRuns(scales);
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
      const runs = allRuns[seriesIndex];
      const paths = runs.map((run) => linePath(run, interpolation));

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
        const plotted = runs.flat().filter((spot): spot is Plotted => !!spot.datum && inside(spot));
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

      if (this.options.showArea || stacked) {
        const area = runs
          .map((run, i) => {
            if (run.length < 2) {
              return '';
            }
            const down = (path: string, y: number) =>
              `${path} L ${run[run.length - 1].x} ${y} L ${run[0].x} ${y} Z`;
            // Down to the floor on both edges: what lies under only one of them is between them
            const under = () =>
              linePath(
                run.map(({ x, base = baseline }) => ({ x, y: base })),
                interpolation
              );
            return stacked
              ? `${down(paths[i], height)} ${down(under(), height)}`
              : down(paths[i], baseline);
          })
          .join('');
        const path = drawPath('area', area, {
          fill: this.url(`area-${seriesIndex}`),
          stroke: 'none',
          className: `${prefix}__area-fill`,
        });
        if (stacked) {
          path?.setAttribute('fill-rule', 'evenodd');
        }
      }

      // A fixed axis can cut the data: the line ends at the edge of the plot
      const spots = runs.flat();
      const lineCut = !spots.every(inside);
      // The lower side of a stacked fill can be beyond it when the line is not
      const fillCut = lineCut || !spots.every(({ x, y, base = y }) => inside({ x, y: base }));
      if (fillCut && !clip) {
        clip = createClipPath(this.ref('clip'), createRect(0, 0, width, height));
        this.chartArea?.prepend(clip);
      }
      for (const [path, cut] of [
        [plot.line, lineCut],
        [plot.area, fillCut],
      ] as const) {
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
    const nameOf = () => this.nameOf(mark.datum);
    const valueOf = () => this.valueText(mark.datum);
    const element = createCircle(x, y, this.options.pointRadius, {
      fill: this.markColor(datum, color),
      className: `${this.options.classPrefix}__point`,
    });
    const single = this.series.length === 1;
    const { id } = this.series[seriesIndex];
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
      get key() {
        return `${id}, ${xKey(mark.datum.x)}`;
      },
      get x() {
        return mark.datum.x;
      },
      get label() {
        const text = `${nameOf()}: ${valueOf()}`;
        return single ? text : `${seriesOf().name}, ${text}`;
      },
      showTooltip: () => {
        const swatch = this.markColor(mark.datum, color);
        const content = this.tooltipContent(mark.datum, seriesOf(), swatch);
        if (typeof content !== 'string') {
          content.append(...this.tooltipFooter(mark.datum.x));
        }
        this.showTooltip(content, element);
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
    return this.dataTableOf(this.kind(), this.options.xAxis.label, this.stack?.totals);
  }

  // ==========================================================================
  // Stacking
  // ==========================================================================

  private percentText(value: number): string {
    return `${formatNumber(round(value, 1), this.options.locale)}%`;
  }

  /** @internal The value, and in a stack of shares also its share */
  protected override valueText(point: DataPoint): string {
    const text = super.valueText(point);
    const size = this.options.stacked === 'percent' && this.stack?.totals.get(xKey(point.x))?.size;
    return size ? `${text} (${this.percentText((point.y / size) * 100)})` : text;
  }

  /** @internal */
  protected override heightOf(point: DataPoint, index: number): number {
    return this.stack?.lines[index].find((spot) => spot?.datum === point)?.y ?? point.y;
  }

  /** @internal The total of a stack */
  protected override tooltipFooter(x: DataPoint['x']): Node[] {
    const sums = this.stack?.totals.get(xKey(x));
    if (!sums || this.options.tooltip.formatter) {
      return [];
    }
    const row = document.createElement('div');
    const value = document.createElement('strong');
    value.textContent = formatNumber(sums.total, this.options.locale);
    row.append('Total: ', value);
    return [row];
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
    const { zoom } = this.options;
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (zoom && !this.options.zoom) {
      // Nothing would be left to end it with
      this.endZoom();
    } else if (!zoom && this.options.zoom) {
      // Joins its group again, and takes the range
      this.syncLink('');
    }
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.takeData(options.data);
    }
    this.refresh();
  }

  /**
   * Destroy chart and clean up
   */
  override destroy(): void {
    this.plots = [];
    this.stack = undefined;
    super.destroy();
  }
}

export default LineChart;
