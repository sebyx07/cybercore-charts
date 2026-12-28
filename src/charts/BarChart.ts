/**
 * CyberCore Charts - Bar Chart
 * SVG bar chart with vertical/horizontal orientation and cyberpunk styling
 */

import { annotationValues } from '../features/annotations';
import { fitLabel, formatNumber, textWidth, widestText } from '../utils/format';
import { clamp, createBandScale, createLinearScale, niceExtent } from '../utils/math';
import {
  createGroup,
  createLine,
  createLinearGradient,
  createRect,
  createText,
} from '../utils/svg';
import { uiColors } from '../utils/theme';

import { axisTitles } from './axes';
import { CartesianChart } from './CartesianChart';
import { timing } from './motion';
import { mergeOptions } from './options';
import { clockOf, hasPlace, hasValue, isPresent, normalizeSeries, xKey } from './series';
import {
  leftLabels,
  leftPadding,
  logExtent,
  logScale,
  logTicks,
  leftRoom,
  ROUNDED,
  TICK_FONT_SIZE,
  tickLabels,
  ticksFor,
  ticksOn,
} from './ticks';

import type { BarChartOptions, DataPoint, DataSeries } from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

type BarDefaults = Required<
  Omit<BarChartOptions, 'data' | 'annotations' | 'syncGroup' | UndefaultedOptionKeys>
>;
type ResolvedBarOptions = BarDefaults & BarChartOptions;

type Category = string | number;

interface BarScales {
  width: number;
  height: number;
  categories: Category[];
  /** Names of the categories, and of the ticks */
  names: string[];
  tickNames: string[];
  /** Start of a category's band */
  bandStart: (key: Category) => number;
  bandwidth: number;
  step: number;
  /** Position of a value, at the end of the axis for one beyond it */
  valueScale: (value: number) => number;
  ticks: number[];
}

