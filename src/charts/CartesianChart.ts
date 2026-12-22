/**
 * CyberCore Charts - Cartesian Chart
 * What the line and bar charts share on top of BaseChart: series colours,
 * tooltip content, annotations and the cursor of a `syncGroup`.
 */

import { annotationSummary, drawAnnotations, MARK } from '../features/annotations';
import { joinGroup, shareX } from '../features/sync';
import { dateText, formatNumber, textWidth } from '../utils/format';
import { safeColor, uiColors } from '../utils/theme';
import { dataPointContent } from '../utils/Tooltip';

import { BaseChart } from './BaseChart';
import { LEGEND_FONT_SIZE, LEGEND_ICON, LEGEND_ROW, legendInset } from './legend';
import type { clockOf } from './series';
import {
  formatX,
  hasValue,
  isPresent,
  seriesPaint,
  seriesSummary,
  seriesTable,
  xKey,
} from './series';
import { leftPadding, NAME_GAP, tickLabels } from './ticks';

import type { ChartItem } from './BaseChart';
import type { LabelSpot, PlotFrame } from '../features/annotations';
import type {
  AxisConfig,
  BaseChartOptions,
  ChartAnnotation,
  ChartPadding,
  DataPoint,
  DataSeries,
  LegendConfig,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';

interface CartesianOptions extends BaseChartOptions {
  annotations?: ChartAnnotation[];
  syncGroup?: string;
  legend?: LegendConfig;
  xAxis?: AxisConfig;
  yAxis?: AxisConfig;
}

/**
 * Base class of LineChart and BarChart
 */
export abstract class CartesianChart<TOptions extends CartesianOptions> extends BaseChart<
  TOptions,
  DataPoint[] | DataSeries[]
> {
  protected series: DataSeries[] = [];

  /** Plot geometry of the current render */
  protected frame: PlotFrame | null = null;

  /** Distinct x values of the current render */
  protected xValues: Array<DataPoint['x']> = [];

  /** Whether the marks are bars: sets the tooltip swatch and the cursor's shape */
  protected readonly bars: boolean = false;

  /** Time shown with the dates of the current render, when several share a day */
  protected dates: ReturnType<typeof clockOf> = { clock: 0, oneDay: false };

  /** Left padding that the names on the axis need */
  protected nameRoom = 0;

  private linkedX: DataPoint['x'] | null = null;
  private cursor: SVGGElement[] = [];
  private group: string | undefined;
  private leaveGroup: (() => void) | undefined;

  protected colorOf(series: DataSeries, index: number): string {
    return seriesPaint(series, index, this.series.length, this.options.theme ?? 'accent');
  }

  /** Makes room for the names left of the plot; call before the first getPadding() of a render */
  protected fitNames(axis: AxisConfig, names: string[]): string[] {
    this.nameRoom = leftPadding(axis, names, this.options);
    return names;
  }

  /** Texts of the value ticks; `room` when they are not left of the plot */
  protected tickTexts(
    axis: AxisConfig,
    ticks: number[],
    room = super.getPadding().left - NAME_GAP
  ): string[] {
    return tickLabels(ticks, room, this.options.locale, (tick) => axis.formatLabel?.(tick));
  }

  /** The padding, and the room of names and of a legend that do not fit into it */
  protected override getPadding(): ChartPadding {
    const padding = super.getPadding();
    padding.left = Math.max(padding.left, this.nameRoom);
    const { legend, yAxis, annotations } = this.options;
    if (legend?.show && this.series.length > 1) {
      if (legend.position === 'top') {
        // The title of the axis goes under the legend, and so do marks at the top of the plot
        padding.top += yAxis?.show && yAxis.label ? LEGEND_ROW : annotations?.length ? MARK : 0;
      }
      const names = this.series.map((series) => series.name);
      const inset = legendInset(names, legend, this.options);
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        padding[side] += inset[side];
      }
    }
    return padding;
  }

  /** Colour of a mark: the point's own, else its series' */
  protected markColor(point: DataPoint, seriesColor: string): string {
    return point.color ? safeColor(point.color, seriesColor) : seriesColor;
  }

  /** Name of a point: its own label or its x value */
  protected nameOf(point: DataPoint): string {
    return point.label || formatX(point.x, this.options.locale, this.dates.clock);
  }

  /** Text of an x value on the axis. Dates that share a day read as times */
  protected tickText(x: DataPoint['x']): string {
    const { clock, oneDay } = this.dates;
    const { locale } = this.options;
    return clock && x instanceof Date
      ? dateText(x, locale, clock, oneDay ? 'time' : 'day')
      : formatX(x, locale);
  }

  protected dataTableOf(name: string, xLabel?: string): ChartDataTable {
    const { ariaLabel, locale } = this.options;
    return seriesTable(
      this.series,
      ariaLabel || name,
      (point) => this.nameOf(point),
      locale,
      xLabel
    );
  }

  protected tooltipContent(
    point: DataPoint,
    series: DataSeries,
    color: string
  ): string | HTMLElement {
    const { tooltip, locale } = this.options;
    return tooltip?.formatter
      ? tooltip.formatter(point, series)
      : dataPointContent(
          series.name,
          color,
          this.nameOf(point),
          formatNumber(point.y, locale),
          this.bars ? 'square' : 'circle'
        );
  }

  // ==========================================================================
  // Annotations
  // ==========================================================================

  /** Draws the annotations around the data, bands before it; call after renderLegend() */
  protected renderAnnotations(first: Element | null, last = first): void {
    const layers = this.annotationLayers(this.options.annotations, 'annotation');
    if (first && last) {
      first.before(...layers.slice(0, 1));
      last.after(...layers.slice(1));
    } else {
      this.chartArea?.append(...layers);
    }
  }

  /** Two layers over the current frame, one behind the data and one above it; none without marks */
  private annotationLayers(
    annotations: ChartAnnotation[] | undefined,
    element: string
  ): SVGGElement[] {
    const { left, top } = this.getPadding();
    return annotations?.length && this.frame
      ? drawAnnotations(
          annotations,
          this.frame,
          `${this.classPrefix()}__${element}`,
          `translate(${left}, ${top})`,
          this.legendSpots(left, top)
        )
      : [];
  }

  /** Where the legend's names are, in plot coordinates */
  private legendSpots(left: number, top: number): LabelSpot[] {
    const names = this.chartArea?.getElementsByClassName(`${this.classPrefix()}__legend-text`);
    return Array.from(names ?? [], (name) => {
      // The icon sits left of the name
      const width = LEGEND_ICON + textWidth(name.lastChild?.textContent ?? '', LEGEND_FONT_SIZE);
      const start = Number(name.getAttribute('x')) - LEGEND_ICON - left;
      return [start + width / 2, Number(name.getAttribute('y')) - top, width];
    });
  }

  protected describe(name: string): void {
    const { annotations, locale } = this.options;
    this.updateAccessibility(
      name,
      seriesSummary(this.series, locale),
      annotations?.length ? annotationSummary(annotations, locale) : ''
    );
  }

  // ==========================================================================
  // Linked Charts
  // ==========================================================================

  protected override createRoot(className: string, width: number, height: number): SVGSVGElement {
    const svg = super.createRoot(className, width, height);
    svg.addEventListener('mousemove', (event) => this.pointAt(event, svg));
    svg.addEventListener('mouseleave', () => this.share(null));
    return svg;
  }

  protected override activeItemChanged(item: ChartItem | null): void {
    this.share(item?.x ?? null);
  }

  private share(x: DataPoint['x'] | null): void {
    if (this.group) {
      shareX(this.group, x);
    }
  }

  /** Follows `syncGroup` and puts the cursor back after a render */
  protected syncLink(group = this.options.syncGroup): void {
    if (this.linkedX !== null) {
      if (group === this.group) {
        this.showLinkedX(this.linkedX);
      } else {
        this.share(null);
      }
    }
    if (group !== this.group) {
      this.leaveGroup?.();
      this.leaveGroup = group ? joinGroup(group, this) : undefined;
      this.group = group;
    }
  }

  /** Between marks, the pointer picks the nearest x value */
  private pointAt(event: MouseEvent, svg: SVGSVGElement): void {
    const { frame, linkedX } = this;
    if (!this.group || this.activeItem || !frame || !this.xValues.length) {
      return;
    }
    // The SVG may be shown at another size than it is drawn
    const rect = svg.getBoundingClientRect();
    const { left, top } = this.getPadding();
    const position = frame.flipped
      ? ((event.clientY - rect.top) / rect.height) * (this.options.height ?? 0) - top
      : ((event.clientX - rect.left) / rect.width) * (this.options.width ?? 0) - left;
    const distance = (x: DataPoint['x']) => Math.abs((frame.slot(x)?.[1] ?? Infinity) - position);
    const nearest = this.xValues.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    if (linkedX === null || xKey(nearest) !== xKey(linkedX)) {
      this.share(nearest);
    }
  }

  /**
   * Shows the cursor and the values at `x`, or hides them for null. Called for
   * every chart of the `syncGroup`.
   */
  showLinkedX(x: DataPoint['x'] | null): void {
    const { bars } = this;
    const marks: ChartAnnotation[] = [];
    const values = document.createElement('div');
    if (x !== null) {
      const color = uiColors.text;
      marks.push(bars ? { type: 'band', x: [x, x], color } : { type: 'line', x, color });
      this.series.forEach((series, index) => {
        const point = series.data.find((p) => isPresent(p) && xKey(p.x) === xKey(x));
        if (series.visible !== false && hasValue(point)) {
          const color = this.markColor(point, this.colorOf(series, index));
          values.append(this.tooltipContent(point, series, color));
          if (!bars) {
            marks.push({ type: 'point', x, y: point.y, color });
          }
        }
      });
    }
    this.linkedX = x;
    this.cursor.forEach((layer) => layer.remove());
    this.cursor = this.annotationLayers(marks, 'cursor');
    this.chartArea?.append(...this.cursor);

    // The mark under the pointer has its own tooltip
    if (!this.activeItem) {
      const anchor = this.cursor[bars ? 0 : 1];
      if (anchor?.firstChild && values.firstChild) {
        this.showTooltip(values, anchor);
      } else {
        this.hideTooltip();
      }
    }
  }

  override destroy(): void {
    this.syncLink('');
    this.series = [];
    super.destroy();
  }
}
