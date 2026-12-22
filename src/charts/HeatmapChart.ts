/**
 * CyberCore Charts - Heatmap Chart
 * SVG matrix and calendar heatmap with sequential and diverging colour scales
 */

import { LEGEND } from '../constants';
import { cyberColors, getThemeColor, hexToRGB, mixColors } from '../utils/colors';
import { fitLabel, formatDate, formatNumber, textWidth } from '../utils/format';
import { clamp, round } from '../utils/math';
import {
  createGlowFilter,
  createGroup,
  createLine,
  createPath,
  createRect,
  createSVGElement,
  createText,
} from '../utils/svg';
import { prefersHighContrast, themeColor, uiColors } from '../utils/theme';
import { coloredContent, dataPointContent } from '../utils/Tooltip';

import { BaseChart } from './BaseChart';
import { mergeOptions } from './options';
import { formatX, isPresent, xKey } from './series';

import type {
  AxisConfig,
  BoundingBox,
  ChartTheme,
  HeatmapCell,
  HeatmapChartOptions,
  HeatmapDay,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

type HeatmapDefaults = Required<
  Omit<
    HeatmapChartOptions,
    | 'data'
    | 'padding'
    | 'layout'
    | 'min'
    | 'max'
    | 'midpoint'
    | 'negativeTheme'
    | 'levels'
    | 'formatValue'
    | 'from'
    | 'to'
    | UndefaultedOptionKeys
  >
>;
type ResolvedHeatmapOptions = HeatmapDefaults & HeatmapChartOptions;

/** A cell that has a value */
interface FilledCell {
  datum: HeatmapCell | HeatmapDay;
  value: number;
  /** Column name, or the date of a calendar day */
  column: string;
  /** Row name, empty in a calendar */
  row: string;
  label: string;
}

/**
 * The grid, before it has a size. A slot is `column * rows + row`; slots outside
 * `first` to `end` do not exist (days before and after a calendar's range).
 */
interface HeatmapGrid {
  calendar: boolean;
  columns: number;
  rows: number;
  first: number;
  end: number;
  cells: Map<number, FilledCell>;
  columnLabels: string[];
  rowLabels: string[];
  /** Day number of slot 0 of a calendar */
  startDay: number;
}

/** Where the slots go. A calendar wraps after `perBand` columns */
interface GridGeometry {
  x: number;
  y: number;
  pitchX: number;
  pitchY: number;
  width: number;
  height: number;
  perBand: number;
  bandHeight: number;
}

/** Colour position of a value: 0 to 1, or -1 to 1 around the midpoint when diverging */
interface ColorScale {
  low: number;
  high: number;
  steps: number;
  position(value: number): number;
}

/** A colour built from the page's tokens, and the same one from the built-in palette */
interface Paint {
  live: string;
  fixed: string;
}

const DEFAULT_OPTIONS: HeatmapDefaults = {
  width: 400,
  height: 300,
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
  scale: 'sequential',
  showValues: false,
  cellGap: 2,
  cellRadius: 2,
  weekStart: 0,
  xAxis: { show: true, showLabels: true },
  yAxis: { show: true, showLabels: true },
  legend: {
    show: true,
    position: 'top',
    align: 'end',
  },
};

const DAY = 86_400_000;
/** Longest calendar drawn, about 54 years; older days are dropped */
const MAX_DAYS = 20_000;
/** Above this many slots a missing cell is smaller than a pixel: one shape stands for all */
const MAX_SLOTS = 20_000;
/** Above this many cells the grid fades in as one, not cell by cell */
const MAX_STAGGERED = 800;
/** Widest table that is still a table to a screen reader; wider grids are listed cell by cell */
const MAX_TABLE_COLUMNS = 50;

const FONT_SIZE = 11;
const VALUE_FONT_SIZE = 12;
const MIN_VALUE_FONT_SIZE = 8;
const EDGE = 12;
const LABEL_GAP = 8;
const LEGEND_SPACE = 28;
const LEGEND_BAR_WIDTH = 96;
const LEGEND_SWATCH = 10;
const MONTH_LABEL_SPACE = 18;
const NO_DATA = 'No data';

/** Column and row step of each arrow key */
const ARROWS: Partial<Record<string, [column: number, row: number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};

/** Share of the hue in the lowest colour, so that a low value still differs from the page */
const LOWEST_SHARE = 14;
/** Share of chrome in the neutral midpoint of a diverging scale */
const NEUTRAL_SHARE = 18;
/** Position from which a cell glows */
const HOT = 0.85;
/** Keeps the blurred colours and dims them: a soft halo */
const BLOOM_MATRIX = '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.8 0';

// ============================================================================
// Colour
// ============================================================================

/**
 * Whether the browser resolves `color-mix()` and relative colours. Checked up front: a
 * declaration that holds a `var()` is never dropped at parse time, so a browser without them
 * would paint the cell black instead of falling back.
 */
function supportsLiveColor(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('color', 'color(from color-mix(in srgb, red, blue) xyz-d65 x y z)')
  );
}

/** `share` percent of a colour in another one */
function mixPaint(color: Paint, share: number, base: Paint): Paint {
  return {
    live: `color-mix(in srgb, ${color.live} ${share}%, ${base.live})`,
    fixed: mixColors(base.fixed, color.fixed, share / 100),
  };
}