const DEFAULT_OPTIONS: BarDefaults = {
  width: 400,
  height: 300,
  padding: { top: 20, right: 20, bottom: 40 },
  theme: 'accent',
  animate: true,
  animation: {
    enabled: true,
    duration: 800,
    delay: 0,
    stagger: 30,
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
  orientation: 'vertical',
  groupMode: 'grouped',
  borderRadius: 2,
  barGap: 0.1,
  groupGap: 0.2,
  xAxis: {
    show: true,
    showGrid: false,
    showLabels: true,
  },
  yAxis: {
    show: true,
    showLabels: true,
  },
  legend: {
    show: true,
    position: 'top',
    align: 'end',
  },
  showValues: false,
  valuePosition: 'outside',
};

/** Room under which a cut category name says nothing, and the room to give it then */
const MIN_NAME = 30;
const NAME_WIDTH = 60;

// ============================================================================
// BarChart Class
// ============================================================================

export class BarChart extends CartesianChart<ResolvedBarOptions> {
  /** @internal */
  protected override readonly bars = true;

  /** Gradients of points with their own colour, by colour */
  private readonly pointFills = new Map<string, string>();

  constructor(container: HTMLElement | string, options: BarChartOptions) {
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
    Object.assign(this.options, this.validateDimensions(width, height, 'BarChart'));
  }

  private isVertical(): boolean {
    return this.options.orientation !== 'horizontal';
  }

  // ==========================================================================
  // Definitions
  // ==========================================================================

  /**
   * Glow filter, scanlines pattern and one fill gradient per series.
   */
  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
    const direction = this.isVertical()
      ? { x1: '0%', y1: '0%', x2: '0%', y2: '100%' }
      : { x1: '100%', y1: '0%', x2: '0%', y2: '0%' };
    const addFill = (name: string, color: string) =>
      this.defs?.appendChild(
        createLinearGradient(
          this.ref(name),
          [
            { offset: '0%', color, opacity: 1 },
            { offset: '100%', color, opacity: 0.7 },
          ],
          direction
        )
      );
    this.pointFills.clear();
    this.series.forEach((series, index) => {
      const seriesColor = this.colorOf(series, index);
      addFill(`bar-${index}`, seriesColor);
      for (const point of series.data) {
        const color = hasValue(point) ? this.markColor(point, seriesColor) : seriesColor;
        if (color !== seriesColor && !this.pointFills.has(color)) {
          const name = `bar-point-${this.pointFills.size}`;
          this.pointFills.set(color, name);
          addFill(name, color);
        }
      }
    });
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
    this.chartArea?.remove();
    this.chartArea = createGroup(`${this.options.classPrefix}__area`);
    this.svg.appendChild(this.chartArea);

    const scales = this.calculateScales();

    this.renderAxes(scales);
    this.renderBars(scales, animate);
    const bars = this.chartArea.lastElementChild;

    if (this.options.legend.show && this.series.length > 1) {
      this.renderLegend(
        this.series.map((series, i) => ({ name: series.name, color: this.colorOf(series, i) })),
        'square'
      );
    }
    this.renderAnnotations(bars);
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.syncLink();
    this.describe('Bar chart');
  }

  /** Whether powers of ten have the same room. Parts of a stack are compared by length: not there */
  private isLog(): boolean {
    const { groupMode, xAxis, yAxis } = this.options;
    return groupMode !== 'stacked' && (this.isVertical() ? yAxis : xAxis).scale === 'log';
  }

  /** Whether a point has a bar */
  private hasBar(point: DataPoint): boolean {
    return hasValue(point) && (point.y > 0 || !this.isLog());
  }

  /**
   * Value extent, including zero where the axis has one. Stacked bars use per-category positive and
   * negative totals, since they stack in opposite directions.
   */
  private valueExtent(): [number, number] {
    const log = this.isLog();
    const marked = annotationValues(this.options.annotations).filter((y) => !log || y > 0);
    const zero = log ? [] : [0];
    let min = Math.min(...zero, ...marked);
    let max = Math.max(...zero, ...marked);
    const positive = new Map<Category, number>();
    const negative = new Map<Category, number>();
    const stacked = this.options.groupMode === 'stacked';

    for (const series of this.series) {
      if (series.visible === false) {
        continue;
      }
      for (const point of series.data) {
        if (!this.hasBar(point)) {
          continue;
        }
        let value = point.y;
        if (stacked) {
          const totals = value >= 0 ? positive : negative;
          const key = xKey(point.x);
          value += totals.get(key) ?? 0;
          totals.set(key, value);
        }
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    // Bars start at the end of a logarithmic axis: below the smallest one, or it had no length
    return [log ? 10 ** (Math.ceil(Math.log10(min)) - 1) : min, max];
  }

  private calculateScales(): BarScales {
    const categories = new Map<Category, DataPoint['x']>();
    for (const series of this.series) {
      for (const point of series.data) {
        if (isPresent(point) && hasPlace(point.x) && !categories.has(xKey(point.x))) {
          categories.set(xKey(point.x), point.x);
        }
      }
    }
    this.xValues = [...categories.values()];
    this.dates = clockOf(this.xValues);

    const vertical = this.isVertical();
    const { xAxis, yAxis } = this.options;
    const [categoryAxis, valueAxis] = vertical ? [xAxis, yAxis] : [yAxis, xAxis];
    const [dataMin, dataMax] = this.valueExtent();
    const log = this.isLog();
    const [niceMin, niceMax] = log
      ? logExtent(dataMin, dataMax, valueAxis)
      : niceExtent(dataMin, dataMax, valueAxis.ticks);
    const min = log ? niceMin : (valueAxis.min ?? niceMin);
    const max = log ? niceMax : (valueAxis.max ?? niceMax);
    const range = Math.abs((valueAxis.max ?? dataMax) - (valueAxis.min ?? dataMin));
    const ticksOf = (count: number) =>
      log ? logTicks(min, max, count) : ticksOn(min, max, count, range || undefined);
    const { right, top, bottom } = this.getPadding();
    const height = Math.max(0, this.options.height - top - bottom);
    let count = ticksFor(vertical ? height : this.options.width, valueAxis.ticks, log);
    let ticks = ticksOf(count);
    const named = categoryAxis.show && categoryAxis.showLabels ? this.xValues : [];
    const names = named.map((x) => {
      const text = this.tickText(x);
      return categoryAxis.formatLabel?.(text) ?? text;
    });
    let tickNames = vertical ? leftLabels(ticks, yAxis, this.options) : [];
    this.nameRoom = leftPadding(vertical ? tickNames : names, this.options);

    const { left } = this.getPadding();
    const width = Math.max(0, this.options.width - left - right);
    const [categoryLength, valueLength] = vertical ? [width, height] : [height, width];
    const keys = [...categories.keys()];
    const band = createBandScale(keys, 0, categoryLength, this.options.groupGap);
    const [start, end] = vertical ? [valueLength, 0] : [0, valueLength];
    const valueScale = (log ? logScale : createLinearScale)(min, max, start, end);

    const step = keys.length > 0 ? categoryLength / keys.length : categoryLength;
    this.frame = {
      width,
      height,
      flipped: !vertical,
      value: valueScale,
      slot: (x) => {
        if (!categories.has(xKey(x))) {
          return null;
        }
        const centre = band.scale(xKey(x)) + band.bandwidth / 2;
        return [centre - step / 2, centre, centre + step / 2];
      },
    };

    if (!vertical && xAxis.show && xAxis.showLabels) {
      const format = (tick: number) => xAxis.formatLabel?.(tick);
      const wide = (i: number) => textWidth(tickNames[i], TICK_FONT_SIZE);
      for (;;) {
        tickNames = tickLabels(ticks, width / ticks.length - 4, this.options.locale, format);
        const places = ticks.map(valueScale);
        const clear = places.every(
          (at, i) => !i || Math.abs(at - places[i - 1]) >= (wide(i) + wide(i - 1)) / 2
        );
        if (clear || count <= 1) {
          break;
        }
        // Fewer ticks until the names do not run into each other
        ticks = ticksOf(--count);
      }
    }
    return {
      width,
      height,
      categories: keys,
      names,
      tickNames,
      bandStart: (key) => band.scale(key),
      bandwidth: band.bandwidth,
      step,
      valueScale: (value) => clamp(valueScale(value), 0, valueLength),
      ticks,
    };
  }

  private renderAxes(scales: BarScales): void {
    const { classPrefix: prefix, xAxis, yAxis } = this.options;
    const { left, top, right } = this.getPadding();
    const { width: chartWidth, height: chartHeight } = scales;
    const vertical = this.isVertical();
    const axisGroup = createGroup(`${prefix}__axes`, `translate(${left}, ${top})`);
    const nameRoom = leftRoom(this.nameRoom, this.options);
    axisGroup.setAttribute('aria-hidden', 'true');
    const axis = { stroke: uiColors.axis };
    const grid = { stroke: uiColors.grid, strokeDasharray: '4 4' };
    /** A line across the whole plot */
    const line = (upright: boolean, at: number, style: typeof axis) =>
      upright
        ? createLine(at, 0, at, chartHeight, style)
        : createLine(0, at, chartWidth, at, style);
    /** The name of a place on the left axis, or on the bottom one */
    const label = (onLeft: boolean, at: number, text: string, room: number) => {
      const fitted = fitLabel(text, room, TICK_FONT_SIZE);
      // One on the bottom axis moves in where the edge of the chart would cut it
      const half = (textWidth(fitted, TICK_FONT_SIZE) * ROUNDED) / 2;
      const x = onLeft ? -10 : clamp(at, half - left, chartWidth + right - half);
      return createText(x, onLeft ? at : chartHeight + 20, fitted, {
        fill: uiColors.text,
        fontSize: TICK_FONT_SIZE,
        textAnchor: onLeft ? 'end' : 'middle',
        className: `${prefix}__tick-label`,
        title: text,
      });
    };

    const valueAxis = vertical ? yAxis : xAxis;
    if (valueAxis.show) {
      const group = axisGroup.appendChild(createGroup(`${prefix}__value-axis`));
      group.appendChild(line(vertical, vertical ? 0 : chartHeight, axis));
      scales.ticks.forEach((tick, i) => {
        const at = scales.valueScale(tick);
        if (valueAxis.showGrid ?? vertical) {
          group.appendChild(line(!vertical, at, grid));
        }
        if (valueAxis.showLabels) {
          group.appendChild(
            label(vertical, at, scales.tickNames[i], vertical ? nameRoom : Infinity)
          );
        }
      });
    }

    const categoryAxis = vertical ? xAxis : yAxis;
    if (categoryAxis.show) {
      const group = axisGroup.appendChild(createGroup(`${prefix}__category-axis`));
      const { names } = scales;
      const { ticks } = categoryAxis;
      let every = ticks ? Math.ceil(names.length / Math.max(1, ticks)) : 1;
      const needed = vertical
        ? Math.min(widestText(names, TICK_FONT_SIZE), NAME_WIDTH) + 4
        : TICK_FONT_SIZE;
      if (scales.step * every < Math.min(needed, MIN_NAME)) {
        every = Math.ceil(needed / scales.step);
      }
      const room = vertical ? scales.step * every - 4 : nameRoom;
      scales.categories.forEach((key, i) => {
        const at = scales.bandStart(key) + scales.bandwidth / 2;
        if (categoryAxis.showGrid) {
          group.appendChild(line(vertical, at, grid));
        }
        if (categoryAxis.showLabels && i % every === 0) {
          group.appendChild(label(!vertical, at, names[i], room));
        }
      });
      group.prepend(line(!vertical, vertical ? chartHeight : 0, axis));
    }

    axisGroup.append(...axisTitles(xAxis, yAxis, chartWidth, chartHeight, prefix));
    this.chartArea?.appendChild(axisGroup);
  }

  private renderBars(scales: BarScales, animate: boolean): void {
    const prefix = this.options.classPrefix;
    const padding = this.getPadding();
    const vertical = this.isVertical();
    const stacked = this.options.groupMode === 'stacked';
    const barsGroup = createGroup(`${prefix}__bars`, `translate(${padding.left}, ${padding.top})`);
    // One glow for all bars: none of them is lit by its neighbour's
    const lit = barsGroup.appendChild(createGroup());
    this.applyGlow(lit);

    const visible = this.series.filter((series) => series.visible !== false);
    const barGap = scales.bandwidth * this.options.barGap;
    const barThickness = stacked
      ? scales.bandwidth
      : (scales.bandwidth - barGap) / Math.max(1, visible.length);
    const positive = new Map<Category, number>();
    const negative = new Map<Category, number>();
    /** How far from zero the values on a stack reach so far */
    const written = new Map<string, number>();
    const zero = scales.valueScale(0);
    const total = visible.reduce((sum, s) => sum + s.data.length, 0);
    let order = 0;

    visible.forEach((series, slot) => {
      const seriesIndex = this.series.indexOf(series);
      const seriesColor = this.colorOf(series, seriesIndex);
      const group = createGroup(`${prefix}__series`);
      group.setAttribute('data-series-id', series.id);

      for (const point of series.data) {
        if (!this.hasBar(point)) {
          continue;
        }
        const key = xKey(point.x);
        const totals = point.y >= 0 ? positive : negative;
        const base = stacked ? (totals.get(key) ?? 0) : 0;
        if (stacked) {
          totals.set(key, base + point.y);
        }
        const from = scales.valueScale(base);
        const to = scales.valueScale(base + point.y);
        const offset = scales.bandStart(key) + (stacked ? 0 : barGap / 2 + slot * barThickness);
        const valueStart = Math.min(from, to);
        const length = Math.abs(to - from);
        const [x, y, width, height] = vertical
          ? [offset, valueStart, barThickness, length]
          : [valueStart, offset, length, barThickness];

        const color = this.markColor(point, seriesColor);
        const rect = createRect(x, y, width, height, {
          fill: this.url(this.pointFills.get(color) ?? `bar-${seriesIndex}`),
          rx: this.options.borderRadius,
          ry: this.options.borderRadius,
          className: `${prefix}__bar`,
        });
        this.addBarItem(rect, point, series, color);
        if (animate) {
          this.animateBar(
            rect,
            vertical,
            zero,
            { y, height, width },
            this.staggerDelay(order, total)
          );
        }
        group.appendChild(rect);
        order++;

        const end = Math.abs(to - zero);
        const side = `${point.y < 0} ${key}`;
        // On a stack, the value of a bar that is too short would run into the one before it
        if (this.options.showValues && !(stacked && end < (written.get(side) ?? 0))) {
          const label = this.valueLabel(point, x, y, width, height, vertical, padding.left);
          if (label) {
            barsGroup.appendChild(label);
            written.set(side, end + (vertical ? 10 : textWidth(label.textContent ?? '', 10)));
          }
        }
      }
      lit.appendChild(group);
    });

    this.chartArea?.appendChild(barsGroup);
  }

  /** The value on its bar or beside it; null when there is room for it in neither place */
  private valueLabel(
    point: DataPoint,
    x: number,
    y: number,
    width: number,
    height: number,
    vertical: boolean,
    left: number
  ): SVGTextElement | null {
    const { xAxis, yAxis, locale } = this.options;
    const text = (vertical ? yAxis : xAxis).formatLabel?.(point.y) ?? formatNumber(point.y, locale);
    const below = point.y < 0;
    const size = 10;
    const { valuePosition } = this.options;
    const room = vertical ? height : width;
    const needed = (vertical ? size : textWidth(text, size)) + 8;
    // Beside a horizontal bar, up to the edge of the chart or the names on the axis
    const free = vertical ? needed : below ? x : this.options.width - left - x - width;
    if (room < needed && free < needed) {
      return null;
    }
    // A bar too short for its value has it outside, one that leaves no room there has it inside
    const outside = room < needed || (valuePosition === 'outside' && free >= needed);
    // From the end of the bar, further out or back into it
    let shift = vertical ? (below ? 10 : 6) : 5;
    if (!outside) {
      shift = -(valuePosition === 'center' ? room : needed) / 2;
    }
    const direction = below === vertical ? 1 : -1;
    const at = (vertical ? y : x) + (direction > 0 ? room : 0) + direction * shift;
    const label = createText(vertical ? x + width / 2 : at, vertical ? at : y + height / 2, text, {
      fill: outside ? uiColors.text : uiColors.background,
      fontSize: size,
      textAnchor: vertical || !outside ? 'middle' : below ? 'end' : 'start',
    });
    label.setAttribute('aria-hidden', 'true');
    return label;
  }

  private addBarItem(
    rect: SVGRectElement,
    point: DataPoint,
    series: DataSeries,
    color: string
  ): void {
    const xLabel = this.nameOf(point);
    const value = formatNumber(point.y, this.options.locale);
    const emit = (type: 'barHover' | 'barClick', originalEvent?: MouseEvent) =>
      this.emit(type, { type, target: rect, data: { point, series }, originalEvent });
    this.addItem({
      element: rect,
      key: `${series.id}, ${xKey(point.x)}`,
      x: point.x,
      label:
        this.series.length === 1 ? `${xLabel}: ${value}` : `${series.name}, ${xLabel}: ${value}`,
      enter: (event) => {
        emit('barHover', event);
        this.showTooltip(this.tooltipContent(point, series, color), rect);
      },
      leave: () => this.hideTooltip(),
      activate: (event) => emit('barClick', event),
    });
  }

  /** Grows a bar out of the zero line */
  private animateBar(
    rect: SVGRectElement,
    vertical: boolean,
    zero: number,
    final: { y: number; height: number; width: number },
    delay: number
  ): void {
    const pace = timing(this.options.animation);
    if (vertical) {
      rect.setAttribute('height', '0');
      rect.setAttribute('y', String(zero));
      rect.style.transition = `height ${pace}, y ${pace}`;
    } else {
      rect.setAttribute('width', '0');
      rect.style.transition = `width ${pace}, x ${pace}`;
    }
    rect.style.transitionDelay = `${delay}ms`;
    this.nextFrame(() => {
      if (vertical) {
        rect.setAttribute('height', String(final.height));
        rect.setAttribute('y', String(final.y));
      } else {
        rect.setAttribute('width', String(final.width));
      }
    });
  }

  protected override getTableData(): ChartDataTable {
    const { xAxis, yAxis } = this.options;
    return this.dataTableOf('Bar chart', (this.isVertical() ? xAxis : yAxis).label);
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update the chart with new data
   * @param data - New data points or series to display
   */
  update(data: DataPoint[] | DataSeries[]): void {
    this.options.data = data;
    this.series = normalizeSeries(data);
    this.requestEntryAnimation();
    this.rebuildDefinitions();
    this.render();
  }

  /**
   * Update chart configuration options. Data, theme, size, orientation and
   * effects may all change.
   * @param options - Partial options object to merge with existing options
   */
  setOptions(options: Partial<BarChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.takeData(options.data);
    }
    this.refresh();
  }
}

export default BarChart;
