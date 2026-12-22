/**
 * CyberCore Charts - Bar Chart
 * SVG bar chart with vertical/horizontal orientation and cyberpunk styling
 */

import { annotationValues } from '../features/annotations';
import { fitLabel, formatNumber, textWidth } from '../utils/format';
import {
  clamp,
  createBandScale,
  createInvertedScale,
  createLinearScale,
  generateTicks,
  niceExtent,
} from '../utils/math';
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
import { tickLabels } from './ticks';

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
  categories: Array<{ key: Category; text: string }>;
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
  padding: { top: 20, right: 20, bottom: 40, left: 50 },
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

const TICK_FONT_SIZE = 11;
/** Room under which a cut category name says nothing, and the room to give it then */
const MIN_NAME = 30;
const NAME_WIDTH = 60;

// ============================================================================
// BarChart Class
// ============================================================================

export class BarChart extends CartesianChart<ResolvedBarOptions> {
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
    const dims = this.validateDimensions(this.options.width, this.options.height, 'BarChart');
    this.options.width = dims.width;
    this.options.height = dims.height;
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
    if (!this.defs) {
      return;
    }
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

    const padding = this.getPadding();
    const chartWidth = Math.max(0, this.options.width - padding.left - padding.right);
    const chartHeight = Math.max(0, this.options.height - padding.top - padding.bottom);
    const scales = this.calculateScales(chartWidth, chartHeight);

    this.renderAxes(chartWidth, chartHeight, scales);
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