/** WCAG relative luminance above which black text has more contrast than white */
const BLACK_TEXT_LUMINANCE = 0.179;

function luminance(hex: string): number {
  const { r, g, b } = hexToRGB(hex);
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/**
 * Black or white, whichever reads better on `surface` (4.5:1 or more on any colour). The live
 * form makes the browser decide from the colour it resolved: `y` is the relative luminance, and
 * the factor pushes all three channels past black or past white.
 */
function readableOn(surface: Paint): Paint {
  const channel = `calc((${BLACK_TEXT_LUMINANCE} - y) * 1000)`;
  return {
    live: `color(from ${surface.live} xyz-d65 ${channel} ${channel} ${channel})`,
    fixed: luminance(surface.fixed) > BLACK_TEXT_LUMINANCE ? '#000000' : '#ffffff',
  };
}

// ============================================================================
// Dates
// ============================================================================

/** Whole days since 1970 of a local calendar day; free of daylight saving jumps */
function dayNumber(date: Date): number {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
}

/** Local midnight of a day number */
function dayDate(day: number): Date {
  const utc = new Date(day * DAY);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

/** Column of the week a day falls in: 1970-01-01 was a Thursday */
function weekday(day: number, weekStart: number): number {
  return (((day + 4 - weekStart) % 7) + 7) % 7;
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function isCategory(value: unknown): value is HeatmapCell['x'] {
  return typeof value === 'string' || Number.isFinite(value) || isValidDate(value);
}

/** Distinct rows or columns: numbers and dates sorted, names in order of appearance */
function categories(values: Array<HeatmapCell['x']>): Array<HeatmapCell['x']> {
  const distinct = [...new Map(values.map((value) => [xKey(value), value])).values()];
  return distinct.some((value) => typeof value === 'string')
    ? distinct
    : distinct.sort((a, b) => Number(a) - Number(b));
}

/** Every how many labels one is drawn, so that neighbours never touch */
function labelInterval(size: number, pitch: number): number {
  return Math.max(1, Math.ceil(size / pitch));
}

// ============================================================================
// HeatmapChart Class
// ============================================================================

export class HeatmapChart extends BaseChart<ResolvedHeatmapOptions, HeatmapCell[] | HeatmapDay[]> {
  private grid: HeatmapGrid;
  /** Mark index per slot, for arrow keys */
  private itemOfSlot = new Map<number, number>();
  private slotOfItem: number[] = [];
  private reticle: SVGPathElement | null = null;

  constructor(container: HTMLElement | string, options: HeatmapChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 400, height: 300 });
    this.applyDimensions();
    this.grid = this.buildGrid();
    const prefix = this.options.classPrefix;
    this.createRoot(`${prefix} ${prefix}--heatmap`, this.options.width, this.options.height);
    this.createDefinitions();
    this.render();
    this.syncResponsive();
  }

  // ==========================================================================
  // Options
  // ==========================================================================

  private applyDimensions(): void {
    const dims = this.validateDimensions(this.options.width, this.options.height, 'HeatmapChart');
    this.options.width = dims.width;
    this.options.height = dims.height;
  }

  private formatValue(value: number): string {
    return this.options.formatValue?.(value) ?? formatNumber(value, this.options.locale);
  }

  // ==========================================================================
  // Data
  // ==========================================================================

  private buildGrid(): HeatmapGrid {
    const data = (this.options.data ?? []).filter(isPresent);
    const calendar =
      this.options.layout === undefined
        ? data.some((datum) => 'date' in datum)
        : this.options.layout === 'calendar';
    return calendar
      ? this.buildCalendar(data.filter((d): d is HeatmapDay => 'date' in d && isValidDate(d.date)))
      : this.buildMatrix(
          data.filter((d): d is HeatmapCell => 'x' in d && isCategory(d.x) && isCategory(d.y))
        );
  }

  private buildMatrix(data: HeatmapCell[]): HeatmapGrid {
    const { locale, xAxis, yAxis } = this.options;
    const xs = categories(data.map((cell) => cell.x));
    const ys = categories(data.map((cell) => cell.y));
    const columnOf = new Map(xs.map((x, index) => [xKey(x), index]));
    const rowOf = new Map(ys.map((y, index) => [xKey(y), index]));
    const name = (value: HeatmapCell['x'], axis: AxisConfig) => {
      const text = formatX(value, locale);
      return axis.formatLabel?.(typeof value === 'number' ? value : text) ?? text;
    };
    const columnLabels = xs.map((x) => name(x, xAxis));
    const rowLabels = ys.map((y) => name(y, yAxis));

    const cells = new Map<number, FilledCell>();
    for (const datum of data) {
      const columnIndex = columnOf.get(xKey(datum.x)) ?? 0;
      const rowIndex = rowOf.get(xKey(datum.y)) ?? 0;
      const column = columnLabels[columnIndex];
      const row = rowLabels[rowIndex];
      this.setCell(cells, columnIndex * ys.length + rowIndex, {
        datum,
        column,
        row,
        label: datum.label || `${row}, ${column}`,
      });
    }
    return {
      calendar: false,
      columns: xs.length,
      rows: ys.length,
      first: 0,
      end: xs.length * ys.length,
      cells,
      columnLabels,
      rowLabels,
      startDay: 0,
    };
  }

  private buildCalendar(data: HeatmapDay[]): HeatmapGrid {
    const { from, to, locale, weekStart } = this.options;
    let firstDay = Infinity;
    let lastDay = -Infinity;
    for (const { date } of data) {
      firstDay = Math.min(firstDay, dayNumber(date));
      lastDay = Math.max(lastDay, dayNumber(date));
    }
    firstDay = isValidDate(from) ? dayNumber(from) : firstDay;
    lastDay = isValidDate(to) ? dayNumber(to) : lastDay;
    const days = lastDay - firstDay + 1;
    if (days > MAX_DAYS && Number.isFinite(days)) {
      console.warn(`HeatmapChart: a calendar holds ${MAX_DAYS} days at most, older days are cut`);
      firstDay = lastDay - MAX_DAYS + 1;
    }
    const empty = !(Number.isFinite(days) && days > 0);

    const first = empty ? 0 : weekday(firstDay, weekStart);
    const end = empty ? 0 : first + lastDay - firstDay + 1;
    const startDay = empty ? 0 : firstDay - first;
    const cells = new Map<number, FilledCell>();
    for (const datum of data) {
      const slot = dayNumber(datum.date) - startDay;
      if (slot >= first && slot < end) {
        const column = formatDate(datum.date, locale);
        this.setCell(cells, slot, { datum, column, row: '', label: datum.label || column });
      }
    }

    const names = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    return {
      calendar: true,
      columns: Math.ceil(end / 7),
      rows: 7,
      first,
      end,
      cells,
      columnLabels: [],
      // Day 3 was a Sunday
      rowLabels: Array.from({ length: 7 }, (_, row) => names.format(dayDate(3 + weekStart + row))),
      startDay,
    };
  }

  /** The last entry for a slot wins; a missing value empties it */
  private setCell(
    cells: Map<number, FilledCell>,
    slot: number,
    cell: Omit<FilledCell, 'value'>
  ): void {
    const { value } = cell.datum;
    if (typeof value === 'number' && Number.isFinite(value)) {
      cells.set(slot, { ...cell, value });
    } else {
      cells.delete(slot);
    }
  }

  // ==========================================================================
  // Colour Scale
  // ==========================================================================

  private isDiverging(): boolean {
    return this.options.scale === 'diverging';
  }

  private colorScale(): ColorScale {
    const { min, max, midpoint } = this.options;
    let low = Infinity;
    let high = -Infinity;
    for (const { value } of this.grid.cells.values()) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    if (this.grid.calendar) {
      low = Math.min(0, low);
    }
    low = Number.isFinite(min) ? Number(min) : low;
    high = Number.isFinite(max) ? Number(max) : high;
    if (low === high) {
      // One value has no range of its own: measure it from zero
      low = Math.min(0, low);
      high = Math.max(0, high);
    }

    const levels = this.options.levels ?? (this.grid.calendar ? 5 : 0);
    if (this.isDiverging()) {
      const middle = Number.isFinite(midpoint) ? Number(midpoint) : 0;
      const reach = Math.max(Math.abs(high - middle), Math.abs(low - middle));
      return {
        low: middle - reach,
        high: middle + reach,
        steps: levels >= 2 ? Math.floor(levels / 2) : 0,
        position: (value) => clamp((value - middle) / reach || 0, -1, 1),
      };
    }
    return {
      low,
      high,
      steps: levels >= 2 ? Math.floor(levels) - 1 : 0,
      position: (value) => clamp((value - low) / (high - low) || 0, 0, 1),
    };
  }

  /**
   * Colour position of a value, snapped to the scale's steps. The first step holds the low end
   * (or the midpoint) alone, so a small value never looks like none.
   */
  private static snap(position: number, steps: number): number {
    return steps > 0
      ? (Math.sign(position) * Math.ceil(Math.abs(position) * steps - 1e-9)) / steps
      : round(position, 2);
  }

  private static themePaint(theme: ChartTheme): Paint {
    return { live: themeColor(theme), fixed: getThemeColor(theme) };
  }

  private paintAt(position: number): Paint {
    const page: Paint = { live: uiColors.background, fixed: cyberColors.void[500] };
    const { theme, negativeTheme } = this.options;
    if (!this.isDiverging()) {
      const share = LOWEST_SHARE + position * (100 - LOWEST_SHARE);
      return mixPaint(HeatmapChart.themePaint(theme), round(share, 1), page);
    }
    const chrome: Paint = { live: uiColors.text, fixed: cyberColors.chrome[200] };
    const neutral = mixPaint(chrome, NEUTRAL_SHARE, page);
    const hue =
      position < 0
        ? (negativeTheme ?? (theme === 'magenta' ? 'cyan' : 'magenta'))
        : // The accent can be any hue, the one of the other side included
          theme === 'accent'
          ? 'cyan'
          : theme;
    return mixPaint(HeatmapChart.themePaint(hue), round(Math.abs(position) * 100, 1), neutral);
  }

  /** Sets the built-in colour as an attribute and, where it works, the live one over it */
  private static applyPaint(
    element: SVGElement,
    property: 'fill' | 'stop-color',
    paint: Paint,
    live: boolean
  ): void {
    element.setAttribute(property, paint.fixed);
    if (live) {
      element.style.setProperty(property, paint.live);
    }
  }

  // ==========================================================================
  // Definitions
  // ==========================================================================

  /**
   * Glow filter, scanlines pattern, the hatch of missing cells and the legend's gradient.
   */
  protected createDefinitions(): void {
    if (!this.defs) {
      return;
    }
    const { glow, theme } = this.options;
    this.addEffectDefinitions(glow, this.scanlinesEnabled());
    if (this.glowEnabled()) {
      // The shared glow has a hard edge, which would fill the gaps between cells
      const config = typeof glow === 'object' ? glow : {};
      const bloom = createGlowFilter(this.ref('bloom'), theme, config);
      bloom.querySelector('feColorMatrix')?.setAttribute('values', BLOOM_MATRIX);
      this.defs.appendChild(bloom);
    }

    const hatch = createSVGElement('pattern', {
      id: this.ref('missing'),
      patternUnits: 'userSpaceOnUse',
      width: 4,
      height: 4,
      patternTransform: 'rotate(45)',
    });
    hatch.appendChild(createLine(0, 0, 0, 4, { stroke: uiColors.axis, strokeWidth: 1.5 }));

    const gradient = createSVGElement('linearGradient', { id: this.ref('scale') });
    const live = supportsLiveColor();
    const stops = this.isDiverging() ? [-1, 0, 1] : [0, 1];
    stops.forEach((position, index) => {
      const stop = createSVGElement('stop', { offset: `${(index / (stops.length - 1)) * 100}%` });
      HeatmapChart.applyPaint(stop, 'stop-color', this.paintAt(position), live);
      gradient.appendChild(stop);
    });
    this.defs.append(hatch, gradient);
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
    this.itemOfSlot.clear();
    this.slotOfItem = [];
    this.chartArea?.remove();
    this.chartArea = createGroup(`${this.options.classPrefix}__area`);
    this.svg.appendChild(this.chartArea);

    const scale = this.colorScale();
    const plot = this.plotBox();
    const geometry = this.layOut(plot);

    this.renderAxes(plot, geometry);
    this.renderMissing(geometry);
    this.renderCells(geometry, scale, animate);
    if (this.options.legend.show && this.grid.cells.size > 0) {
      this.renderScaleLegend(scale, geometry);
    }
    this.reticle = createPath('', {
      stroke: uiColors.tooltipText,
      strokeWidth: 1.5,
      strokeLinecap: 'square',
      strokeLinejoin: 'miter',
      className: `${this.options.classPrefix}__reticle`,
    });
    this.reticle.setAttribute('pointer-events', 'none');
    this.reticle.setAttribute('aria-hidden', 'true');
    this.chartArea.appendChild(this.reticle);
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.updateAccessibility('Heatmap', this.summary());
  }

  /** Space for the cells: a side without a `padding` is as wide as its labels need */
  private plotBox(): BoundingBox {
    const { width, height, padding, legend } = this.options;
    const { calendar, rowLabels } = this.grid;
    const legendTop = legend.show && legend.position !== 'bottom' ? LEGEND_SPACE : 0;
    const legendBottom = legend.show && legend.position === 'bottom' ? LEGEND_SPACE : 0;
    const columnLabels = this.labelsShown(this.options.xAxis) && !calendar ? 20 : 0;
    const rowLabelWidth = this.labelsShown(this.options.yAxis)
      ? rowLabels.reduce((widest, text) => Math.max(widest, textWidth(text, FONT_SIZE)), 0)
      : 0;

    const left =
      padding?.left ??
      EDGE + (rowLabelWidth > 0 ? Math.min(rowLabelWidth, width * 0.3) + LABEL_GAP : 0);
    const top = padding?.top ?? EDGE + legendTop;
    const right = padding?.right ?? EDGE;
    const bottom = padding?.bottom ?? EDGE + legendBottom + columnLabels;
    return {
      x: left,
      y: top,
      width: Math.max(0, width - left - right),
      height: Math.max(0, height - top - bottom),
    };
  }

  private labelsShown(axis: AxisConfig): boolean {
    return axis.show !== false && axis.showLabels !== false;
  }

  /** Fills the plot with a matrix; wraps a calendar into the bands that make its days largest */
  private layOut(plot: BoundingBox): GridGeometry {
    const { calendar, columns, rows } = this.grid;
    if (columns === 0 || rows === 0) {
      return { ...plot, pitchX: 0, pitchY: 0, width: 0, height: 0, perBand: 1, bandHeight: 0 };
    }
    let pitchX = plot.width / columns;
    let pitchY = plot.height / rows;
    let perBand = columns;
    const labelSpace = calendar && this.labelsShown(this.options.xAxis) ? MONTH_LABEL_SPACE : 0;
    if (calendar) {
      pitchX = 0;
      for (let bands = 1; bands <= columns; bands++) {
        const weeks = Math.ceil(columns / bands);
        const bandSpace = (plot.height + LABEL_GAP) / bands - LABEL_GAP;
        const size = Math.min(plot.width / weeks, (bandSpace - labelSpace) / 7);
        if (size > pitchX) {
          pitchX = size;
          perBand = weeks;
        }
      }
      pitchY = pitchX;
    }
    const gapX = Math.min(Math.max(0, this.options.cellGap), pitchX * 0.25);
    const gapY = Math.min(Math.max(0, this.options.cellGap), pitchY * 0.25);
    return {
      x: plot.x + (calendar ? (plot.width - perBand * pitchX) / 2 : 0) + gapX / 2,
      y: plot.y + labelSpace + gapY / 2,
      pitchX,
      pitchY,
      width: pitchX - gapX,
      height: pitchY - gapY,
      perBand,
      bandHeight: rows * pitchY + labelSpace + LABEL_GAP,
    };
  }

  private cellPosition(slot: number, geometry: GridGeometry): [x: number, y: number] {
    const column = Math.floor(slot / this.grid.rows);
    const band = Math.floor(column / geometry.perBand);
    return [
      round(geometry.x + (column % geometry.perBand) * geometry.pitchX, 2),
      round(geometry.y + band * geometry.bandHeight + (slot % this.grid.rows) * geometry.pitchY, 2),
    ];
  }

  // ==========================================================================
  // Axes
  // ==========================================================================

  private tickLabel(
    x: number,
    y: number,
    text: string,
    room: number,
    textAnchor: 'start' | 'middle' | 'end'
  ): SVGTextElement {
    return createText(x, y, fitLabel(text, room, FONT_SIZE), {
      fill: uiColors.text,
      fontSize: FONT_SIZE,
      className: `${this.options.classPrefix}__tick-label`,
      textAnchor,
      title: text,
    });
  }

  private renderAxes(plot: BoundingBox, geometry: GridGeometry): void {
    const { calendar, columns } = this.grid;
    if (geometry.width <= 0 || geometry.height <= 0) {
      return;
    }
    const group = createGroup(`${this.options.classPrefix}__axes`);
    group.setAttribute('aria-hidden', 'true');
    const bands = Math.ceil(columns / geometry.perBand);
    if (this.labelsShown(this.options.yAxis)) {
      for (let band = 0; band < bands; band++) {
        group.append(...this.rowLabelElements(geometry, band * geometry.bandHeight));
      }
    }
    if (this.labelsShown(this.options.xAxis)) {
      if (calendar) {
        for (let band = 0; band < bands; band++) {
          group.append(...this.monthLabelElements(geometry, band));
        }
      } else {
        group.append(...this.columnLabelElements(plot, geometry));
      }
    }
    this.chartArea?.appendChild(group);
  }

  private rowLabelElements(geometry: GridGeometry, offset: number): SVGTextElement[] {
    const { calendar, rowLabels } = this.grid;
    const interval = labelInterval(FONT_SIZE + 3, geometry.pitchY);
    const x = geometry.x - LABEL_GAP;
    return rowLabels.flatMap((text, row) => {
      // A calendar names every other day, as its rows are close together
      const shown = calendar ? row % 2 === 1 && interval <= 2 : row % interval === 0;
      const y = geometry.y + offset + row * geometry.pitchY + geometry.height / 2;
      return shown ? [this.tickLabel(x, y, text, x, 'end')] : [];
    });
  }

  private columnLabelElements(plot: BoundingBox, geometry: GridGeometry): SVGTextElement[] {
    const { columnLabels } = this.grid;
    const widest = columnLabels.reduce((w, text) => Math.max(w, textWidth(text, FONT_SIZE)), 0);
    const interval = labelInterval(Math.min(widest, plot.width / 3) + LABEL_GAP, geometry.pitchX);
    const room = interval * geometry.pitchX - LABEL_GAP / 2;
    return columnLabels.flatMap((text, column) => {
      if (column % interval !== 0) {
        return [];
      }
      const half = Math.min(textWidth(text, FONT_SIZE), room) / 2;
      const center = geometry.x + column * geometry.pitchX + geometry.width / 2;
      const x = clamp(center, half, Math.max(half, this.options.width - half));
      return [this.tickLabel(x, plot.y + plot.height + 14, text, room, 'middle')];
    });
  }

  /** Names a month above the week its first day falls in; January is named by its year */
  private monthLabelElements(geometry: GridGeometry, band: number): SVGTextElement[] {
    const { columns, startDay, first, end } = this.grid;
    const { locale } = this.options;
    const monthName = new Intl.DateTimeFormat(locale, { month: 'short' });
    const yearName = new Intl.DateTimeFormat(locale, { year: 'numeric' });
    const severalYears =
      dayDate(startDay + first).getFullYear() !== dayDate(startDay + end - 1).getFullYear();
    const from = band * geometry.perBand;
    const labels: Array<{ x: number; text: string; end: number }> = [];
    let previous = -1;
    for (let column = from; column < Math.min(columns, from + geometry.perBand); column++) {
      const day = dayDate(startDay + Math.min(end - 1, column * 7 + 6));
      if (day.getMonth() !== previous) {
        previous = day.getMonth();
        const text = (severalYears && previous === 0 ? yearName : monthName).format(day);
        const x = geometry.x + (column - from) * geometry.pitchX;
        labels.push({ x, text, end: x + textWidth(text, FONT_SIZE) });
      }
    }
    if (labels.length > 1 && labels[1].x < labels[0].end + LABEL_GAP / 2) {
      // The band starts with the last days of a month
      labels.shift();
    }
    let free = -Infinity;
    return labels.flatMap(({ x, text, end: labelEnd }) => {
      if (x < free || labelEnd > this.options.width) {
        return [];
      }
      free = labelEnd + LABEL_GAP / 2;
      const y = geometry.y + band * geometry.bandHeight - 10;
      return [this.tickLabel(x, y, text, Infinity, 'start')];
    });
  }

  // ==========================================================================
  // Cells
  // ==========================================================================

  private missingCount(): number {
    return this.grid.end - this.grid.first - this.grid.cells.size;
  }

  /** Slots without a value are hollow and hatched, never the colour of a low value */
  private renderMissing(geometry: GridGeometry): void {
    const { first, end, cells, columns, rows } = this.grid;
    if (this.missingCount() === 0) {
      return;
    }
    let d = '';
    if (end - first > MAX_SLOTS) {
      d = `M${geometry.x} ${geometry.y}h${columns * geometry.pitchX}v${rows * geometry.pitchY}h${-columns * geometry.pitchX}z`;
    } else {
      const [w, h] = [round(geometry.width, 2), round(geometry.height, 2)];
      for (let slot = first; slot < end; slot++) {
        if (!cells.has(slot)) {
          const [x, y] = this.cellPosition(slot, geometry);
          d += `M${x} ${y}h${w}v${h}h${-w}z`;
        }
      }
    }
    const path = createPath(d, {
      stroke: uiColors.axis,
      strokeWidth: 0.5,
      fill: this.url('missing'),
      className: `${this.options.classPrefix}__missing`,
    });
    path.setAttribute('fill-opacity', '0.6');
    path.setAttribute('aria-hidden', 'true');
    this.chartArea?.appendChild(path);
  }

  private renderCells(geometry: GridGeometry, scale: ColorScale, animate: boolean): void {
    const { calendar, columns, rows, cells } = this.grid;
    const prefix = this.options.classPrefix;
    const live = supportsLiveColor();
    const outlined = prefersHighContrast(this.container);
    const radius = Math.min(this.options.cellRadius, geometry.width / 2, geometry.height / 2);
    const [width, height] = [round(geometry.width, 2), round(geometry.height, 2)];
    const fontSize = this.valueFontSize(geometry);
    const values = createGroup(`${prefix}__cell-values`);
    values.setAttribute('aria-hidden', 'true');
    values.setAttribute('pointer-events', 'none');
    // The brightest cells lie under the others: their glow shows in the gaps, not over values
    const hot = createGroup(`${prefix}__cells ${prefix}__cells--hot`);
    if (this.glowEnabled()) {
      hot.setAttribute('filter', this.url('bloom'));
    }
    const group = createGroup(`${prefix}__cells`);
    const staggered = cells.size <= MAX_STAGGERED;

    // Reading order: row by row in a matrix, day by day in a calendar
    const order = (slot: number) =>
      calendar ? slot : (slot % rows) * columns + Math.floor(slot / rows);
    const slots = [...cells.keys()].sort((a, b) => order(a) - order(b));
    const paints = new Map<number, Paint>();

    for (const slot of slots) {
      const cell = cells.get(slot);
      if (!cell) {
        continue;
      }
      const position = HeatmapChart.snap(scale.position(cell.value), scale.steps);
      const paint = paints.get(position) ?? this.paintAt(position);
      paints.set(position, paint);

      const [x, y] = this.cellPosition(slot, geometry);
      const rect = createRect(x, y, width, height, { rx: radius, className: `${prefix}__cell` });
      HeatmapChart.applyPaint(rect, 'fill', paint, live);
      if (outlined) {
        rect.style.setProperty('stroke', uiColors.axis);
      }
      this.itemOfSlot.set(slot, this.items.length);
      this.slotOfItem.push(slot);
      this.addCellItem(rect, cell, live ? paint.live : paint.fixed, { x, y, width, height });
      (Math.abs(position) >= HOT ? hot : group).appendChild(rect);

      let text: SVGTextElement | null = null;
      if (fontSize > 0) {
        text = createText(x + width / 2, y + height / 2, this.formatValue(cell.value), {
          fontSize,
          className: `${prefix}__cell-value`,
        });
        HeatmapChart.applyPaint(text, 'fill', readableOn(paint), live);
        values.appendChild(text);
      }
      if (animate && staggered) {
        const step = Math.floor(slot / rows) + (slot % rows);
        this.fadeIn(rect, this.staggerDelay(step, columns + rows));
        if (text) {
          this.fadeIn(text, this.staggerDelay(step, columns + rows));
        }
      }
    }

    if (animate && !staggered) {
      [hot, group, values].forEach((layer) => this.fadeIn(layer, 0));
    }
    this.chartArea?.append(hot, group, values);
  }

  /** One size for every cell: the largest that fits the longest value, or 0 for none */
  private valueFontSize(geometry: GridGeometry): number {
    if (!this.options.showValues) {
      return 0;
    }
    let longest = 0;
    for (const { value } of this.grid.cells.values()) {
      longest = Math.max(longest, textWidth(this.formatValue(value), 1));
    }
    const size = Math.floor(
      Math.min(VALUE_FONT_SIZE, (geometry.width - 4) / longest, (geometry.height - 2) / 1.2)
    );
    return size >= MIN_VALUE_FONT_SIZE ? size : 0;
  }

  private fadeIn(element: SVGElement, delay: number): void {
    const { duration } = this.options.animation;
    element.style.opacity = '0';
    element.style.transition = `opacity ${duration}ms`;
    element.style.transitionDelay = `${delay}ms`;
    this.nextFrame(() => {
      element.style.opacity = '1';
    });
  }

  private addCellItem(
    rect: SVGRectElement,
    cell: FilledCell,
    color: string,
    box: BoundingBox
  ): void {
    const { datum, value, column, row, label } = cell;
    const text = this.formatValue(value);
    this.addItem({
      element: rect,
      label: `${label}: ${text}`,
      enter: (event) => {
        this.reticle?.setAttribute('d', HeatmapChart.reticlePath(box));
        this.emit('pointHover', {
          type: 'pointHover',
          target: rect,
          data: datum,
          originalEvent: event,
        });
        const { formatter } = this.options.tooltip;
        this.showTooltip(
          formatter
            ? formatter({
                x: 'date' in datum ? datum.date : datum.x,
                y: value,
                label,
                meta: datum.meta,
              })
            : row && !datum.label
              ? dataPointContent(row, color, column, text, 'square')
              : coloredContent(color, label, text),
          rect
        );
      },
      leave: () => {
        this.reticle?.setAttribute('d', '');
        this.hideTooltip();
      },
      activate: (event) =>
        this.emit('pointClick', {
          type: 'pointClick',
          target: rect,
          data: datum,
          originalEvent: event,
        }),
    });
  }

  /** Four corner brackets just outside a cell */
  private static reticlePath({ x, y, width, height }: BoundingBox): string {
    const [left, top, right, bottom] = [x - 2, y - 2, x + width + 2, y + height + 2];
    const arm = round(Math.min(8, width / 3, height / 3) + 2, 2);
    return [
      `M${left} ${top + arm}V${top}H${left + arm}`,
      `M${right - arm} ${top}H${right}V${top + arm}`,
      `M${right} ${bottom - arm}V${bottom}H${right - arm}`,
      `M${left + arm} ${bottom}H${left}V${bottom - arm}`,
    ].join('');
  }

  // ==========================================================================
  // Legend
  // ==========================================================================

  /** The colour scale with its two ends, and the hatch of missing cells when there are any */
  private renderScaleLegend(scale: ColorScale, geometry: GridGeometry): void {
    const { classPrefix: prefix, width, height, legend, padding } = this.options;
    const low = this.formatValue(scale.low);
    const high = this.formatValue(scale.high);
    const swatches = this.isDiverging() ? scale.steps * 2 + 1 : scale.steps + 1;
    const barWidth = scale.steps > 0 ? swatches * (LEGEND_SWATCH + 2) - 2 : LEGEND_BAR_WIDTH;
    const scaleWidth = textWidth(low + high, FONT_SIZE) + barWidth + LABEL_GAP * 2;
    const missingWidth = LEGEND_SWATCH + LABEL_GAP * 3 + textWidth(NO_DATA, FONT_SIZE);
    let [start, end] = [padding?.left ?? EDGE, width - (padding?.right ?? EDGE)];
    const gridWidth = geometry.perBand * geometry.pitchX;
    if (this.grid.calendar && gridWidth >= scaleWidth + missingWidth) {
      // A calendar can be much narrower than the chart; its legend stays with it
      [start, end] = [geometry.x, geometry.x + gridWidth];
    }
    if (scaleWidth > end - start) {
      return;
    }
    const showMissing = this.missingCount() > 0 && scaleWidth + missingWidth <= end - start;
    const total = scaleWidth + (showMissing ? missingWidth : 0);
    const align = { start: 0, center: 0.5, end: 1 }[legend.align ?? 'end'];
    const y = legend.position === 'bottom' ? height - LEGEND.TOP_MARGIN : LEGEND.TOP_MARGIN + 2;

    const group = createGroup(`${prefix}__legend`);
    group.setAttribute('aria-hidden', 'true');
    const text = (x: number, content: string) =>
      createText(x, y, content, {
        fill: uiColors.text,
        fontSize: FONT_SIZE,
        textAnchor: 'start',
        className: `${prefix}__legend-text`,
      });
    const top = y - LEGEND_SWATCH / 2;

    let x = start + Math.max(0, end - start - total) * align;
    group.appendChild(text(x, low));
    x += textWidth(low, FONT_SIZE) + LABEL_GAP;
    if (scale.steps > 0) {
      const live = supportsLiveColor();
      for (let index = 0; index < swatches; index++) {
        const position = (index - (this.isDiverging() ? scale.steps : 0)) / scale.steps;
        const swatch = createRect(
          x + index * (LEGEND_SWATCH + 2),
          top,
          LEGEND_SWATCH,
          LEGEND_SWATCH,
          {
            rx: Math.min(2, this.options.cellRadius),
            className: `${prefix}__legend-icon`,
          }
        );
        HeatmapChart.applyPaint(swatch, 'fill', this.paintAt(position), live);
        group.appendChild(swatch);
      }
    } else {
      group.appendChild(
        createRect(x, top, barWidth, LEGEND_SWATCH, {
          fill: this.url('scale'),
          className: `${prefix}__legend-icon`,
        })
      );
    }
    x += barWidth + LABEL_GAP;
    group.appendChild(text(x, high));
    if (showMissing) {
      x += textWidth(high, FONT_SIZE) + LABEL_GAP * 2;
      const swatch = createRect(x, top, LEGEND_SWATCH, LEGEND_SWATCH, {
        fill: this.url('missing'),
        stroke: uiColors.axis,
        strokeWidth: 0.5,
        className: `${prefix}__legend-icon`,
      });
      group.append(swatch, text(x + LEGEND_SWATCH + LABEL_GAP, NO_DATA));
    }
    this.chartArea?.appendChild(group);
  }

  // ==========================================================================
  // Keyboard
  // ==========================================================================

  protected override createRoot(className: string, width: number, height: number): SVGSVGElement {
    const svg = super.createRoot(className, width, height);
    // Captured on the root, so it runs before the one-dimensional navigation of BaseChart
    svg.addEventListener('keydown', (event) => this.moveOnGrid(event), true);
    return svg;
  }

  /** Arrow keys move to the next cell with a value in that direction, or stay at the edge */
  private moveOnGrid(event: KeyboardEvent): void {
    const direction = ARROWS[event.key];
    const index = this.items.findIndex((item) => item.element === event.target);
    if (!direction || index < 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const { columns, rows } = this.grid;
    const slot = this.slotOfItem[index];
    let column = Math.floor(slot / rows) + direction[0];
    let row = (slot % rows) + direction[1];
    while (column >= 0 && column < columns && row >= 0 && row < rows) {
      const target = this.itemOfSlot.get(column * rows + row);
      if (target !== undefined) {
        this.items[index].element.setAttribute('tabindex', '-1');
        this.items[target].element.setAttribute('tabindex', '0');
        this.items[target].element.focus();
        return;
      }
      column += direction[0];
      row += direction[1];
    }
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  private summary(): string {
    const { calendar, rows, columns, cells, startDay, first, end } = this.grid;
    if (cells.size === 0) {
      return NO_DATA;
    }
    const all = [...cells.values()];
    const lowest = all.reduce((best, cell) => (cell.value < best.value ? cell : best));
    const highest = all.reduce((best, cell) => (cell.value > best.value ? cell : best));
    const { locale } = this.options;
    const shape = calendar
      ? `${formatDate(dayDate(startDay + first), locale)} to ${formatDate(dayDate(startDay + end - 1), locale)}`
      : `${rows} rows by ${columns} columns`;
    return (
      `${shape}, ${cells.size} values, ${this.missingCount()} missing. ` +
      `Lowest: ${this.formatValue(lowest.value)} (${lowest.label}). ` +
      `Highest: ${this.formatValue(highest.value)} (${highest.label}).`
    );
  }

  /** A calendar and a very wide matrix are listed; other matrices keep their rows and columns */
  protected override getTableData(): ChartDataTable {
    const { calendar, columns, rows, cells, columnLabels, rowLabels } = this.grid;
    const caption = this.options.ariaLabel || 'Heatmap';
    const rowHeader = this.options.yAxis.label || 'Row';
    if (!calendar && columns <= MAX_TABLE_COLUMNS) {
      return {
        caption,
        headers: [rowHeader, ...columnLabels],
        rows: rowLabels.map((name, row) => [
          name,
          ...columnLabels.map((_, column) => {
            const cell = cells.get(column * rows + row);
            return cell ? this.formatValue(cell.value) : NO_DATA;
          }),
        ]),
      };
    }
    const listed = this.slotOfItem.flatMap((slot) => cells.get(slot) ?? []);
    return calendar
      ? {
          caption,
          headers: ['Date', 'Value'],
          rows: listed.map((cell) => [cell.label, this.formatValue(cell.value)]),
        }
      : {
          caption,
          headers: [rowHeader, this.options.xAxis.label || 'Column', 'Value'],
          rows: listed.map((cell) => [cell.row, cell.column, this.formatValue(cell.value)]),
        };
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update the chart with new data
   * @param data - New cells or days to display
   */
  update(data: HeatmapCell[] | HeatmapDay[]): void {
    this.options.data = data;
    this.grid = this.buildGrid();
    this.requestEntryAnimation();
    this.render();
  }

  /**
   * Update chart configuration options. Data, theme, scale, layout and size may all change.
   * @param options - Partial options object to merge with existing options
   */
  setOptions(options: Partial<HeatmapChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.requestEntryAnimation();
    }
    this.grid = this.buildGrid();
    this.refresh();
  }

  /**
   * Destroy the chart instance and clean up all resources
   */
  override destroy(): void {
    super.destroy();
    this.grid.cells.clear();
    this.itemOfSlot.clear();
    this.slotOfItem = [];
    this.reticle = null;
  }
}

export default HeatmapChart;
