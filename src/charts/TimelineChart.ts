/**
 * CyberCore Charts - Timeline Chart
 * SVG timeline: lanes of items with a start and an end, for incidents, deploys, shifts, plans,
 * traces and uptime
 */

import { drawAnnotations } from '../features/annotations';
import { counted, tableRows } from '../utils/a11y';
import { dateText, fitLabel, formatNumber, textWidth, widestText } from '../utils/format';
import { clamp, extent, round } from '../utils/math';
import {
  createCircle,
  createGroup,
  createLine,
  createLinearGradient,
  createOverlay,
  createPath,
  createRect,
  createSVGElement,
  createText,
  setAttributes,
} from '../utils/svg';
import { prefersHighContrast, safeColor, seriesColor, themeColor, uiColors } from '../utils/theme';
import { dataPointContent } from '../utils/Tooltip';

import { axisTitles } from './axes';
import { BaseChart } from './BaseChart';
import { drawLegend, layoutLegend } from './legend';
import { bindArrowKeys } from './markers';
import { GROWN, HIDDEN, playEntry, SHOWN, SHRUNK } from './motion';
import { mergeOptions } from './options';
import { isPresent } from './series';
import { apart, NAME_GAP, TICK_FONT_SIZE, tickLabels, ticksWithin, timeTicks } from './ticks';
import { assignRows, barPath, DAY, durationText, MAX_TIME, toTime } from './timeline-layout';

import type {
  BandAnnotation,
  ChartTheme,
  LineAnnotation,
  TimelineChartOptions,
  TimelineEventData,
  TimelineItem,
  TimelineLane,
} from '../types';
import type { LabelSpot } from '../features/annotations';
import type { ChartDataTable } from '../utils/a11y';
import type { Clock } from '../utils/format';
import type { UndefaultedOptionKeys } from './series';
import type { BarShape } from './timeline-layout';

// ============================================================================
// Types and Defaults
// ============================================================================

type TimelineDefaults = Required<
  Omit<
    TimelineChartOptions,
    'data' | 'now' | 'statuses' | 'annotations' | 'formatValue' | UndefaultedOptionKeys
  >
>;
type ResolvedTimelineOptions = TimelineDefaults & TimelineChartOptions;

/** An item with a place in time */
interface Entry {
  item: TimelineItem;
  lane: number;
  name: string;
  start: number;
  /** NaN for an item that runs on to the end of the axis */
  end: number;
  /** Without an end, and running: `now` has come to its start, or is not known */
  open: boolean;
  /** Without an end, and later than `now` */
  planned: boolean;
  milestone: boolean;
  color: string;
  status: string;
}

/** An entry on the screen, in plot coordinates */
interface Mark extends Entry, BarShape {
  /** Share of the drawn part that is done; undefined without progress */
  done: number | undefined;
}

interface Tick {
  value: number;
  text: string;
}

/** The types of ES2020 do not have `formatRange` yet; the browsers do */
type RangeFormat = Intl.DateTimeFormat & { formatRange(start: number, end: number): string };

/** Geometry of one render */
interface Layout {
  left: number;
  width: number;
  height: number;
  column: boolean;
  /** The one day that all of the axis is in, if any */
  day: string;
  /** Axis range; not a number without anything to show */
  from: number;
  to: number;
  lanes: Array<{ name: string; top: number; height: number; nameY: number }>;
  /** Marks that share a line, by start */
  rows: Mark[][];
}

