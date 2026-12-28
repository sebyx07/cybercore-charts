/**
 * CyberCore Charts - Donut Chart
 * Donut/pie chart with cyberpunk styling and segment interactions
 */

import { counted } from '../utils/a11y';
import { fitLabel, formatNumber, textWidth } from '../utils/format';
import { clamp, degToRad, pointOnCircle, sum } from '../utils/math';
import {
  createGroup,
  createOverlay,
  createPath,
  createRect,
  createText,
  describeDonutSegment,
} from '../utils/svg';
import { safeColor, seriesColor, themeColor, uiColors } from '../utils/theme';
import { segmentContent } from '../utils/Tooltip';

import { BaseChart } from './BaseChart';
import { GROWN, HIDDEN, playEntry, SHOWN } from './motion';
import { mergeOptions } from './options';
import { ROUNDED } from './ticks';
import { drawLegend, layoutLegend, LEGEND_FONT_SIZE, LEGEND_ICON } from './legend';

import type { DonutChartOptions, DonutSegment, Point } from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { LegendLayout, LegendSlot } from './legend';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

type DonutDefaults = Required<Omit<DonutChartOptions, 'data' | UndefaultedOptionKeys>>;
type ResolvedDonutOptions = DonutDefaults & DonutChartOptions;

interface SegmentArc {
  start: number;
  end: number;
  segment: DonutSegment;
}

