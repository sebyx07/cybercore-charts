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
  normalizeSeries,
  samePoints,
  seriesPaint,
  seriesSummary,
  seriesTable,
  xKey,
} from './series';

import type { ChartItem } from './BaseChart';
import type { LabelSpot, PlotFrame } from '../features/annotations';
import type { Totals } from '../features/stack';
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
  stacked?: boolean | 'percent';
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
  /** @internal */
  protected series: DataSeries[] = [];

  /** @internal Plot geometry of the current render */
  protected frame: PlotFrame | null = null;

  /** @internal Distinct x values of the current render */
  protected xValues: Array<DataPoint['x']> = [];

  /** @internal Whether the marks are bars: sets the tooltip swatch and the cursor's shape */
  protected readonly bars: boolean = false;

  /** @internal Time shown with the dates of the current render, when several share a day */
  protected dates: ReturnType<typeof clockOf> = { clock: 0, oneDay: false };

  /** @internal Left padding that the names need; set it before the first getPadding() of a render */
  protected nameRoom = 0;

  private linkedX: DataPoint['x'] | null = null;
  private cursor: SVGGElement[] = [];
  private group: string | undefined;
  private leaveGroup: (() => void) | undefined;

  /** @internal Takes data. The same points again, as a React parent passes them, play no entry */
  protected takeData(data: DataPoint[] | DataSeries[]): void {
    const series = normalizeSeries(data);
    if (!samePoints(series, this.series)) {
      this.requestEntryAnimation();
    }
    this.series = series;
  }

  /** @internal */
  protected colorOf(series: DataSeries, index: number): string {
    return seriesPaint(series, index, this.series.length, this.options.theme ?? 'accent');
  }

  /** The padding, and the room of names and of a legend that do not fit into it */
  protected override getPadding(): ChartPadding {
    const padding = super.getPadding();
    padding.left = Math.max(padding.left, this.nameRoom);
    const { legend, yAxis, annotations, stacked } = this.options;
    if (legend?.show && this.series.length > 1) {
      if (legend.position === 'top') {
        // The title of the axis goes under the legend, and so do marks at the top of the plot,
        // where the shares of a stack end
        const marks = annotations?.length || stacked === 'percent';
        padding.top += yAxis?.show && yAxis.label ? LEGEND_ROW : marks ? MARK : 0;
      }
      const names = this.series.map((series) => series.name);
      const inset = legendInset(names, legend, this.options);
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        padding[side] += inset[side];
      }
    }
    return padding;
  }

  /** @internal Colour of a mark: the point's own, else its series' */
  protected markColor(point: DataPoint, seriesColor: string): string {
    return point.color ? safeColor(point.color, seriesColor) : seriesColor;
  }

  /** @internal Name of a point: its own label or its x value */
  protected nameOf(point: DataPoint): string {
    return point.label || formatX(point.x, this.options.locale, this.dates.clock);
  }

  /** @internal Text of an x value on the axis. Dates that share a day read as times */
  protected tickText(x: DataPoint['x']): string {
    const { clock, oneDay } = this.dates;
    const { locale } = this.options;
    return clock && x instanceof Date
      ? dateText(x, locale, clock, oneDay ? 'time' : 'day')
      : formatX(x, locale);
  }

  /**
   * @internal
   * @param totals - Sums for a last column, by the key of the x value
   */
  protected dataTableOf(name: string, xLabel?: string, totals?: Totals): ChartDataTable {
    const { ariaLabel, locale } = this.options;
    return seriesTable(
      this.series,
      ariaLabel || name,
      (point) => this.nameOf(point),
      locale,
      xLabel,
      totals
    );
  }

  /** @internal Text of a point's value */
  protected valueText(point: DataPoint): string {
    return formatNumber(point.y, this.options.locale);
  }

  /** @internal Where a point of the series at an index is on the value axis */
  protected heightOf(point: DataPoint, _index: number): number {
    return point.y;
  }

  /** @internal What a tooltip says about all the series at an x value, under the points there */
  protected tooltipFooter(_x: DataPoint['x']): Node[] {
    return [];
  }

  /** @internal */
  protected tooltipContent(
    point: DataPoint,
    series: DataSeries,
    color: string
  ): string | HTMLElement {
    const { tooltip } = this.options;
    return tooltip?.formatter
      ? tooltip.formatter(point, series)
      : dataPointContent(
          series.name,
          color,
          this.nameOf(point),
          this.valueText(point),
          this.bars ? 'square' : 'circle'
        );
  }

  // ==========================================================================
  // Annotations
  // ==========================================================================

  /** @internal Draws the annotations around the data, bands before it; call after renderLegend() */
  protected renderAnnotations(first: Element | null, last = first): void {
    const layers = this.annotationLayers(this.options.annotations, 'annotation');
    if (first && last) {
      first.before(...layers.slice(0, 1));
      last.after(...layers.slice(1));
    } else {
      this.chartArea?.append(...layers);
    }
  }

  /** @internal Two layers over the current frame, one behind the data and one above it; none without marks */
  protected annotationLayers(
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

  /** @internal */
  protected describe(name: string, extra = ''): void {
    const { annotations, locale } = this.options;
    this.updateAccessibility(
      name,
      seriesSummary(this.series, locale),
      extra + (annotations?.length ? annotationSummary(annotations, locale) : '')
    );
  }

  // ==========================================================================
  // Linked Charts
  // ==========================================================================

  protected override createRoot(className: string, width: number, height: number): SVGSVGElement {
    const svg = super.createRoot(className, width, height);
    svg.addEventListener('mousemove', (event) => this.pointAt(event));
    // The pointer left; a mark with the focus is still active
    svg.addEventListener('mouseleave', () => this.activeItemChanged(this.activeItem));
    return svg;
  }

  /** @internal */
  protected override activeItemChanged(item: ChartItem | null): void {
    this.share(item?.x ?? null);
  }

  private share(x: DataPoint['x'] | null): void {
    if (this.group) {
      shareX(this.group, x);
    }
  }

  /** @internal Follows `syncGroup` and puts the cursor back after a render */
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

  /** @internal Position of the pointer along the axis of the x values, in plot coordinates */
  protected positionOf(event: MouseEvent): number {
    // The SVG may be shown at another size than it is drawn
    const rect = this.getSVG().getBoundingClientRect();
    const { left, top } = this.getPadding();
    return this.frame?.flipped
      ? ((event.clientY - rect.top) / rect.height) * (this.options.height ?? 0) - top
      : ((event.clientX - rect.left) / rect.width) * (this.options.width ?? 0) - left;
  }

  /** Between marks, the pointer picks the nearest x value */
  private pointAt(event: MouseEvent): void {
    const { frame, linkedX } = this;
    if (!this.group || this.activeItem || !frame || !this.xValues.length) {
      return;
    }
    const position = this.positionOf(event);
    const end = frame.flipped ? frame.height : frame.width;
    const distance = (x: DataPoint['x']) => {
      const [, centre = NaN] = frame.slot(x) ?? [];
      // A fixed axis leaves some values out
      return centre > -1 && centre < end + 1 ? Math.abs(centre - position) : Infinity;
    };
    const nearest = this.xValues.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    if (distance(nearest) < Infinity && (linkedX === null || xKey(nearest) !== xKey(linkedX))) {
      this.share(nearest);
    }
  }

  /**
   * Shows the cursor and the values at `x`, or hides them for null. Called for
   * every chart of the `syncGroup`.
   * @internal
   */
  showLinkedX(x: DataPoint['x'] | null): void {
    const { bars } = this;
    const marks: ChartAnnotation[] = [];
    const values = document.createElement('div');
    if (x !== null) {
      const color = uiColors.text;
      marks.push(bars ? { type: 'band', x: [x, x], color } : { type: 'line', x, color });
      this.series.forEach((series, index) => {
        const isAt = (p: DataPoint) => isPresent(p) && xKey(p.x) === xKey(x);
        // Of two at one x value, a stack counts with the last
        const point = this.options.stacked
          ? series.data.filter(isAt).pop()
          : series.data.find(isAt);
        if (series.visible !== false && hasValue(point)) {
          const color = this.markColor(point, this.colorOf(series, index));
          values.append(this.tooltipContent(point, series, color));
          if (!bars) {
            marks.push({ type: 'point', x, y: this.heightOf(point, index), color });
          }
        }
      });
      if (values.firstChild) {
        values.append(...this.tooltipFooter(x));
      }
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