const DEFAULT_OPTIONS: TimelineDefaults = {
  width: 400,
  height: 300,
  padding: { top: 20, right: 20, bottom: 40 },
  theme: 'accent',
  animate: true,
  animation: {
    enabled: true,
    duration: 600,
    easing: 'easeOutCubic',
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
  barHeight: 24,
  borderRadius: 0,
  showLabels: true,
  xAxis: {
    show: true,
    showGrid: true,
    showLabels: true,
    ticks: 6,
  },
  legend: {
    show: true,
    position: 'top',
    align: 'end',
  },
};

/** Below it a number is a quantity: as a timestamp it would be in the early seventies */
const FIRST_TIMESTAMP = 1e11;
/** Narrower charts write the lane names above the bars instead of beside them */
const MIN_COLUMN_WIDTH = 480;
/** Room for a name above its lane, and for the annotation labels above the first one */
const NAME_ROW = 16;
/** Lowest lane that has room for its name above the bars */
const MIN_HEADED = 36;
const ROW_GAP = 4;
const LABEL_INSET = 8;
/** Half the size of a milestone, and the room it takes in its row */
const MILESTONE = 7.5;
const MILESTONE_ROOM = 9.5;
/** Above this many items the chart fades in as one, without the glow */
const MAX_DETAILED = 800;
/** Fill opacity at rest and in use. Text keeps 4.5:1 on a bar */
const SOLID = [0.9, 1] as const;
const TRANSLUCENT = [0.28, 0.4] as const;
const OUTLINED = [0.08, 0.2] as const;

/** Looks of a bar that grows from its start */
const FLAT = { opacity: '0', transform: 'scaleX(0)' };
const LONG = { opacity: '1', transform: 'scaleX(1)' };

/** Colour that a lane, a status or an item sets, else the inherited one */
function paint(look: { color?: string; theme?: ChartTheme }, inherited: string): string {
  const own = look.theme ? themeColor(look.theme) : inherited;
  return look.color ? safeColor(look.color, own) : own;
}

/** Coordinates are written to the hundredth of a pixel */
function n(value: number): number {
  return round(value, 2);
}

/** Name of a lane or an item: data may have none, or a number */
function nameOf({ label }: { label?: string }): string {
  return isPresent(label) ? String(label) : '';
}

function byLane(a: Entry, b: Entry): number {
  return a.lane - b.lane || a.start - b.start;
}

function isSameDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

function isMidnight(time: number): boolean {
  return new Date(time).setHours(0, 0, 0, 0) === time;
}

// ============================================================================
// TimelineChart Class
// ============================================================================

export class TimelineChart extends BaseChart<ResolvedTimelineOptions, TimelineLane[]> {
  private lanes: TimelineLane[] = [];
  /** By lane, then by start */
  private entries: Entry[] = [];
  /** By status, in the order of the legend */
  private statuses = new Map<string, { name: string; color: string }>();
  private isTime = false;
  private now = NaN;
  private clock: Clock = 0;
  private formats: RangeFormat[] = [];
  /** Stripes of the current render, by colour */
  private patterns = new Map<string, string>();
  /** Drawn items, in the order of `items` */
  private marks: Mark[] = [];

  constructor(container: HTMLElement | string, options: TimelineChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 400, height: 300 });
    this.applyDimensions();
    this.readData();
    const { classPrefix, width, height } = this.options;
    const svg = this.createRoot(`${classPrefix} ${classPrefix}--timeline`, width, height);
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
    const { width, height } = this.options;
    Object.assign(this.options, this.validateDimensions(width, height, 'TimelineChart'));
  }

  /** Reads the moments of the items, and drops the items without a place in time */
  private readData(): void {
    const { data, now, statuses = {}, theme, xAxis } = this.options;
    this.lanes = (data ?? []).filter(isPresent);
    const items = this.lanes.flatMap((lane, index) =>
      (lane.items ?? []).filter(isPresent).map((item) => ({ item, lane: index }))
    );

    const isTimestamp = (time: unknown) =>
      typeof time === 'number'
        ? Math.abs(time) >= FIRST_TIMESTAMP && Math.abs(time) <= MAX_TIME
        : isPresent(time);
    this.isTime = xAxis.scale
      ? xAxis.scale === 'time'
      : [now, xAxis.min, xAxis.max].some(isTimestamp) ||
        items.some(({ item }) => isTimestamp(item.start) || isTimestamp(item.end));
    this.now = this.moment(now);

    const looks = new Map(Object.entries(statuses));
    this.statuses.clear();
    for (const status of [...looks.keys(), ...items.map(({ item }) => item.status)]) {
      if (status && !this.statuses.has(status)) {
        const look = looks.get(status) ?? {};
        this.statuses.set(status, {
          name: look.label ?? status,
          color: paint(look, seriesColor(this.statuses.size, theme)),
        });
      }
    }

    // Dates alone while everything starts and ends at midnight, seconds when something lasts less
    // than a minute
    this.clock = 0;
    this.formats = [];
    this.entries = items.flatMap(({ item, lane }): Entry[] => {
      const endless = !isPresent(item.end);
      let start = this.moment(item.start);
      let end = !endless ? this.moment(item.end) : this.now >= start ? this.now : NaN;
      if (Number.isNaN(start) || (!endless && Number.isNaN(end))) {
        return [];
      }
      if (end < start) {
        [start, end] = [end, start];
      }
      if (end > start && end - start < 6e4) {
        this.clock = 2;
      } else if (!isMidnight(start) || !(endless || isMidnight(end))) {
        this.clock ||= 1;
      }
      const status = this.statuses.get(item.status ?? '');
      const color = status?.color ?? paint(this.lanes[lane], themeColor(theme));
      return [
        {
          item,
          lane,
          name: nameOf(item),
          start,
          end,
          open: endless && !(this.now < start),
          planned: endless && this.now < start,
          milestone: !endless && start === end,
          color: paint(item, color),
          status: status?.name ?? '',
        },
      ];
    });
    this.entries.sort(byLane);
  }

  /** Where a moment is on this axis; NaN when it is none */
  private moment(value: unknown): number {
    const time = toTime(value);
    return Math.abs(time) <= (this.isTime ? MAX_TIME : 1e300) ? time : NaN;
  }

  private momentsOf({ x }: LineAnnotation | BandAnnotation): number[] {
    return [x].flat().map((time) => this.moment(time));
  }

  // ==========================================================================
  // Texts
  // ==========================================================================

  /** Text of a moment, or of the time from one to another */
  private when(start: number, end = start, clock = this.clock): string {
    const { locale, formatValue } = this.options;
    if (!this.isTime) {
      const write = (value: number) => formatValue?.(value) ?? formatNumber(value, locale);
      return start === end ? write(start) : `${write(start)} – ${write(end)}`;
    }
    this.formats[clock] ??= new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: ([undefined, 'short', 'medium'] as const)[clock],
    }) as RangeFormat;
    return this.formats[clock].formatRange(start, end);
  }

  private duration({ start, end }: Entry): string {
    if (!(end > start)) {
      return '';
    }
    return this.isTime ? durationText(start, end, this.options.locale) : this.when(end - start);
  }

  /** Share of an item that is done; undefined when it has none */
  private share({ item }: Entry): number | undefined {
    const { progress } = item;
    return typeof progress === 'number' && progress >= 0 && isPresent(item.end)
      ? Math.min(1, progress)
      : undefined;
  }

  private percentage(entry: Entry): string {
    const share = this.share(entry);
    return share === undefined
      ? ''
      : `${formatNumber(round(share * 100, 1), this.options.locale)}%`;
  }

  // ==========================================================================
  // Layout
  // ==========================================================================

  /** Start and end of the axis: what `xAxis` says, else the data, `now` and the annotations */
  private range(width: number): [number, number] {
    const { entries, isTime, options } = this;
    const [min, max] = [options.xAxis.min, options.xAxis.max].map((time) => this.moment(time));
    const marked = (options.annotations ?? []).flatMap((annotation) => this.momentsOf(annotation));
    const times = [
      this.now,
      min,
      max,
      ...marked,
      ...entries.flatMap(({ start, end }) => [start, end]),
    ].filter(Number.isFinite);
    if (times.length === 0) {
      return [NaN, NaN];
    }
    let [from, to] = extent(times);
    const lone = from === to;
    const spread = lone ? (isTime ? DAY : Math.abs(from) / 5 || 2) : to - from;
    // A milestone at the edge is seen whole, an item without an end is seen running
    const room = entries.some(({ milestone }) => milestone) ? Math.min(12, width / 4) : 0;
    const pad = lone ? spread / 2 : (spread * room) / (width - room * 2 || 1);
    from -= pad;
    to += Math.max(pad, entries.some(({ end }) => Number.isNaN(end)) ? spread * 0.08 : 0);
    if (!Number.isNaN(min)) {
      from = min;
    }
    if (!Number.isNaN(max)) {
      to = max;
    }
    // Next to a large number, one more is the same number
    return from < to
      ? [from, to]
      : [to, from === to ? to + Math.max(1, Math.abs(to) / 1e13) : from];
  }

  /** Places the lanes, and the items in rows of their lane so that none covers another */
  private arrange(before: number, after: number, height: number): Layout {
    const { width: full, padding, barHeight: highest, locale } = this.options;
    const names = this.lanes.map(nameOf);
    const share = height / names.length;
    const column = isPresent(padding.left) || full >= MIN_COLUMN_WIDTH || share < MIN_HEADED;
    // Hours do not say of which day they are: the axis names it under the lanes
    const [first, last] = this.range(full);
    const day = this.isTime && isSameDay(first, last) ? dateText(first, locale) : '';
    const widest = Math.ceil(widestText([...names, day], TICK_FONT_SIZE));
    const nameRoom = Math.min(widest + NAME_GAP * 2, full / 3);
    const left = before + (padding.left ?? (column ? nameRoom : NAME_GAP));
    const width = Math.max(0, full - left - after);
    const [from, to] = this.range(width);
    const own: Mark[][] = names.map(() => []);
    const spans: Array<Array<[number, number]>> = names.map(() => []);
    for (const entry of this.entries) {
      const { start, planned, lane } = entry;
      const end = !isPresent(entry.item.end) && !(entry.end < to) ? to : entry.end;
      // A milestone, or an item that starts at `now`
      const moment = start === entry.end;
      if (moment ? start >= from && start <= to : start < to && end > from) {
        const share = this.share(entry);
        const [x, x2, doneTo] = [start, end, start + (end - start) * (share ?? 0)].map((time) =>
          clamp(((time - from) / (to - from)) * width, 0, width)
        );
        const shape = { x, y: 0, width: x2 - x, height: 0 };
        const cutEnd = planned || entry.end > to;
        const done = share === undefined ? share : (doneTo - x) / (x2 - x || 1);
        own[lane].push({ ...entry, ...shape, cutStart: start < from, cutEnd, done });
        // Not `x + width`, which can round to more than the start of the item that follows
        const until = moment ? x + 1 : x2;
        spans[lane].push(entry.milestone ? [x - MILESTONE_ROOM, x + MILESTONE_ROOM] : [x, until]);
      }
    }
    const rows = own.map((marks, lane) => {
      const lines: Mark[][] = [];
      assignRows(spans[lane]).forEach((row, i) => (lines[row] ??= []).push(marks[i]));
      // An empty lane is as high as one with a single row
      return lines.length > 0 ? lines : [[]];
    });
    const count = rows.flat().length;
    const nameRow = column ? 0 : NAME_ROW;
    const free = height - names.length * (nameRow + Math.min(8, share / 4));
    const rowHeight = clamp(free / count, 0, Math.max(1, highest) + ROW_GAP);
    const barHeight = Math.max(1, rowHeight - Math.min(ROW_GAP, rowHeight / 5));
    // What the rows leave free is shared by the lanes
    const margin = share - nameRow - (count * rowHeight) / names.length;
    let bottom = 0;
    const lanes = rows.map((lines, i) => {
      const top = bottom;
      const first = top + margin / 2 + nameRow;
      lines.forEach((marks, row) =>
        marks.forEach((mark) => {
          mark.y = first + (row + 0.5) * rowHeight - barHeight / 2;
          mark.height = barHeight;
        })
      );
      bottom += nameRow + margin + lines.length * rowHeight;
      return {
        name: names[i],
        top,
        height: bottom - top,
        nameY: column ? (top + bottom) / 2 : first - nameRow / 2,
      };
    });
    return { left, width, height, column, day, from, to, lanes, rows: rows.flat() };
  }

  // ==========================================================================
  // Rendering
  // ==========================================================================

  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
  }

  render(): void {
    if (!this.svg) {
      return;
    }
    const animate = this.takeEntryAnimation();
    this.resetItems();
    this.patterns.clear();
    this.chartArea?.remove();
    const { classPrefix: prefix, legend: config, annotations = [] } = this.options;
    this.chartArea = createGroup(`${prefix}__area`);
    this.svg.appendChild(this.chartArea);

    const used = new Set(this.entries.map(({ item }) => item.status));
    const entries = [...this.statuses]
      .filter(([status]) => config.show && used.has(status))
      .map(([, look]) => look);
    const legend = layoutLegend(
      entries.map(({ name }) => name),
      config,
      this.options
    );
    const { inset } = legend;
    const own = this.getPadding();
    // The labels of annotations stand above the first lane
    const lift = annotations.some(({ label }) => label) ? NAME_ROW : 0;
    const top = own.top + inset.top + lift;
    const right = own.right + inset.right;
    const height = Math.max(0, this.options.height - top - own.bottom - inset.bottom);
    const layout = this.arrange(inset.left, right, height);
    const { left, width, from, to, rows } = layout;
    const position = (time: number) => ((time - from) / (to - from)) * width;
    this.marks = rows.flat().sort(byLane);

    const plot = createGroup(`${prefix}__plot`, `translate(${n(left)}, ${top})`);
    const paints = createSVGElement('defs');
    const now = createOverlay(`${prefix}__now`);
    const bars = createGroup(`${prefix}__bars`);
    const edges = createOverlay(`${prefix}__edges`);
    const labels = createOverlay(`${prefix}__labels`);
    const chip = this.drawNow(now, position(this.now), layout);
    // The names of the lanes are written over the grid
    plot.append(paints, this.drawAxis(layout, right, chip), this.drawLanes(layout));
    plot.append(now, bars, edges, labels);
    this.chartArea.append(
      plot,
      drawLegend(legend, entries, prefix, ({ color }, x, y) =>
        createRect(x + 4, y - 4, 8, 8, { fill: color, className: `${prefix}__legend-icon` })
      )
    );

    // Bars are translucent: with the grid behind them their names would be hard to read
    let surface = '';
    this.marks.forEach((mark) => {
      surface += this.drawMark(mark, paints, bars, edges);
    });
    const backing = createPath(surface, { fill: uiColors.background, stroke: 'none' });
    now.appendChild(backing);
    if (!prefersHighContrast(this.container)) {
      bars.setAttribute('stroke-opacity', '0.85');
    }
    if (this.marks.length <= MAX_DETAILED) {
      this.applyGlow(bars);
      this.applyGlow(edges);
    }
    const spots = this.drawLabels(labels, rows, width + right - ROW_GAP);
    if (annotations.length > 0) {
      const [behind, above] = drawAnnotations(
        annotations,
        {
          width,
          height: height + lift,
          flipped: false,
          value: () => NaN,
          slot: (x) => {
            const at = position(this.moment(x));
            return [at, at, at];
          },
        },
        `${prefix}__annotation`,
        `translate(0, ${-lift})`,
        spots.map(([x, y, length]) => [x, y + lift, length])
      );
      now.before(behind);
      labels.before(above);
    }
    if (animate) {
      this.animateMarks(bars, [backing, edges, labels], width);
    }
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.updateAccessibility('Timeline', this.summary(), this.annotationSummary(layout));
  }

  /** Bands and names of the lanes */
  private drawLanes({ lanes, width, left, column }: Layout): SVGGElement {
    const prefix = this.options.classPrefix;
    // Not an overlay: a name that is cut shows whole under the pointer
    const group = createGroup(`${prefix}__lanes`);
    group.setAttribute('aria-hidden', 'true');
    lanes.forEach(({ top, height }, i) => {
      if (i % 2 === 0) {
        group.appendChild(
          createRect(-left, n(top), width + left, n(height), {
            fill: uiColors.grid,
            opacity: 0.35,
            className: `${prefix}__lane`,
          })
        );
      }
    });
    // Lanes lower than a line of text cannot all have their name
    const written = apart(lanes, (a, b) => b.nameY - a.nameY > TICK_FONT_SIZE);
    const room = column ? left - NAME_GAP * 2 : width;
    // A column that the page made too narrow for a few letters has none
    for (const { nameY, name } of room > TICK_FONT_SIZE * 2 ? written : []) {
      const text = fitLabel(name, room, TICK_FONT_SIZE);
      group.appendChild(
        createText(column ? NAME_GAP - left : 0, n(nameY), text, {
          fill: uiColors.text,
          fontSize: TICK_FONT_SIZE,
          fontWeight: 600,
          textAnchor: 'start',
          className: `${prefix}__lane-label`,
          title: name,
        })
      );
    }
    return group;
  }

  /** Ticks at round moments, fewer of them until their labels are clear of each other */
  private ticks({ from, to, width }: Layout): Tick[] {
    const { xAxis, locale, formatValue } = this.options;
    const half = ({ text }: Tick) => textWidth(text, TICK_FONT_SIZE) / 2 + 4;
    let ticks: Tick[] = [];
    for (let count = clamp(xAxis.ticks ?? 6, 1, 100); count >= 1; count--) {
      if (this.isTime) {
        // An hour that the clocks skip is the same moment as the next one
        ticks = timeTicks(from, to, count, locale);
      } else {
        const values = ticksWithin(from, to, count);
        const room = width / Math.max(1, values.length) - 10;
        const texts = tickLabels(values, room, locale, formatValue);
        ticks = values.map((value, i) => ({ value, text: texts[i] }));
      }
      for (const tick of xAxis.showLabels ? ticks : []) {
        const value = this.isTime ? new Date(tick.value) : tick.value;
        tick.text = xAxis.formatLabel?.(value) ?? tick.text;
      }
      const clear = apart(
        ticks,
        (a, b) => ((b.value - a.value) / (to - from)) * width >= half(a) + half(b)
      );
      if (clear.length === ticks.length) {
        break;
      }
    }
    return ticks;
  }

  /**
   * @param right - Room beside the plot
   * @param chip - Where the axis shows the current moment
   */
  private drawAxis(layout: Layout, right: number, chip: [number, number]): SVGGElement {
    const { classPrefix: prefix, xAxis } = this.options;
    const { from, to, left, width, height, column, day } = layout;
    const group = createOverlay(`${prefix}__x-axis`);
    if (!xAxis.show) {
      return group;
    }
    const label = (x: number, text: string, look: object) =>
      group.appendChild(
        createText(n(x), height + 16, text, {
          fill: uiColors.text,
          fontSize: TICK_FONT_SIZE,
          className: `${prefix}__tick-label`,
          ...look,
        })
      );
    // The day stands left of the plot, where the label of a tick at its start would reach
    const dayEnd = NAME_GAP - left + textWidth(day, TICK_FONT_SIZE);
    const named = column && day && dayEnd <= 0;
    if (named && xAxis.showLabels) {
      label(NAME_GAP - left, day, { fill: uiColors.textMuted, textAnchor: 'start' });
    }
    for (const { value, text } of this.ticks(layout)) {
      const x = n(((value - from) / (to - from)) * width);
      if (xAxis.showGrid) {
        group.appendChild(
          createLine(x, 0, x, height, {
            stroke: uiColors.grid,
            strokeDasharray: '4 4',
            className: `${prefix}__grid-line`,
          })
        );
      }
      const half = textWidth(text, TICK_FONT_SIZE) / 2 + 2;
      const middle = clamp(x, half - left, Math.max(half - left, width + right - half));
      const free =
        !(middle + half > chip[0] && middle - half < chip[1]) &&
        !(named && middle - half < dayEnd + LABEL_INSET);
      if (xAxis.showLabels && free) {
        label(middle, text, {});
      }
    }
    group.append(
      createPath(`M${n(-left)} ${height}H${width}`, {
        stroke: uiColors.axis,
        strokeWidth: 1,
        className: `${prefix}__axis-line`,
      }),
      ...axisTitles({ show: true, label: xAxis.label }, {}, width, height, prefix)
    );
    return group;
  }

  /**
   * The current moment: a line across the lanes, with its time on the axis
   * @returns the part of the axis that the time takes
   */
  private drawNow(group: SVGGElement, x: number, layout: Layout): [number, number] {
    const { xAxis, locale } = this.options;
    const { from, to, width, height } = layout;
    if (!(x >= 0 && x <= width)) {
      return [NaN, NaN];
    }
    const at = n(x);
    const color = uiColors.tooltipText;
    group.append(
      createLine(at, 0, at, height, { stroke: color, strokeWidth: 1.5 }),
      createPath(`M${at - 5} -7h10l-5 7Z`, { fill: color, stroke: 'none' })
    );
    if (!xAxis.show || !xAxis.showLabels) {
      return [NaN, NaN];
    }
    const text =
      this.isTime && !isMidnight(this.now)
        ? dateText(this.now, locale, 1, isSameDay(from, to) ? 'time' : 'day')
        : this.when(this.now, this.now, 0);
    const half = n(textWidth(text, TICK_FONT_SIZE) / 2 + 6);
    const middle = n(clamp(x, half, Math.max(half, width - half)));
    group.append(
      createPath(`M${middle - half} ${height + 7}h${half * 2 - 5}l5 5v13h${-half * 2}Z`, {
        fill: uiColors.background,
        stroke: color,
        strokeWidth: 1,
        strokeLinejoin: 'miter',
      }),
      createText(middle, height + 16, text, { fill: color, fontSize: TICK_FONT_SIZE })
    );
    return [middle - half, middle + half];
  }

  /** Stripes for the items that are still running, one pattern per colour */
  private stripes(paints: SVGDefsElement, color: string): string {
    const id = this.patterns.get(color) ?? `stripes-${this.patterns.size}`;
    if (!this.patterns.has(color)) {
      this.patterns.set(color, id);
      const pattern = createSVGElement('pattern', {
        id: this.ref(id),
        patternUnits: 'userSpaceOnUse',
        patternTransform: 'rotate(45)',
        width: 8,
        height: 8,
      });
      pattern.append(
        createRect(0, 0, 8, 8, { fill: color, opacity: 0.14 }),
        createRect(0, 0, 4, 8, { fill: color, opacity: 0.26 })
      );
      paints.appendChild(pattern);
    }
    return this.url(id);
  }

  /** Fill that is strong up to the share of an item that is done */
  private progress(paints: SVGDefsElement, { color, x, width }: Mark, share: number): string {
    const id = `progress-${paints.childElementCount}`;
    const done = `${n(share * 100)}%`;
    const gradient = createLinearGradient(this.ref(id), [
      { offset: '0%', color, opacity: 0.28 },
      { offset: done, color, opacity: 0.42 },
      { offset: done, color, opacity: 0.12 },
    ]);
    setAttributes(gradient, {
      gradientUnits: 'userSpaceOnUse',
      x1: n(x),
      x2: n(x + width),
      y1: 0,
      y2: 0,
    });
    paints.appendChild(gradient);
    return this.url(id);
  }

  /** Draws an item and returns its outline */
  private drawMark(
    mark: Mark,
    paints: SVGDefsElement,
    bars: SVGGElement,
    edges: SVGGElement
  ): string {
    const { classPrefix: prefix, borderRadius } = this.options;
    const { color, x, y, width, height, milestone, open, planned, cutEnd, done } = mark;
    const middle = y + height / 2;
    const size = n(clamp(height / 2, 2, MILESTONE));
    const solid = milestone || width < 3;
    // A hairline keeps items apart that follow each other
    const length = Math.max(1, width - (open || planned ? 0 : Math.min(1, width / 5)));
    const outline = milestone
      ? `M${n(x)} ${n(middle - size)}l${size} ${size}l${-size} ${size}l${-size} ${-size}Z`
      : barPath({ ...mark, width: length }, borderRadius);
    const painted = !solid && (open || done !== undefined);
    const bar = createPath(outline, {
      fill: !painted
        ? color
        : open
          ? this.stripes(paints, color)
          : this.progress(paints, mark, done ?? 0),
      stroke: color,
      strokeWidth: width < 3 && !milestone ? 0 : 1,
      strokeLinejoin: 'miter',
      strokeDasharray: planned ? '5 3' : undefined,
      className: `${prefix}__bar${milestone ? ` ${prefix}__milestone` : ''}`,
    });
    bars.appendChild(bar);
    this.addMarkItem(bar, mark, planned ? OUTLINED : solid || painted ? SOLID : TRANSLUCENT);

    const edge = (at: number, strokeWidth: number, name: string) =>
      edges.appendChild(
        createLine(n(at), n(y), n(at), n(y + height), {
          stroke: color,
          strokeWidth,
          className: `${prefix}__${name}`,
        })
      );
    // Beyond the axis the item goes on: its end is not here
    if (open && !cutEnd) {
      edge(x + width, 2.5, 'live-edge');
      if (height > 9) {
        const dot = (radius: number, opacity: number) =>
          createCircle(n(x + width), n(middle), radius, { fill: color, opacity });
        edges.append(dot(6, 0.35), dot(3, 1));
      }
    } else if (done && done < 1 && painted) {
      edge(x + width * done, 1.5, 'progress-edge');
    }
    return outline;
  }

  /**
   * Writes each name in its bar, else after it, else before it, else nowhere.
   * @param end - Where a name has to end
   * @returns the places that the names take
   */
  private drawLabels(labels: SVGGElement, rows: Mark[][], end: number): LabelSpot[] {
    const spots: LabelSpot[] = [];
    const written: Array<[SVGTextElement, room: number]> = [];
    const size = TICK_FONT_SIZE;
    for (const row of this.options.showLabels ? rows : []) {
      let taken = 0;
      row.forEach((mark, i) => {
        const { x, y, width, height, open, name: text, milestone } = mark;
        const length = textWidth(text, size);
        const [before, after] = milestone ? [MILESTONE_ROOM, MILESTONE_ROOM] : [0, open ? 6 : 0];
        const right = x + width + after;
        const next = row[i + 1];
        const limit = next ? next.x - (next.milestone ? MILESTONE_ROOM : 0) - LABEL_INSET : end;
        const inside = length + LABEL_INSET * 2 <= width;
        const at = inside
          ? x + LABEL_INSET
          : right + 6 + length <= limit
            ? right + 6
            : x - before - 6 - length;
        const fits = at >= taken && height > size - (inside ? 0 : 2);
        taken = Math.max(right, fits ? at + length : 0) + LABEL_INSET;
        if (!text || !fits) {
          return;
        }
        const middle = n(y + height / 2);
        const label = createText(n(at), middle, text, {
          fill: inside ? uiColors.tooltipText : uiColors.text,
          fontSize: size,
          textAnchor: 'start',
          className: `${this.options.classPrefix}__bar-label`,
        });
        if (!inside) {
          // A halo in the surface colour keeps the name readable over lines
          setAttributes(label, {
            stroke: uiColors.background,
            'stroke-width': 4,
            'stroke-linejoin': 'round',
            'paint-order': 'stroke',
          });
        }
        labels.appendChild(label);
        spots.push([at + length / 2, middle, length]);
        written.push([label, (inside ? width : length) + LABEL_INSET]);
      });
    }
    // Widths are estimated: a name that the browser draws wider than its place goes away
    written
      .filter(([label, room]) => (label.getComputedTextLength?.() ?? 0) > room)
      .forEach(([label]) => label.remove());
    return spots;
  }

  /** Bars grow from their start in the order of time, in whatever lane they are */
  private animateMarks(bars: SVGGElement, layers: SVGElement[], width: number): void {
    const { animation } = this.options;
    const { items, marks } = this;
    const run = (frame: () => void) => this.nextFrame(frame);
    if (marks.length > MAX_DETAILED) {
      playEntry(bars, HIDDEN, SHOWN, animation, animation.delay ?? 0, run);
    } else {
      marks.forEach(({ x, milestone }, i) => {
        const { element } = items[i];
        element.style.transformBox = 'fill-box';
        element.style.transformOrigin = milestone ? 'center' : 'left';
        const delay = this.staggerDelay((x / (width || 1)) * marks.length, marks.length);
        const [from, to] = milestone ? [SHRUNK, GROWN] : [FLAT, LONG];
        playEntry(element, from, to, animation, delay, run);
      });
    }
    const last = this.staggerDelay(marks.length, marks.length);
    layers.forEach((layer) => playEntry(layer, HIDDEN, SHOWN, animation, last, run));
  }

  // ==========================================================================
  // Interaction
  // ==========================================================================

  private addMarkItem(
    bar: SVGPathElement,
    entry: Entry,
    [rest, active]: readonly [number, number]
  ): void {
    const { item, name, color, start, end } = entry;
    const lane = this.lanes[entry.lane];
    const laneName = nameOf(lane);
    const facts = this.facts(entry);
    const light = (opacity: number) => bar.setAttribute('fill-opacity', String(opacity));
    const emit = (type: 'barHover' | 'barClick', originalEvent?: MouseEvent) =>
      this.emit<TimelineEventData>(type, {
        type,
        target: bar,
        data: { item, lane },
        originalEvent,
      });
    light(rest);
    this.addItem({
      element: bar,
      // The label changes with `now`
      key: `${laneName}, ${name}, ${start}`,
      label: [laneName, [name, ...facts.map(([, value]) => value)].filter(Boolean).join(', ')]
        .filter(Boolean)
        .join(': '),
      enter: (event) => {
        light(active);
        emit('barHover', event);
        const { formatter } = this.options.tooltip;
        const point = {
          x: this.isTime ? new Date(start) : start,
          y: end - start || 0,
          label: name || laneName,
          color,
          meta: { ...item.meta, ...item },
        };
        this.showTooltip(
          formatter
            ? formatter(point, { id: laneName, name: laneName, data: [] })
            : this.tooltipContent(entry, laneName, facts),
          bar,
          event
        );
      },
      leave: () => {
        light(rest);
        this.hideTooltip();
      },
      activate: (event) => emit('barClick', event),
    });
  }

  /** What there is to say about an item besides its name */
  private facts(entry: Entry): Array<[name: string, value: string]> {
    const { start, end, open, planned, status } = entry;
    const done = this.percentage(entry);
    const facts: Array<[string, string]> = [
      [
        'Time',
        open
          ? `since ${this.when(start)}, still running`
          : planned
            ? `from ${this.when(start)}, not started`
            : this.when(start, end),
      ],
      ['Duration', this.duration(entry)],
      ['Status', status],
      ['Progress', done && `${done} done`],
    ];
    // A tooltip has the time, also when `formatValue` returns nothing
    return facts.filter(([, value], i) => value || i === 0);
  }

  private tooltipContent(
    { name: own, color }: Entry,
    lane: string,
    [[name, value], ...rest]: Array<[string, string]>
  ): HTMLElement {
    const title = [lane, own].filter(Boolean).join(', ');
    const content = dataPointContent(title, color, name, value, 'square');
    for (const [key, text] of rest) {
      const row = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = text;
      row.append(`${key}: `, strong);
      content.appendChild(row);
    }
    return content;
  }

  /** Left and right stay in the lane; up and down go to the closest item of the next lane with any */
  private neighbour(index: number, key: string): number {
    const { marks } = this;
    const from = marks[index];
    const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      return marks[index + step]?.lane === from.lane ? index + step : index;
    }
    let next = index;
    while (marks[next]?.lane === from.lane) {
      next += step;
    }
    const lane = marks[next]?.lane;
    const centre = from.x + from.width / 2;
    const away = ({ x, width }: Mark) => Math.max(x - centre, centre - x - width, 0);
    let best = marks[next] ? next : index;
    for (; marks[next] && marks[next].lane === lane; next += step) {
      best = away(marks[next]) < away(marks[best]) ? next : best;
    }
    return best;
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  private summary(): string {
    const { entries, now } = this;
    const count = `${counted(this.lanes.length, 'lane')}, ${counted(entries.length, 'item')}`;
    if (entries.length === 0) {
      return `${count}.`;
    }
    const span = extent(
      entries.flatMap(({ start, end }) => [start, Number.isNaN(end) ? start : end])
    );
    const running = entries.filter(({ open }) => open).length;
    const planned = entries.filter((entry) => entry.planned).length;
    const counts = new Map([...this.statuses.values()].map(({ name }) => [name, 0]));
    for (const { status } of entries) {
      if (status) {
        counts.set(status, (counts.get(status) ?? 0) + 1);
      }
    }
    const statuses = [...counts].filter(([, items]) => items > 0).map((pair) => pair.join(': '));
    return `${[
      `${count}, ${this.when(...span)}`,
      running && `${running} still running`,
      planned && `${planned} not started`,
      statuses.join(', '),
      Number.isFinite(now) && `Now: ${this.when(now, now, isMidnight(now) ? 0 : 1)}`,
    ]
      .filter(Boolean)
      .join('. ')}.`;
  }

  /** The annotations that are on the axis */
  private annotationSummary({ from, to }: Layout): string {
    const marks = (this.options.annotations ?? []).flatMap((annotation) => {
      const [start, end] = extent(this.momentsOf(annotation));
      return start <= to && end >= from
        ? `${annotation.label || annotation.type}, ${this.when(start, end)}`
        : [];
    });
    return marks.length > 0 ? ` Annotations: ${marks.join('; ')}.` : '';
  }

  /** One row per item, by lane and start, with the columns that some item fills */
  protected override getTableData(): ChartDataTable {
    const rows = tableRows(this.entries, (entry) => {
      const { lane, name, start, end, open, planned, milestone, status } = entry;
      return [
        nameOf(this.lanes[lane]),
        name,
        this.when(start),
        open ? 'still running' : planned ? 'not started' : milestone ? '' : this.when(end),
        this.duration(entry),
        status,
        this.percentage(entry),
      ];
    });
    const headers = ['Lane', 'Item', 'Start', 'End', 'Duration', 'Status', 'Done'];
    const filled = headers.map((_, column) => column === 0 || rows.some((row) => row[column]));
    const [head, ...body] = [headers, ...rows].map((row) =>
      row.filter((_, column) => filled[column])
    );
    return { caption: this.options.ariaLabel || 'Timeline', headers: head, rows: body };
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update the chart with new data
   * @param data - New lanes to display
   */
  update(data: TimelineLane[]): void {
    this.options.data = data;
    this.readData();
    this.requestEntryAnimation();
    this.render();
  }

  /**
   * Update chart configuration options. Data, axis, theme, size and effects may all change.
   * @param options - Partial options object to merge with existing options
   */
  setOptions(options: Partial<TimelineChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.requestEntryAnimation();
    }
    this.readData();
    this.refresh();
  }

  /**
   * Destroy the chart instance and clean up all resources
   */
  override destroy(): void {
    super.destroy();
    this.lanes = [];
    this.entries = [];
    this.marks = [];
  }
}

export default TimelineChart;
