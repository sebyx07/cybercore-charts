/**
 * CyberCore Charts - Candlestick Chart
 * SVG open/high/low/close chart with volume bars and gaps for missing sessions
 */

import { counted, tableRows } from '../utils/a11y';
import { fitLabel, formatNumber, textWidth, widestText } from '../utils/format';
import {
  clamp,
  createInvertedScale,
  createLinearScale,
  niceExtent,
  round,
  sum,
} from '../utils/math';
import {
  createGroup,
  createLine,
  createPath,
  createRect,
  createSVGElement,
  createText,
  setAttributes,
} from '../utils/svg';
import { themeColor, uiColors } from '../utils/theme';
import { coloredContent } from '../utils/Tooltip';

import { axisTitles } from './axes';
import { BaseChart } from './BaseChart';
import { drawLegend, layoutLegend, LEGEND_ROW } from './legend';
import { HIDDEN, playEntry, SHOWN } from './motion';
import { mergeOptions } from './options';
import { formatX, isPresent } from './series';
import {
  leftLabels,
  leftPadding,
  leftRoom,
  ROUNDED,
  TICK_FONT_SIZE,
  ticksFor,
  ticksOn,
} from './ticks';

import type {
  CandlestickChartOptions,
  CandlestickPoint,
  ChartPadding,
  ScaleFunction,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { LegendLayout } from './legend';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

type CandlestickDefaults = Required<
  Omit<CandlestickChartOptions, 'data' | 'maxPoints' | 'formatValue' | UndefaultedOptionKeys>
>;
type ResolvedCandlestickOptions = CandlestickDefaults & CandlestickChartOptions;

/** One drawn candle: a session, or neighbouring sessions merged into one */
interface Candle {
  point: CandlestickPoint;
  sessions: CandlestickPoint[];
}

/** What a slot along the x axis holds; null is a missing session */
type Slot<T> = T | null;

/** Plot geometry. Prices end at `priceHeight`; volume bars stand on `height` */
interface CandleLayout {
  width: number;
  height: number;
  priceHeight: number;
  volumeHeight: number;
  step: number;
  price: ScaleFunction;
  volume: ScaleFunction;
  maxVolume: number;
}

/** Prices the y axis runs over, and its ticks */
interface PriceAxis {
  min: number;
  max: number;
  ticks: number[];
  names: string[];
}

const DEFAULT_OPTIONS: CandlestickDefaults = {
  width: 400,
  height: 300,
  padding: { top: 30, right: 20, bottom: 40 },
  theme: 'accent',
  animate: true,
  animation: {
    enabled: true,
    duration: 600,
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
  upTheme: 'green',
  downTheme: 'magenta',
  showVolume: true,
  showGaps: true,
  crosshair: true,
  xAxis: {
    show: true,
    showGrid: false,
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
};

/** Default padding left of the prices; it grows to fit them */
const LEFT = 60;
const DAY = 86_400_000;
/** Slot width below which neighbouring sessions are merged */
const MIN_SLOT = 4;
const MAX_BODY = 22;
/** Longest gap drawn, in slots: a longer one tells nothing more */
const MAX_GAP = 5;
/** Share of the plot height given to volume bars */
const VOLUME_SHARE = 0.2;
const VOLUME_GAP = 16;
/** Fill opacity of a rising body, next to 1 for a falling one */
const HOLLOW = 0.12;

// ============================================================================
// Sessions
// ============================================================================

function pricesOf(point: CandlestickPoint): number[] {
  return [point.open, point.high, point.low, point.close];
}

function isComplete(point: CandlestickPoint): boolean {
  return pricesOf(point).every(Number.isFinite);
}

/** Position of a session in time, or NaN for a label */
function timeOf(x: CandlestickPoint['x']): number {
  return typeof x === 'string' ? NaN : Number(x);
}

function volumeOf(point: CandlestickPoint): number {
  const { volume } = point;
  return volume && Number.isFinite(volume) && volume > 0 ? volume : 0;
}

/** Days from Monday to Friday strictly between two dates */
function weekdaysBetween(from: Date, to: Date): number {
  const days = Math.round((to.getTime() - from.getTime()) / DAY) - 1;
  let count = Math.floor(days / 7) * 5;
  for (let i = 1; i <= days % 7; i++) {
    const day = (from.getDay() + i) % 7;
    count += day === 0 || day === 6 ? 0 : 1;
  }
  return count;
}

/** A wick always spans its body, also in data that disagrees with itself */
function spanBody(point: CandlestickPoint): CandlestickPoint {
  const high = Math.max(...pricesOf(point));
  const low = Math.min(...pricesOf(point));
  return high === point.high && low === point.low ? point : { ...point, high, low };
}

/** Lowest and highest price of some sessions */
function priceRange(sessions: CandlestickPoint[]): { low: number; high: number } {
  return sessions.reduce<{ low: number; high: number }>(
    (range, { low, high }) => ({
      low: Math.min(range.low, low),
      high: Math.max(range.high, high),
    }),
    sessions[0] ?? { low: 0, high: 1 }
  );
}

/** Merges neighbouring sessions without losing an extreme */
function mergeSessions(sessions: CandlestickPoint[]): Candle {
  const first = sessions[0];
  if (sessions.length === 1) {
    return { point: first, sessions };
  }
  const last = sessions[sessions.length - 1];
  const { low, high } = priceRange(sessions);
  const point: CandlestickPoint = {
    x: first.x,
    open: first.open,
    high,
    low,
    close: last.close,
  };
  const volume = sum(sessions.map(volumeOf));
  return { point: volume > 0 ? { ...point, volume } : point, sessions };
}

// ============================================================================
// CandlestickChart Class
// ============================================================================

export class CandlestickChart extends BaseChart<ResolvedCandlestickOptions, CandlestickPoint[]> {
  /** Sessions with four prices, in order */
  private sessions: CandlestickPoint[] = [];
  private slots: Array<Slot<CandlestickPoint>> = [];
  /** Sessions that are not there, also those a long gap leaves out */
  private missing = 0;
  /** Shortest time between two sessions; NaN for labels */
  private interval = NaN;
  private marker: SVGGElement | null = null;
  /** Left padding that the names on the y axis need */
  private nameRoom = 0;

  constructor(container: HTMLElement | string, options: CandlestickChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 400, height: 300 });
    this.applyDimensions();
    this.readSessions();
    const prefix = this.options.classPrefix;
    this.createRoot(`${prefix} ${prefix}--candlestick`, this.options.width, this.options.height);
    this.createDefinitions();
    this.render();
    this.syncResponsive();
  }

  // ==========================================================================
  // Options
  // ==========================================================================

  private applyDimensions(): void {
    const { width, height } = this.options;
    Object.assign(this.options, this.validateDimensions(width, height, 'CandlestickChart'));
  }

  private formatPrice(value: number): string {
    return this.options.formatValue?.(value) ?? formatNumber(value, this.options.locale);
  }

  private formatVolume(value: number): string {
    return new Intl.NumberFormat(this.options.locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  }

  // ==========================================================================
  // Data
  // ==========================================================================

  /** Orders the sessions and lays them into slots, empty where a session is missing */
  private readSessions(): void {
    const points = (this.options.data ?? []).filter(
      (point) =>
        isPresent(point) && (typeof point.x === 'string' || Number.isFinite(timeOf(point.x)))
    );
    const timed = points.every((point) => typeof point.x !== 'string');
    if (timed) {
      points.sort((a, b) => timeOf(a.x) - timeOf(b.x));
    }
    this.sessions = points.filter(isComplete).map(spanBody);

    this.interval = NaN;
    if (timed) {
      for (let i = 1; i < points.length; i++) {
        const step = timeOf(points[i].x) - timeOf(points[i - 1].x);
        if (step > 0 && !(step >= this.interval)) {
          this.interval = step;
        }
      }
    }

    const weekends = points.some(({ x }) => x instanceof Date && [0, 6].includes(x.getDay()));
    let next = 0;
    this.slots = [];
    this.missing = 0;
    points.forEach((point, index) => {
      const complete = isComplete(point);
      if (this.options.showGaps) {
        const before = index > 0 ? this.missingBetween(points[index - 1].x, point.x, weekends) : 0;
        const here = complete ? 0 : 1;
        this.missing += before + here;
        for (let i = 0; i < Math.min(before, MAX_GAP) + here; i++) {
          this.slots.push(null);
        }
      }
      if (complete) {
        this.slots.push(this.sessions[next++]);
      }
    });
  }

  private missingBetween(
    from: CandlestickPoint['x'],
    to: CandlestickPoint['x'],
    weekends: boolean
  ): number {
    const steps = Math.round((timeOf(to) - timeOf(from)) / this.interval) - 1;
    if (!(steps > 0)) {
      return 0;
    }
    if (from instanceof Date && to instanceof Date) {
      if (this.isIntraday()) {
        // The hours between two trading days are closed, not missing
        return from.toDateString() === to.toDateString() ? steps : 0;
      }
      if (!weekends && this.interval < DAY * 1.5) {
        return weekdaysBetween(from, to);
      }
    }
    return steps;
  }

  private isIntraday(): boolean {
    return this.sessions[0]?.x instanceof Date && this.interval < DAY * 0.9;
  }

  /** Merges slots until every candle has room. Empty slots stay only when a whole candle is empty */
  private candles(width: number): Array<Slot<Candle>> {
    const { maxPoints } = this.options;
    const limit = maxPoints ?? Math.max(1, Math.floor(width / MIN_SLOT));
    const size = limit > 0 ? Math.max(1, Math.ceil(this.slots.length / limit)) : 1;
    const candles: Array<Slot<Candle>> = [];
    for (let start = 0; start < this.slots.length; start += size) {
      const sessions = this.slots.slice(start, start + size).filter(isPresent);
      candles.push(sessions.length > 0 ? mergeSessions(sessions) : null);
    }
    return candles;
  }

  // ==========================================================================
  // Definitions
  // ==========================================================================

  /** Glow filter, scanlines pattern and the hatch of missing sessions */
  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
    const hatch = createSVGElement('pattern', {
      id: this.ref('gap'),
      patternUnits: 'userSpaceOnUse',
      width: 6,
      height: 6,
      patternTransform: 'rotate(45)',
    });
    hatch.appendChild(createLine(0, 0, 0, 6, { stroke: uiColors.axis, strokeWidth: 1.5 }));
    this.defs?.appendChild(hatch);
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

    const padding = this.options.padding as ChartPadding;
    const legend = this.directionLegend();
    const top = padding.top + legend.inset.top;
    const height = Math.max(0, this.options.height - top - padding.bottom - legend.inset.bottom);
    const axis = this.priceAxis(height);
    const left = this.nameRoom + legend.inset.left;
    const width = Math.max(0, this.options.width - left - padding.right - legend.inset.right);
    const candles = this.candles(width);
    const layout = this.layOut(candles, axis, width, height);

    const plot = createGroup(`${this.options.classPrefix}__plot`, `translate(${left}, ${top})`);
    this.chartArea.appendChild(plot);
    this.renderAxes(plot, candles, axis, layout);
    this.renderGaps(plot, candles, layout);
    if (this.options.crosshair) {
      this.marker = createGroup(`${this.options.classPrefix}__crosshair`);
      this.marker.setAttribute('aria-hidden', 'true');
      this.marker.setAttribute('pointer-events', 'none');
      plot.appendChild(this.marker);
    }
    this.renderCandles(plot, candles, layout, animate);
    if (legend.slots.length > 0) {
      this.renderDirectionLegend(legend);
    }
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.updateAccessibility('Candlestick chart', this.summary());
  }

  private priceAxis(height: number): PriceAxis {
    const { yAxis, formatValue, showVolume } = this.options;
    const { low, high } = priceRange(this.sessions);
    // Too close for ticks, the steps between two prices would vanish in rounding
    const close = high - low < Math.abs(high) * 1e-9;
    const lowest = close ? high : low;
    const [niceLow, niceHigh] = niceExtent(lowest, high, yAxis.ticks);
    const min = yAxis.min ?? niceLow;
    const max = yAxis.max ?? niceHigh;
    const range = Math.abs((yAxis.max ?? high) - (yAxis.min ?? lowest));
    const priceHeight = showVolume ? height * (1 - VOLUME_SHARE) - VOLUME_GAP : height;
    // An axis that is rounded up has some ticks more than it was asked for
    const count = ticksFor(priceHeight / 1.6, yAxis.ticks);
    const ticks = ticksOn(min, max, count, range || undefined);
    const format = (tick: number) => yAxis.formatLabel?.(tick) ?? formatValue?.(tick);
    const names = leftLabels(ticks, yAxis, this.options, LEFT, format);
    this.nameRoom = leftPadding(names, this.options, LEFT);
    return { min, max, ticks, names };
  }

  private layOut(
    candles: Array<Slot<Candle>>,
    { min, max }: PriceAxis,
    width: number,
    height: number
  ): CandleLayout {
    const maxVolume = candles.reduce(
      (most, candle) => Math.max(most, candle ? volumeOf(candle.point) : 0),
      0
    );
    const { showVolume } = this.options;
    const volumeHeight = showVolume && maxVolume > 0 ? height * VOLUME_SHARE : 0;
    const priceHeight = Math.max(0, height - (volumeHeight > 0 ? volumeHeight + VOLUME_GAP : 0));
    const price = createInvertedScale(min, max, 0, priceHeight);
    return {
      width,
      height,
      priceHeight,
      volumeHeight,
      step: width / Math.max(1, candles.length),
      // Prices beyond a fixed axis end at its edge instead of over the volume or the labels
      price: (value) => clamp(price(value) || 0, 0, priceHeight),
      volume: createLinearScale(0, maxVolume, 0, volumeHeight),
      maxVolume,
    };
  }

  // ==========================================================================
  // Axes
  // ==========================================================================

  private renderAxes(
    plot: SVGGElement,
    candles: Array<Slot<Candle>>,
    { ticks, names }: PriceAxis,
    layout: CandleLayout
  ): void {
    const { classPrefix: prefix, xAxis, yAxis } = this.options;
    const { width, height, priceHeight, volumeHeight } = layout;
    const group = createGroup(`${prefix}__axes`);
    group.setAttribute('aria-hidden', 'true');
    const line = (
      kind: 'axis' | 'grid',
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      strokeDasharray?: string
    ) => group.appendChild(createLine(x1, y1, x2, y2, { stroke: uiColors[kind], strokeDasharray }));
    const label = (x: number, y: number, text: string, anchor: 'middle' | 'end') =>
      createText(
        x,
        y,
        anchor === 'end'
          ? fitLabel(text, leftRoom(this.nameRoom, this.options), TICK_FONT_SIZE)
          : text,
        {
          fill: uiColors.text,
          fontSize: TICK_FONT_SIZE,
          className: `${prefix}__tick-label`,
          textAnchor: anchor,
          title: text,
        }
      );

    if (yAxis.show) {
      line('axis', 0, 0, 0, height);
      ticks.forEach((tick, i) => {
        const y = layout.price(tick);
        if (yAxis.showGrid) {
          line('grid', 0, y, width, y, '4 4');
        }
        if (yAxis.showLabels) {
          group.appendChild(label(-10, y, names[i], 'end'));
        }
      });
      if (volumeHeight > 0 && yAxis.showLabels) {
        const top = priceHeight + VOLUME_GAP;
        line('grid', 0, top, width, top);
        group.append(
          label(-10, Math.min(top + 6, height), this.formatVolume(layout.maxVolume), 'end')
        );
      }
    }
    if (xAxis.show) {
      line('axis', 0, height, width, height);
      const { right } = this.options.padding as ChartPadding;
      let free = -Infinity;
      this.xTicks(candles, layout).forEach(({ x, text }) => {
        if (xAxis.showGrid) {
          line('grid', x, 0, x, height, '4 4');
        }
        if (xAxis.showLabels) {
          line('axis', x, height, x, height + 4);
          // A long name at the edge moves inside the chart, if the one before it leaves the room
          const half = (textWidth(text, TICK_FONT_SIZE) * ROUNDED) / 2;
          const center = clamp(x, half - this.nameRoom, width + right - half);
          if (center - half > free) {
            group.append(label(center, height + 20, text, 'middle'));
            free = center + half;
          }
        }
      });
    }
    group.append(...axisTitles(xAxis, yAxis, width, height, prefix));
    plot.appendChild(group);
  }

  /** Evenly spaced slots that hold a candle, as many as fit without their labels touching */
  private xTicks(
    candles: Array<Slot<Candle>>,
    layout: CandleLayout
  ): Array<{ x: number; text: string }> {
    const { xAxis } = this.options;
    const format = this.axisDateFormat();
    const texts = candles.map((candle) => {
      if (!candle) {
        return '';
      }
      const { x } = candle.point;
      const text = x instanceof Date ? format.format(x) : (candle.point.label ?? String(x));
      const value = typeof x === 'string' ? text : x;
      return (xAxis.showLabels ? xAxis.formatLabel?.(value) : undefined) ?? text;
    });
    const widest = widestText(texts, TICK_FONT_SIZE);
    const fitting = Math.max(1, Math.floor(layout.width / (widest + 12)));
    const count = Math.min(fitting, xAxis.ticks ?? fitting);
    const every = Math.max(1, Math.ceil(candles.length / count));
    const ticks: Array<{ x: number; text: string }> = [];
    // Start half an interval in, so that the first and last labels stay inside the plot
    for (let slot = Math.floor((every - 1) / 2); slot < texts.length; slot += every) {
      // An empty slot passes its label to the next candle
      const index = texts.findIndex((text, i) => i >= slot && i < slot + every / 2 && text !== '');
      if (index >= 0) {
        ticks.push({ x: (index + 0.5) * layout.step, text: texts[index] });
      }
    }
    return ticks;
  }

  /** Times for intraday data, days up to about a year, months beyond */
  private axisDateFormat(): Intl.DateTimeFormat {
    const first = this.sessions[0]?.x;
    const last = this.sessions[this.sessions.length - 1]?.x;
    const span = Number(last) - Number(first);
    const day = { month: 'short', day: 'numeric' } as const;
    const time = { hour: '2-digit', minute: '2-digit' } as const;
    return new Intl.DateTimeFormat(
      this.options.locale,
      this.isIntraday()
        ? span < DAY
          ? time
          : { ...day, ...time }
        : span > DAY * 400
          ? { month: 'short', year: 'numeric' }
          : day
    );
  }

  /** Name of a session, with its time in intraday data */
  private sessionName(point: CandlestickPoint): string {
    return point.label || formatX(point.x, this.options.locale, this.isIntraday() ? 1 : 0);
  }

  private candleName({ sessions }: Candle): string {
    const first = this.sessionName(sessions[0]);
    return sessions.length === 1
      ? first
      : `${first} – ${this.sessionName(sessions[sessions.length - 1])}`;
  }

  // ==========================================================================
  // Candles
  // ==========================================================================

  private isUp(point: CandlestickPoint): boolean {
    return point.close >= point.open;
  }

  private colorOf(point: CandlestickPoint): string {
    return themeColor(this.isUp(point) ? this.options.upTheme : this.options.downTheme);
  }

  private renderGaps(plot: SVGGElement, candles: Array<Slot<Candle>>, layout: CandleLayout): void {
    let d = '';
    for (let start = 0; start < candles.length; start++) {
      let end = start;
      while (end < candles.length && candles[end] === null) {
        end++;
      }
      if (end > start) {
        const x = round(start * layout.step, 2);
        const width = round((end - start) * layout.step, 2);
        d += `M${x} 0h${width}v${round(layout.height, 2)}h${-width}z`;
        start = end;
      }
    }
    if (d) {
      const path = createPath(d, {
        stroke: 'none',
        fill: this.url('gap'),
        className: `${this.options.classPrefix}__gap`,
      });
      setAttributes(path, { 'fill-opacity': 0.45, 'aria-hidden': 'true' });
      plot.appendChild(path);
    }
  }

  private renderCandles(
    plot: SVGGElement,
    candles: Array<Slot<Candle>>,
    layout: CandleLayout,
    animate: boolean
  ): void {
    const prefix = this.options.classPrefix;
    const group = createGroup(`${prefix}__candles`);
    this.applyGlow(group);

    candles.forEach((candle, index) => {
      if (!candle) {
        return;
      }
      const { point } = candle;
      const direction = this.isUp(point) ? 'up' : 'down';
      const mark = createGroup(`${prefix}__candle ${prefix}__candle--${direction}`);
      // The stroke is inherited by the shapes, so the focus ring set on the mark reaches them
      const color = this.colorOf(point);
      mark.style.setProperty('stroke', color);
      mark.setAttribute('stroke-width', layout.step < 6 ? '1' : '1.5');

      const hit = createRect(index * layout.step, 0, layout.step, layout.height, {
        fill: 'transparent',
        stroke: 'none',
      });
      const shape = this.candleShape(point, index, layout);
      shape.style.setProperty('fill', color);
      mark.append(hit, shape);
      if (layout.volumeHeight > 0 && volumeOf(point) > 0) {
        mark.appendChild(this.volumeShape(point, index, layout, color));
      }
      this.addCandleItem(mark, shape, candle, (index + 0.5) * layout.step, layout);
      if (animate) {
        playEntry(
          mark,
          HIDDEN,
          SHOWN,
          this.options.animation,
          this.staggerDelay(index, candles.length),
          (run) => this.nextFrame(run)
        );
      }
      group.appendChild(mark);
    });
    plot.appendChild(group);
  }

  private bodyWidth(layout: CandleLayout): number {
    return clamp(layout.step * 0.64, 1, MAX_BODY);
  }

  /** Wick and body in one path. Rising bodies are hollow: only the outline is opaque */
  private candleShape(
    point: CandlestickPoint,
    index: number,
    layout: CandleLayout
  ): SVGPathElement {
    const center = round((index + 0.5) * layout.step, 2);
    const width = round(this.bodyWidth(layout), 2);
    const [high, low] = [round(layout.price(point.high), 2), round(layout.price(point.low), 2)];
    const top = round(layout.price(Math.max(point.open, point.close)), 2);
    const height = Math.max(1, round(layout.price(Math.min(point.open, point.close)) - top, 2));
    const x = round(center - width / 2, 2);
    return createSVGElement('path', {
      class: `${this.options.classPrefix}__candle-body`,
      d:
        `M${center} ${high}V${top}M${center} ${round(top + height, 2)}V${Math.max(low, round(top + height, 2))}` +
        `M${x} ${top}h${width}v${height}h${-width}z`,
      'fill-opacity': this.isUp(point) ? HOLLOW : 1,
      'stroke-linejoin': 'miter',
    });
  }

  private volumeShape(
    point: CandlestickPoint,
    index: number,
    layout: CandleLayout,
    color: string
  ): SVGRectElement {
    const height = Math.max(1, layout.volume(volumeOf(point)));
    const width = this.bodyWidth(layout);
    const rect = createRect(
      round((index + 0.5) * layout.step - width / 2, 2),
      round(layout.height - height, 2),
      round(width, 2),
      round(height, 2),
      { fill: color, className: `${this.options.classPrefix}__volume` }
    );
    setAttributes(rect, {
      'fill-opacity': this.isUp(point) ? HOLLOW : 0.55,
      'stroke-opacity': 0.55,
      'stroke-width': 1,
    });
    return rect;
  }

  /** Change from open to close: "▲ +1.5%". The arrow says it without the colour */
  private change(point: CandlestickPoint): string {
    const arrow = this.isUp(point) ? '▲' : '▼';
    const change = point.close - point.open;
    const share = formatNumber((change / Math.abs(point.open)) * 100, this.options.locale);
    // From an open of zero there is no percentage
    return share ? `${arrow} ${change >= 0 ? '+' : ''}${share}%` : arrow;
  }

  private addCandleItem(
    mark: SVGGElement,
    shape: SVGPathElement,
    candle: Candle,
    x: number,
    layout: CandleLayout
  ): void {
    const { point, sessions } = candle;
    const name = this.candleName(candle);
    const volume = volumeOf(point);
    const prices = (['open', 'high', 'low', 'close'] as const)
      .map((key) => `${key} ${this.formatPrice(point[key])}`)
      .join(', ');
    const emit = (type: 'barHover' | 'barClick', originalEvent?: MouseEvent) =>
      this.emit(type, { type, target: mark, data: { point, sessions }, originalEvent });
    this.addItem({
      element: mark,
      key: name,
      label:
        `${name}: ${this.isUp(point) ? 'up' : 'down'}, ${prices}` +
        (volume > 0 ? `, volume ${formatNumber(volume, this.options.locale)}` : ''),
      enter: (event) => {
        this.showCrosshair(point, x, layout);
        emit('barHover', event);
        const { formatter } = this.options.tooltip;
        this.showTooltip(
          formatter
            ? formatter({
                x: point.x,
                y: point.close,
                label: name,
                meta: { ...point.meta, ...point },
              })
            : this.tooltipContent(candle, name),
          shape
        );
      },
      leave: () => {
        this.marker?.replaceChildren();
        this.hideTooltip();
      },
      activate: (event) => emit('barClick', event),
    });
  }

  private tooltipContent({ point, sessions }: Candle, name: string): HTMLElement {
    const content = coloredContent(
      this.colorOf(point),
      name,
      `${this.formatPrice(point.close)}  ${this.change(point)}`,
      sessions.length > 1 ? `${sessions.length} sessions merged` : undefined
    );
    const grid = document.createElement('div');
    grid.style.cssText =
      'display: grid; grid-template-columns: auto auto; gap: 2px 12px; margin-top: 6px; font-size: 12px;';
    const volume = volumeOf(point);
    const pairs = [
      ['Open', this.formatPrice(point.open)],
      ['High', this.formatPrice(point.high)],
      ['Low', this.formatPrice(point.low)],
      ...(volume > 0 ? [['Volume', this.formatVolume(volume)]] : []),
    ];
    pairs.flat().forEach((text, index) => {
      const cell = grid.appendChild(document.createElement('span'));
      cell.textContent = text;
      cell.style.cssText = index % 2 === 0 ? 'opacity: 0.75' : 'text-align: end';
    });
    content.appendChild(grid);
    return content;
  }

  /** Lines through the active session, and its close as a tag on the price axis */
  private showCrosshair(point: CandlestickPoint, x: number, layout: CandleLayout): void {
    if (!this.marker) {
      return;
    }
    const { classPrefix: prefix, theme } = this.options;
    const color = themeColor(theme);
    const y = round(layout.price(point.close), 2);
    const line = { stroke: color, strokeDasharray: '2 3', opacity: 0.8 };
    const width = Math.max(0, this.nameRoom - 4);
    const text = fitLabel(this.formatPrice(point.close), width - 12, TICK_FONT_SIZE);
    this.marker.replaceChildren(
      createLine(x, 0, x, layout.height, line),
      createLine(0, y, layout.width, y, line),
      // The tag points at the axis and has one cut corner
      createPath(`M0 ${y}L-7 ${y - 9}H${-width + 6}L${-width} ${y - 3}V${y + 9}H-7Z`, {
        stroke: color,
        strokeWidth: 1,
        fill: uiColors.background,
        strokeLinejoin: 'miter',
      }),
      createText(-10, y, text, {
        fill: uiColors.tooltipText,
        fontSize: TICK_FONT_SIZE,
        textAnchor: 'end',
        className: `${prefix}__crosshair-label`,
      })
    );
  }

  // ==========================================================================
  // Legend
  // ==========================================================================

  /** Up and down as they are drawn: hollow and solid. Without sessions there is no legend */
  private directionLegend(): LegendLayout {
    const { legend, yAxis } = this.options;
    const names = legend.show && this.sessions.length > 0 ? ['Up', 'Down'] : [];
    const layout = layoutLegend(names, legend, this.options);
    if (!yAxis.show || !yAxis.label) {
      // A row along the top has its place in the padding, unless the title of the axis is there
      layout.inset.top = Math.max(0, layout.inset.top - LEGEND_ROW);
    }
    return layout;
  }

  private renderDirectionLegend(layout: LegendLayout): void {
    const { classPrefix: prefix, upTheme, downTheme } = this.options;
    const entries = [
      { name: 'Up', color: themeColor(upTheme), opacity: HOLLOW },
      { name: 'Down', color: themeColor(downTheme), opacity: 1 },
    ];
    this.chartArea?.appendChild(
      drawLegend(layout, entries, prefix, ({ color, opacity }, x, y) => {
        const icon = createPath(`M${x + 8} ${y - 7}v3m0 8v3M${x + 5} ${y - 4}h6v8h-6z`, {
          stroke: color,
          strokeWidth: 1.5,
          strokeLinecap: 'butt',
          strokeLinejoin: 'miter',
          fill: color,
          className: `${prefix}__legend-icon`,
        });
        icon.setAttribute('fill-opacity', String(opacity));
        return icon;
      })
    );
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  private summary(): string {
    const { sessions, missing } = this;
    if (sessions.length === 0) {
      return 'No data';
    }
    const first = sessions[0];
    const last = sessions[sessions.length - 1];
    const highest = sessions.reduce((best, session) => (session.high > best.high ? session : best));
    const lowest = sessions.reduce((best, session) => (session.low < best.low ? session : best));
    return [
      `${counted(sessions.length, 'session')}, ${this.sessionName(first)} to ${this.sessionName(last)}` +
        (missing > 0 ? `, ${missing} missing.` : '.'),
      `Opened at ${this.formatPrice(first.open)}, closed at ${this.formatPrice(last.close)}.`,
      `High ${this.formatPrice(highest.high)} (${this.sessionName(highest)}),`,
      `low ${this.formatPrice(lowest.low)} (${this.sessionName(lowest)}).`,
    ].join(' ');
  }

  /** Every session, also when neighbours are merged into one candle */
  protected override getTableData(): ChartDataTable {
    const { locale, xAxis, ariaLabel } = this.options;
    const withVolume = this.sessions.some((session) => volumeOf(session) > 0);
    return {
      caption: ariaLabel || 'Candlestick chart',
      headers: [
        xAxis.label || 'Session',
        'Open',
        'High',
        'Low',
        'Close',
        ...(withVolume ? ['Volume'] : []),
      ],
      rows: tableRows(this.sessions, (session) => [
        this.sessionName(session),
        ...pricesOf(session).map((price) => this.formatPrice(price)),
        ...(withVolume ? [formatNumber(volumeOf(session), locale)] : []),
      ]),
    };
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update the chart with new data
   * @param data - New sessions to display
   */
  update(data: CandlestickPoint[]): void {
    this.options.data = data;
    this.readSessions();
    this.requestEntryAnimation();
    this.render();
  }

  /**
   * Update chart configuration options. Data, themes, size and effects may all change.
   * @param options - Partial options object to merge with existing options
   */
  setOptions(options: Partial<CandlestickChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.requestEntryAnimation();
    }
    this.readSessions();
    this.refresh();
  }

  /**
   * Destroy the chart instance and clean up all resources
   */
  override destroy(): void {
    super.destroy();
    this.sessions = [];
    this.slots = [];
    this.marker = null;
  }
}

export default CandlestickChart;