const DEFAULT_OPTIONS: DonutDefaults = {
  width: 300,
  height: 300,
  padding: { top: 20, right: 20, bottom: 20, left: 20 },
  theme: 'accent',
  animate: true,
  animation: {
    enabled: true,
    duration: 1000,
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
  innerRadius: 0.6,
  segmentGap: 2,
  showLabels: true,
  labelPosition: 'outside',
  showPercentages: true,
  centerText: '',
  centerSubtext: '',
  legend: {
    show: true,
    position: 'right',
    align: 'center',
  },
  startAngle: -90,
  sortSegments: false,
};

/** Width reserved for the legend; it is dropped on charts narrower than twice this */
const LEGEND_WIDTH = 120;
/** Between the ring and the legend */
const LEGEND_GAP = 20;
/** Room of a name in a legend beside the ring */
const LEGEND_ROOM = LEGEND_WIDTH - LEGEND_GAP - LEGEND_ICON;
const LEGEND_ICON_SIZE = 12;
/** Row height of the legend column, and the least it shrinks to with many segments */
const LEGEND_ROW = 24;
const LEGEND_MIN_ROW = 14;
const LABEL_FONT_SIZE = 11;
/** Least distance from one label to the next below it */
const LABEL_ROW = 12;
/** Smallest radius that labels around the ring may leave it while there is a legend */
const MIN_RING = 40;
/** Gap between the ring and its outside labels */
const LABEL_OFFSET = 20;
/** Gap between a label and the plot edge */
const LABEL_EDGE = 4;
/** Segment under the pointer or the focus */
const LIFTED = 'scale(1.05)';

/** Moves the labels on one side apart, away from the widest part of the ring */
function spread(labels: Point[], centerY: number): void {
  labels.sort((a, b) => Math.abs(a.y - centerY) - Math.abs(b.y - centerY));
  let [above, below] = [Infinity, -Infinity];
  for (const label of labels) {
    if (label.y < centerY) {
      above = label.y = Math.min(label.y, above - LABEL_ROW);
      below = Math.max(below, above);
    } else {
      below = label.y = Math.max(label.y, below + LABEL_ROW);
      above = Math.min(above, below);
    }
  }
}

// ============================================================================
// DonutChart Class
// ============================================================================

export class DonutChart extends BaseChart<ResolvedDonutOptions, DonutSegment[]> {
  private segments: DonutSegment[] = [];
  private segmentAngles: SegmentArc[] = [];

  constructor(container: HTMLElement | string, options: DonutChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 300, height: 300 });
    this.applyDimensions();
    this.setSegments(this.options.data);
    this.createRoot(
      `${this.options.classPrefix} ${this.options.classPrefix}--donut`,
      this.options.width,
      this.options.height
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
    Object.assign(this.options, this.validateDimensions(width, height, 'DonutChart'));
  }

  /** Keeps finite, non-negative segments, sorted if asked */
  private setSegments(data: DonutSegment[] | undefined): void {
    const valid = (data ?? []).filter((segment) => {
      if (typeof segment?.value !== 'number' || !isFinite(segment.value) || segment.value < 0) {
        console.warn(`DonutChart: Segment "${segment?.label}" has an invalid value, skipping`);
        return false;
      }
      return true;
    });
    if (this.options.sortSegments) {
      const direction = this.options.sortSegments === 'asc' ? 1 : -1;
      valid.sort((a, b) => (a.value - b.value) * direction);
    }
    this.segments = valid;
    this.calculateAngles();
  }

  private colorOf(segment: DonutSegment, index: number): string {
    const color = segment.theme
      ? themeColor(segment.theme)
      : seriesColor(index, this.options.theme);
    return segment.color ? safeColor(segment.color, color) : color;
  }

  /**
   * Angles per segment. Zero segments take no arc; the gap shrinks on thin
   * segments so they never get a negative sweep.
   */
  private calculateAngles(): void {
    const total = this.getTotal();
    this.segmentAngles = [];
    if (total === 0) {
      return;
    }
    let current = this.options.startAngle;
    for (const segment of this.segments) {
      const sweep = (segment.value / total) * 360;
      const gap = Math.min(this.options.segmentGap, sweep / 2);
      if (sweep > 0) {
        this.segmentAngles.push({
          start: current + gap / 2,
          end: current + sweep - gap / 2,
          segment,
        });
      }
      current += sweep;
    }
  }

  private percentage(value: number, digits: number): string {
    const total = this.getTotal();
    return `${formatNumber(total > 0 ? Number(((value / total) * 100).toFixed(digits)) : 0, this.options.locale)}%`;
  }

  // ==========================================================================
  // Definitions
  // ==========================================================================

  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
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

    const legend = this.layoutSegmentLegend();
    const { inset } = legend;
    const plotWidth = this.options.width - inset.left - inset.right;
    const plotHeight = Math.max(0, this.options.height - inset.top - inset.bottom);
    const centerX = inset.left + plotWidth / 2;
    const centerY = inset.top + plotHeight / 2;
    const { top, right, bottom, left } = this.getPadding();
    const padding = Math.max(top, right, bottom, left);
    const { showLabels, labelPosition } = this.options;
    const freeRadius = Math.max(0, Math.min(plotWidth, plotHeight) / 2 - padding);
    let outerRadius = freeRadius;
    let labelsAround = showLabels && labelPosition !== 'inside';
    if (labelsAround) {
      outerRadius = this.fitLabels(plotWidth / 2, Math.max(0, freeRadius - 30));
      if (outerRadius < MIN_RING && freeRadius > outerRadius && legend.slots.length > 0) {
        // The labels would leave no ring to speak of, and the legend names the segments
        outerRadius = freeRadius;
        labelsAround = false;
      }
    }
    const innerRadius = outerRadius * Math.max(0, Math.min(1, this.options.innerRadius));

    this.renderSegments(centerX, centerY, outerRadius, innerRadius, animate);
    if (labelsAround) {
      this.renderLabels(
        centerX,
        centerY,
        outerRadius,
        [inset.left, inset.left + plotWidth],
        animate
      );
    } else if (showLabels && labelPosition === 'inside') {
      this.renderInnerLabels(centerX, centerY, outerRadius, innerRadius, animate);
    }
    if (this.options.innerRadius > 0 && (this.options.centerText || this.options.centerSubtext)) {
      this.renderCenterText(centerX, centerY, innerRadius);
    }
    if (legend.slots.length > 0) {
      this.renderSegmentLegend(legend);
    }
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.updateAccessibility('Donut chart', this.summary());
  }

  private renderSegments(
    centerX: number,
    centerY: number,
    outerRadius: number,
    innerRadius: number,
    animate: boolean
  ): void {
    const prefix = this.options.classPrefix;
    const group = createGroup(`${prefix}__segments`);
    const count = this.segmentAngles.length;
    this.applyGlow(group);

    this.segmentAngles.forEach(({ start, end, segment }, index) => {
      const color = this.colorOf(segment, this.segments.indexOf(segment));
      const path = createPath(
        describeDonutSegment(centerX, centerY, outerRadius, innerRadius, start, end),
        {
          fill: color,
          stroke: uiColors.background,
          strokeWidth: 1,
          className: `${prefix}__segment`,
        }
      );
      path.setAttribute('data-index', String(index));
      path.setAttribute('data-value', String(segment.value));
      path.setAttribute('data-label', segment.label);
      path.style.transformOrigin = `${centerX}px ${centerY}px`;
      this.addSegmentItem(path, segment, color);

      if (animate) {
        playEntry(
          path,
          { opacity: '0', transform: 'scale(0.8)' },
          GROWN,
          this.options.animation,
          this.staggerDelay(index, count),
          (run) =>
            this.nextFrame(() => {
              run();
              if (this.activeItem?.element === path) {
                path.style.transform = LIFTED;
              }
            })
        );
      }
      group.appendChild(path);
    });

    this.chartArea?.appendChild(group);
  }

  private addSegmentItem(path: SVGPathElement, segment: DonutSegment, color: string): void {
    const value = formatNumber(segment.value, this.options.locale);
    const percentage = this.percentage(segment.value, 1);
    // By its place among those of one name, as sorting and new values leave it
    const alike = this.options.data.filter((other) => other?.label === segment.label);
    this.addItem({
      element: path,
      key: `${segment.label}, ${alike.indexOf(segment)}`,
      label: `${segment.label}: ${value} (${percentage})`,
      enter: (event) => {
        if (path.style.transition) {
          // That of the entry animation is slow, and starts late for the last segments
          path.style.transition = 'transform 200ms';
        }
        path.style.transform = LIFTED;
        this.emit('segmentHover', {
          type: 'segmentHover',
          target: path,
          data: segment,
          originalEvent: event,
        });
        const { formatter } = this.options.tooltip;
        const { label, meta } = segment;
        this.showTooltip(
          formatter
            ? formatter({ x: label, y: segment.value, label, meta })
            : segmentContent(label, color, value, percentage),
          path,
          event
        );
      },
      leave: () => {
        path.style.transform = 'scale(1)';
        this.hideTooltip();
      },
      activate: (event) =>
        this.emit('segmentClick', {
          type: 'segmentClick',
          target: path,
          data: segment,
          originalEvent: event,
        }),
    });
  }

  private labelText(segment: DonutSegment): string {
    return this.options.showPercentages
      ? `${segment.label} (${this.percentage(segment.value, 1)})`
      : segment.label;
  }

  /**
   * Shrinks the ring until every side label fits between it and the plot edge, down to half
   * its size: below that the ring stops being readable and the labels are shortened instead.
   */
  private fitLabels(halfWidth: number, radius: number): number {
    let fitted = radius;
    for (const { start, end, segment } of this.segmentAngles) {
      const reach = Math.abs(Math.cos(degToRad((start + end) / 2 - 90)));
      const width = textWidth(this.labelText(segment), LABEL_FONT_SIZE);
      const room = halfWidth - Math.max(width + LABEL_EDGE, width * ROUNDED);
      if (reach > 0.01) {
        fitted = Math.min(fitted, room / reach - LABEL_OFFSET);
      }
    }
    return Math.max(radius / 2, fitted);
  }

  private renderLabels(
    centerX: number,
    centerY: number,
    outerRadius: number,
    [plotLeft, plotRight]: [number, number],
    animate: boolean
  ): void {
    const group = createGroup(`${this.options.classPrefix}__labels`);
    group.setAttribute('aria-hidden', 'true');
    const labelRadius = outerRadius + LABEL_OFFSET;
    const places = this.segmentAngles.map(({ start, end }) => {
      const midAngle = (start + end) / 2;
      // 0° is twelve o'clock; the left half runs from 180° to 360°
      const normalized = ((midAngle % 360) + 360) % 360;
      return {
        ...pointOnCircle(centerX, centerY, labelRadius, degToRad(midAngle - 90)),
        leftHalf: normalized > 180 && normalized < 360,
      };
    });
    for (const half of [true, false]) {
      spread(
        places.filter(({ leftHalf }) => leftHalf === half),
        centerY
      );
    }

    const reach = Math.min(centerY, this.options.height - centerY) - LABEL_EDGE;
    this.segmentAngles.forEach(({ segment }, index) => {
      const { x, y, leftHalf } = places[index];
      if (Math.abs(y - centerY) > reach) {
        // Too many for one side; the hidden table and the tooltips have them all
        return;
      }
      const text = this.labelText(segment);
      // Shorten labels to the room between the ring and the plot edge
      const space = leftHalf ? x - plotLeft : plotRight - x;
      const room = Math.min(space - LABEL_EDGE, space / ROUNDED);
      const label = createText(x, y, fitLabel(text, room, LABEL_FONT_SIZE), {
        fill: uiColors.text,
        fontSize: LABEL_FONT_SIZE,
        textAnchor: leftHalf ? 'end' : 'start',
        className: `${this.options.classPrefix}__label`,
        title: text,
      });
      this.addLabel(group, label, animate);
    });

    this.chartArea?.appendChild(group);
  }

  /** Labels on the ring: name and share, or what of them fits the segment */
  private renderInnerLabels(
    centerX: number,
    centerY: number,
    outerRadius: number,
    innerRadius: number,
    animate: boolean
  ): void {
    // Marks stay reachable under their labels
    const group = createOverlay(`${this.options.classPrefix}__labels`);
    const radius = (outerRadius + innerRadius) / 2;

    for (const { start, end, segment } of this.segmentAngles) {
      const across = 2 * radius * Math.sin(degToRad(Math.min(end - start, 180) / 2));
      const room = Math.min(outerRadius - innerRadius, across) - LABEL_EDGE;
      const names = [this.labelText(segment), segment.label];
      if (this.options.showPercentages) {
        names.push(this.percentage(segment.value, 0));
      }
      const text = names.find((name) => textWidth(name, LABEL_FONT_SIZE) <= room);
      if (text) {
        const { x, y } = pointOnCircle(centerX, centerY, radius, degToRad((start + end) / 2 - 90));
        const label = createText(x, y, text, {
          fill: uiColors.background,
          fontSize: LABEL_FONT_SIZE,
          fontWeight: 600,
          className: `${this.options.classPrefix}__label`,
        });
        this.addLabel(group, label, animate);
      }
    }
    this.chartArea?.appendChild(group);
  }

  /** Adds a label that fades in once the ring is there */
  private addLabel(group: SVGGElement, label: SVGTextElement, animate: boolean): void {
    if (animate) {
      const { animation } = this.options;
      playEntry(label, HIDDEN, SHOWN, animation, animation.duration ?? 0, (run) =>
        this.nextFrame(run)
      );
    }
    group.appendChild(label);
  }

  private renderCenterText(centerX: number, centerY: number, innerRadius: number): void {
    const prefix = this.options.classPrefix;
    const group = createGroup(`${prefix}__center`);
    group.setAttribute('pointer-events', 'none');
    if (this.options.centerText) {
      // Smaller when the hole is narrower than the text
      const fitting = (innerRadius * 2 - 8) / textWidth(this.options.centerText, 1);
      group.appendChild(
        createText(
          centerX,
          centerY - (this.options.centerSubtext ? 10 : 0),
          this.options.centerText,
          {
            fill: themeColor(this.options.theme),
            fontSize: Math.floor(clamp(fitting, 10, 24)),
            fontWeight: 'bold',
            className: `${prefix}__center-text`,
          }
        )
      );
    }
    if (this.options.centerSubtext) {
      group.appendChild(
        createText(centerX, centerY + 15, this.options.centerSubtext, {
          fill: uiColors.textMuted,
          fontSize: 12,
          className: `${prefix}__center-subtext`,
        })
      );
    }
    this.chartArea?.appendChild(group);
  }

  /**
   * Legend beside the ring as a column, or in rows above or below it. A column closes up to stay
   * inside the chart, then counts the segments left over in a last "+n".
   */
  private layoutSegmentLegend(): LegendLayout {
    const { legend, width, height } = this.options;
    const inset = { top: 0, right: 0, bottom: 0, left: 0 };
    const { position = 'right', align = 'center' } = legend;
    const titles = this.segments.map(
      (segment) => `${segment.label} (${this.percentage(segment.value, 0)})`
    );
    if (legend.show && (position === 'top' || position === 'bottom')) {
      return layoutLegend(titles, { position, align }, { width, height });
    }
    if (!legend.show || width < LEGEND_WIDTH * 2) {
      return { slots: [], inset };
    }

    inset[position === 'left' ? 'left' : 'right'] = LEGEND_WIDTH;
    const right = Math.floor(width - LEGEND_ICON - LEGEND_ROOM * ROUNDED);
    const x = position === 'left' ? LEGEND_GAP / 2 : right;
    const count = titles.length;
    const space = height - LEGEND_ICON_SIZE;
    const rowHeight = clamp(space / Math.max(1, count), LEGEND_MIN_ROW, LEGEND_ROW);
    const shown = count * rowHeight > space ? Math.floor(space / rowHeight) - 1 : count;
    const rows = Math.min(count, shown + 1);
    const start = {
      start: LEGEND_ICON_SIZE,
      center: (height - rows * rowHeight) / 2,
      end: height - LEGEND_ICON_SIZE - (rows - 1) * rowHeight,
    }[align];

    const slots: LegendSlot[] = titles.slice(0, shown).map((title, index) => ({
      x,
      y: start + index * rowHeight,
      text: this.legendText(title, this.segments[index].label),
      title,
      index,
    }));
    if (shown < count) {
      const text = `+${count - shown}`;
      slots.push({ x, y: start + shown * rowHeight, text, title: text });
    }
    return { slots, inset };
  }

  /** The name and share when they fit, else the name alone: whole it says more than a cut share */
  private legendText(full: string, name: string): string {
    const fitting = [full, name].find((text) => textWidth(text, LEGEND_FONT_SIZE) <= LEGEND_ROOM);
    // Fonts without a narrow ellipsis draw it as wide as the font size
    return fitting ?? fitLabel(name, LEGEND_ROOM - LEGEND_FONT_SIZE / 2, LEGEND_FONT_SIZE);
  }

  private renderSegmentLegend(layout: LegendLayout): void {
    const prefix = this.options.classPrefix;
    const size = LEGEND_ICON_SIZE;
    const entries = this.segments.map((segment, index) => ({
      name: segment.label,
      color: this.colorOf(segment, index),
    }));
    this.chartArea?.appendChild(
      drawLegend(layout, entries, prefix, ({ color }, x, y) =>
        createRect(x, y - size / 2, size, size, {
          fill: color,
          className: `${prefix}__legend-icon`,
        })
      )
    );
  }

  private summary(): string {
    const largest = this.segments.reduce<DonutSegment | null>(
      (best, segment) => (best === null || segment.value > best.value ? segment : best),
      null
    );
    const total = formatNumber(this.getTotal(), this.options.locale);
    const head = `${counted(this.segments.length, 'segment')}, total ${total}.`;
    return largest && this.getTotal() > 0
      ? `${head} Largest: ${largest.label} (${this.percentage(largest.value, 1)}).`
      : head;
  }

  protected override getTableData(): ChartDataTable {
    return {
      caption: this.options.ariaLabel || 'Donut chart',
      headers: ['Label', 'Value', 'Share'],
      rows: this.segments.map((segment) => [
        segment.label,
        formatNumber(segment.value, this.options.locale),
        this.percentage(segment.value, 1),
      ]),
    };
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update chart with new data
   */
  update(data: DonutSegment[]): void {
    this.options.data = data;
    this.setSegments(data);
    this.requestEntryAnimation();
    this.render();
  }

  /**
   * Update chart options. Data, theme, size and effects may all change.
   */
  setOptions(options: Partial<DonutChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.requestEntryAnimation();
    }
    this.setSegments(this.options.data);
    this.refresh();
  }

  /**
   * Destroy chart and clean up
   */
  override destroy(): void {
    this.segments = [];
    this.segmentAngles = [];
    super.destroy();
  }

  /**
   * Get total value
   */
  getTotal(): number {
    return sum(this.segments.map((s) => s.value));
  }
}

export default DonutChart;
