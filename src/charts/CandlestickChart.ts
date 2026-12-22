/**
 * CyberCore Charts - Candlestick Chart
 * SVG open/high/low/close chart with volume bars and gaps for missing sessions
 */

import { LEGEND } from '../constants';
import { fitLabel, formatNumber, textWidth } from '../utils/format';
import {
  clamp,
  createInvertedScale,
  createLinearScale,
  generateTicks,
  niceExtent,
  round,
  sum,
} from '../utils/math';
import {
  createGlowFilter,
  createGroup,
  createLine,
  createPath,
  createRect,
  createSVGElement,
  createText,
} from '../utils/svg';
import { themeColor, uiColors } from '../utils/theme';
import { coloredContent } from '../utils/Tooltip';

import { BaseChart } from './BaseChart';
import { mergeOptions } from './options';
import { formatX, isPresent } from './series';

import type {
  CandlestickChartOptions,
  CandlestickPoint,
  ChartPadding,
  ScaleFunction,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';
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
  ticks: number[];
}

const DEFAULT_OPTIONS: CandlestickDefaults = {
  width: 400,
  height: 300,
  padding: { top: 30, right: 20, bottom: 40, left: 60 },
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

const DAY = 86_400_000;
const TICK_FONT_SIZE = 11;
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
/** Keeps the blurred colours and dims them: a soft halo */
const BLOOM_MATRIX = '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.4 0';

// ============================================================================
// Sessions
// ============================================================================

function isComplete(point: CandlestickPoint): boolean {
  return [point.open, point.high, point.low, point.close].every(Number.isFinite);
}

/** Position of a session in time, or NaN for a label */
function timeOf(x: CandlestickPoint['x']): number {
  return typeof x === 'string' ? NaN : Number(x);
}

function volumeOf(point: CandlestickPoint): number {
  const { volume } = point;
  return typeof volume === 'number' && Number.isFinite(volume) && volume > 0 ? volume : 0;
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
  const { open, close } = point;
  const high = Math.max(open, point.high, point.low, close);
  const low = Math.min(open, point.high, point.low, close);
  return high === point.high && low === point.low ? point : { ...point, high, low };
}

/** Merges neighbouring sessions without losing an extreme */
function mergeSessions(sessions: CandlestickPoint[]): Candle {
  const first = sessions[0];
  if (sessions.length === 1) {
    return { point: first, sessions };
  }
  const last = sessions[sessions.length - 1];
  const point: CandlestickPoint = {
    x: first.x,
    open: first.open,
    high: sessions.reduce((high, session) => Math.max(high, session.high), -Infinity),
    low: sessions.reduce((low, session) => Math.min(low, session.low), Infinity),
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
  /** Shortest time between two sessions; NaN for labels */
  private interval = NaN;
  private marker: SVGGElement | null = null;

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
    const dims = this.validateDimensions(width, height, 'CandlestickChart');
    this.options.width = dims.width;
    this.options.height = dims.height;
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
    points.forEach((point, index) => {
      if (this.options.showGaps && index > 0) {
        const missing = this.missingBetween(points[index - 1].x, point.x, weekends);
        for (let i = 0; i < Math.min(missing, MAX_GAP); i++) {
          this.slots.push(null);
        }
      }
      if (isComplete(point)) {
        this.slots.push(this.sessions[next++]);
      } else if (this.options.showGaps) {
        this.slots.push(null);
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
    if (!this.defs) {
      return;
    }
    const { glow, theme } = this.options;
    this.addEffectDefinitions(glow, this.scanlinesEnabled());
    if (this.glowEnabled()) {
      // The shared glow has a hard edge, which would close the space between candles
      const config = typeof glow === 'object' ? glow : {};
      const bloom = createGlowFilter(this.ref('bloom'), theme, config);
      bloom.querySelector('feColorMatrix')?.setAttribute('values', BLOOM_MATRIX);
      this.defs.appendChild(bloom);
    }
    const hatch = createSVGElement('pattern', {
      id: this.ref('gap'),
      patternUnits: 'userSpaceOnUse',
      width: 6,
      height: 6,
      patternTransform: 'rotate(45)',
    });
    hatch.appendChild(createLine(0, 0, 0, 6, { stroke: uiColors.axis, strokeWidth: 1.5 }));
    this.defs.appendChild(hatch);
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
    const width = Math.max(0, this.options.width - padding.left - padding.right);
    const height = Math.max(0, this.options.height - padding.top - padding.bottom);
    const candles = this.candles(width);
    const layout = this.layOut(candles, width, height);

    const plot = createGroup(
      `${this.options.classPrefix}__plot`,
      `translate(${padding.left}, ${padding.top})`
    );
    this.chartArea.appendChild(plot);
    this.renderAxes(plot, candles, layout);
    this.renderGaps(plot, candles, layout);
    if (this.options.crosshair) {
      this.marker = createGroup(`${this.options.classPrefix}__crosshair`);
      this.marker.setAttribute('aria-hidden', 'true');
      this.marker.setAttribute('pointer-events', 'none');
      plot.appendChild(this.marker);
    }
    this.renderCandles(plot, candles, layout, animate);
    if (this.options.legend.show && this.sessions.length > 0) {
      this.renderDirectionLegend();
    }
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.updateAccessibility('Candlestick chart', this.summary());
  }

  private layOut(candles: Array<Slot<Candle>>, width: number, height: number): CandleLayout {
    const { yAxis, showVolume } = this.options;
    let low = Infinity;
    let high = -Infinity;
    let maxVolume = 0;
    for (const candle of candles) {
      if (candle) {
        low = Math.min(low, candle.point.low);
        high = Math.max(high, candle.point.high);
        maxVolume = Math.max(maxVolume, volumeOf(candle.point));
      }
    }
    if (low > high) {
      [low, high] = [0, 1];
    } else if (high - low < Math.abs(high) * 1e-9) {
      // Too close for ticks: the steps between them would vanish in rounding
      low = high;
    }
    const [niceLow, niceHigh] = niceExtent(low, high, yAxis.ticks);
    const min = yAxis.min ?? niceLow;
    const max = yAxis.max ?? niceHigh;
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
      ticks: generateTicks(min, max, yAxis.ticks).filter(
        (tick) => tick >= min - 1e-9 && tick <= max + 1e-9
      ),
    };
  }

  // ==========================================================================
  // Axes
  // ==========================================================================

  private renderAxes(plot: SVGGElement, candles: Array<Slot<Candle>>, layout: CandleLayout): void {
    const { classPrefix: prefix, xAxis, yAxis } = this.options;
    const { width, height, priceHeight, volumeHeight } = layout;
    const padding = this.options.padding as ChartPadding;
    const group = createGroup(`${prefix}__axes`);
    group.setAttribute('aria-hidden', 'true');
    const label = (x: number, y: number, text: string, anchor: 'middle' | 'end') =>
      createText(
        x,
        y,
        anchor === 'end' ? fitLabel(text, padding.left - 12, TICK_FONT_SIZE) : text,
        {
          fill: uiColors.text,
          fontSize: TICK_FONT_SIZE,
          className: `${prefix}__tick-label`,
          textAnchor: anchor,
          title: text,
        }
      );

    if (yAxis.show) {
      group.appendChild(createLine(0, 0, 0, height, { stroke: uiColors.axis }));
      for (const tick of layout.ticks) {
        const y = layout.price(tick);
        if (yAxis.showGrid) {
          group.appendChild(
            createLine(0, y, width, y, { stroke: uiColors.grid, strokeDasharray: '4 4' })
          );
        }
        if (yAxis.showLabels) {
          group.appendChild(
            label(-10, y, yAxis.formatLabel?.(tick) ?? this.formatPrice(tick), 'end')
          );
        }
      }
      if (volumeHeight > 0 && yAxis.showLabels) {
        const top = priceHeight + VOLUME_GAP;
        group.append(
          createLine(0, top, width, top, { stroke: uiColors.grid }),
          label(-10, Math.min(top + 6, height), this.formatVolume(layout.maxVolume), 'end')
        );
      }
    }
    if (xAxis.show) {
      group.appendChild(createLine(0, height, width, height, { stroke: uiColors.axis }));
      this.xTicks(candles, layout).forEach(({ x, text }) => {
        if (xAxis.showGrid) {
          group.appendChild(
            createLine(x, 0, x, height, { stroke: uiColors.grid, strokeDasharray: '4 4' })
          );
        }
        if (xAxis.showLabels) {
          group.append(
            createLine(x, height, x, height + 4, { stroke: uiColors.axis }),
            label(x, height + 20, text, 'middle')
          );
        }
      });
    }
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
      return xAxis.formatLabel?.(typeof x === 'number' ? x : text) ?? text;
    });
    const widest = texts.reduce((w, text) => Math.max(w, textWidth(text, TICK_FONT_SIZE)), 0);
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
    if (point.label) {
      return point.label;
    }
    return point.x instanceof Date && this.isIntraday()
      ? new Intl.DateTimeFormat(this.options.locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(point.x)
      : formatX(point.x, this.options.locale);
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
      path.setAttribute('fill-opacity', '0.45');
      path.setAttribute('aria-hidden', 'true');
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
    if (this.glowEnabled()) {
      group.setAttribute('filter', this.url('bloom'));
    }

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
        this.fadeIn(mark, this.staggerDelay(index, candles.length));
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
    const shape = createSVGElement('path', {
      class: `${this.options.classPrefix}__candle-body`,
      d:
        `M${center} ${high}V${top}M${center} ${round(top + height, 2)}V${Math.max(low, round(top + height, 2))}` +
        `M${x} ${top}h${width}v${height}h${-width}z`,
      'fill-opacity': this.isUp(point) ? HOLLOW : 1,
      'stroke-linejoin': 'miter',
    });
    return shape;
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
    rect.setAttribute('fill-opacity', String(this.isUp(point) ? HOLLOW : 0.55));
    rect.setAttribute('stroke-opacity', '0.55');
    rect.setAttribute('stroke-width', '1');
    return rect;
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
    const prices =
      `open ${this.formatPrice(point.open)}, high ${this.formatPrice(point.high)}, ` +
      `low ${this.formatPrice(point.low)}, close ${this.formatPrice(point.close)}`;
    this.addItem({
      element: mark,
      label:
        `${name}: ${this.isUp(point) ? 'up' : 'down'}, ${prices}` +
        (volume > 0 ? `, volume ${formatNumber(volume, this.options.locale)}` : ''),
      enter: (event) => {
        this.showCrosshair(point, x, layout);
        this.emit('barHover', {
          type: 'barHover',
          target: mark,
          data: { point, sessions },
          originalEvent: event,
        });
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
      activate: (event) =>
        this.emit('barClick', {
          type: 'barClick',
          target: mark,
          data: { point, sessions },
          originalEvent: event,
        }),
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
    const rows = [
      ['Open', this.formatPrice(point.open)],
      ['High', this.formatPrice(point.high)],
      ['Low', this.formatPrice(point.low)],
      ...(volume > 0 ? [['Volume', this.formatVolume(volume)]] : []),
    ];
    for (const [term, value] of rows) {
      const termElement = document.createElement('span');
      termElement.textContent = term;
      termElement.style.opacity = '0.75';
      const valueElement = document.createElement('span');
      valueElement.textContent = value;
      valueElement.style.textAlign = 'end';
      grid.append(termElement, valueElement);
    }
    content.appendChild(grid);
    return content;
  }

  /** Lines through the active session, and its close as a tag on the price axis */
  private showCrosshair(point: CandlestickPoint, x: number, layout: CandleLayout): void {
    if (!this.marker) {
      return;
    }
    const { classPrefix: prefix, theme } = this.options;
    const padding = this.options.padding as ChartPadding;
    const color = themeColor(theme);
    const y = clamp(round(layout.price(point.close), 2), 0, layout.priceHeight);
    const line = { stroke: color, strokeDasharray: '2 3', opacity: 0.8 };
    const width = Math.max(0, padding.left - 4);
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

  /** Up and down as they are drawn: hollow and solid */
  private renderDirectionLegend(): void {
    const { classPrefix: prefix, width, upTheme, downTheme } = this.options;
    const group = createGroup(`${prefix}__legend`);
    group.setAttribute('aria-hidden', 'true');
    const y = LEGEND.TOP_MARGIN;
    const entries = [
      { name: 'Up', color: themeColor(upTheme), opacity: HOLLOW },
      { name: 'Down', color: themeColor(downTheme), opacity: 1 },
    ];
    let x = width - (this.options.padding.right ?? 0);
    for (const { name, color, opacity } of entries.reverse()) {
      x -= textWidth(name, TICK_FONT_SIZE);
      const text = createText(x, y, name, {
        fill: uiColors.text,
        fontSize: TICK_FONT_SIZE,
        textAnchor: 'start',
        className: `${prefix}__legend-text`,
      });
      x -= 12;
      const icon = createPath(`M${x} ${y - 7}v3m0 8v3M${x - 3} ${y - 4}h6v8h-6z`, {
        stroke: color,
        strokeWidth: 1.5,
        strokeLinecap: 'butt',
        strokeLinejoin: 'miter',
        fill: color,
        className: `${prefix}__legend-icon`,
      });
      icon.setAttribute('fill-opacity', String(opacity));
      x -= 20;
      group.append(icon, text);
    }
    this.chartArea?.appendChild(group);
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  private summary(): string {
    const { sessions, slots } = this;
    if (sessions.length === 0) {
      return 'No data';
    }
    const first = sessions[0];
    const last = sessions[sessions.length - 1];
    const highest = sessions.reduce((best, session) => (session.high > best.high ? session : best));
    const lowest = sessions.reduce((best, session) => (session.low < best.low ? session : best));
    const missing = slots.length - sessions.length;
    return [
      `${sessions.length} sessions, ${this.sessionName(first)} to ${this.sessionName(last)}` +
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
      rows: this.sessions.map((session) => [
        this.sessionName(session),
        ...[session.open, session.high, session.low, session.close].map((price) =>
          this.formatPrice(price)
        ),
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