  /**
   * Value extent including zero. Stacked bars use per-category positive and
   * negative totals, since they stack in opposite directions.
   */
  private valueExtent(): [number, number] {
    const marked = annotationValues(this.options.annotations);
    let min = Math.min(0, ...marked);
    let max = Math.max(0, ...marked);
    const positive = new Map<Category, number>();
    const negative = new Map<Category, number>();
    const stacked = this.options.groupMode === 'stacked';

    for (const series of this.series) {
      if (series.visible === false) {
        continue;
      }
      for (const point of series.data) {
        if (!hasValue(point)) {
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
    return [min, max];
  }

  private calculateScales(chartWidth: number, chartHeight: number): BarScales {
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
    const categoryLength = vertical ? chartWidth : chartHeight;
    const valueLength = vertical ? chartHeight : chartWidth;
    const keys = [...categories.keys()];
    const band = createBandScale(keys, 0, categoryLength, this.options.groupGap);

    const valueAxis = vertical ? this.options.yAxis : this.options.xAxis;
    const [dataMin, dataMax] = this.valueExtent();
    const [niceMin, niceMax] = niceExtent(dataMin, dataMax, valueAxis.ticks);
    const min = valueAxis.min ?? niceMin;
    const max = valueAxis.max ?? niceMax;
    const valueScale = vertical
      ? createInvertedScale(min, max, 0, valueLength)
      : createLinearScale(min, max, 0, valueLength);

    const step = keys.length > 0 ? categoryLength / keys.length : categoryLength;
    this.frame = {
      width: chartWidth,
      height: chartHeight,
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

    return {
      categories: [...categories].map(([key, x]) => ({ key, text: this.tickText(x) })),
      bandStart: (key) => band.scale(key),
      bandwidth: band.bandwidth,
      step,
      valueScale: (value) => clamp(valueScale(value), 0, valueLength),
      ticks: generateTicks(min, max, valueAxis.ticks).filter(
        (tick) => tick >= min - 1e-9 && tick <= max + 1e-9
      ),
    };
  }

  private renderAxes(chartWidth: number, chartHeight: number, scales: BarScales): void {
    const { classPrefix: prefix, locale, xAxis, yAxis } = this.options;
    const padding = this.getPadding();
    const vertical = this.isVertical();
    const axisGroup = createGroup(`${prefix}__axes`, `translate(${padding.left}, ${padding.top})`);
    axisGroup.setAttribute('aria-hidden', 'true');
    const axis = { stroke: uiColors.axis };
    const grid = { stroke: uiColors.grid, strokeDasharray: '4 4' };
    /** A line across the whole plot */
    const line = (upright: boolean, at: number, style: typeof axis) =>
      upright
        ? createLine(at, 0, at, chartHeight, style)
        : createLine(0, at, chartWidth, at, style);
    /** The name of a place on the left axis, or on the bottom one */
    const label = (onLeft: boolean, at: number, text: string, room: number) =>
      createText(
        onLeft ? -10 : at,
        onLeft ? at : chartHeight + 20,
        fitLabel(text, room, TICK_FONT_SIZE),
        {
          fill: uiColors.text,
          fontSize: TICK_FONT_SIZE,
          textAnchor: onLeft ? 'end' : 'middle',
          className: `${prefix}__tick-label`,
          title: text,
        }
      );

    const valueAxis = vertical ? yAxis : xAxis;
    if (valueAxis.show) {
      const group = axisGroup.appendChild(createGroup(`${prefix}__value-axis`));
      group.appendChild(line(vertical, vertical ? 0 : chartHeight, axis));
      const room = vertical ? padding.left - 12 : chartWidth / scales.ticks.length - 4;
      const texts = tickLabels(scales.ticks, room, locale);
      scales.ticks.forEach((tick, i) => {
        const at = scales.valueScale(tick);
        if (valueAxis.showGrid ?? vertical) {
          group.appendChild(line(!vertical, at, grid));
        }
        if (valueAxis.showLabels) {
          const text = valueAxis.formatLabel?.(tick) ?? texts[i];
          group.appendChild(label(vertical, at, text, vertical ? room : Infinity));
        }
      });
    }

    const categoryAxis = vertical ? xAxis : yAxis;
    if (categoryAxis.show) {
      const group = axisGroup.appendChild(createGroup(`${prefix}__category-axis`));
      const names = scales.categories.map(({ text }) => categoryAxis.formatLabel?.(text) ?? text);
      const { ticks } = categoryAxis;
      let every = ticks ? Math.ceil(names.length / Math.max(1, ticks)) : 1;
      const widest = names.reduce((w, name) => Math.max(w, textWidth(name, TICK_FONT_SIZE)), 0);
      const needed = vertical ? Math.min(widest, NAME_WIDTH) + 4 : TICK_FONT_SIZE;
      if (scales.step * every < Math.min(needed, MIN_NAME)) {
        every = Math.ceil(needed / scales.step);
      }
      const room = vertical ? scales.step * every - 4 : padding.left - 12;
      scales.categories.forEach(({ key }, i) => {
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
    const zero = scales.valueScale(0);
    const total = visible.reduce((sum, s) => sum + s.data.length, 0);
    let order = 0;

    visible.forEach((series, slot) => {
      const seriesIndex = this.series.indexOf(series);
      const seriesColor = this.colorOf(series, seriesIndex);
      const group = createGroup(`${prefix}__series`);
      group.setAttribute('data-series-id', series.id);

      for (const point of series.data) {
        if (!hasValue(point)) {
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

        if (this.options.showValues) {
          barsGroup.appendChild(this.valueLabel(point, x, y, width, height, vertical));
        }
      }
      lit.appendChild(group);
    });

    this.chartArea?.appendChild(barsGroup);
  }

  private valueLabel(
    point: DataPoint,
    x: number,
    y: number,
    width: number,
    height: number,
    vertical: boolean
  ): SVGTextElement {
    const format =
      (this.isVertical() ? this.options.yAxis : this.options.xAxis).formatLabel ??
      ((v: number | string) => formatNumber(Number(v), this.options.locale));
    const text = format(point.y);
    const below = point.y < 0;
    const size = 10;
    const { valuePosition } = this.options;
    const room = vertical ? height : width;
    const needed = (vertical ? size : textWidth(text, size)) + 8;
    // A bar too short for its value has it outside
    const outside = valuePosition === 'outside' || room < needed;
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
    this.addItem({
      element: rect,
      x: point.x,
      label:
        this.series.length === 1 ? `${xLabel}: ${value}` : `${series.name}, ${xLabel}: ${value}`,
      enter: (event) => {
        this.emit('barHover', {
          type: 'barHover',
          target: rect,
          data: { point, series },
          originalEvent: event,
        });
        this.showTooltip(this.tooltipContent(point, series, color), rect);
      },
      leave: () => this.hideTooltip(),
      activate: (event) =>
        this.emit('barClick', {
          type: 'barClick',
          target: rect,
          data: { point, series },
          originalEvent: event,
        }),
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
      this.series = normalizeSeries(options.data);
      this.requestEntryAnimation();
    }
    this.refresh();
  }
}

export default BarChart;
