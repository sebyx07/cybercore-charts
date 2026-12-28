/**
 * CyberCore Charts - Gauge Chart
 * Radial gauge with cyberpunk styling and threshold zones
 */

import { fitLabel, formatNumber, textWidth } from '../utils/format';
import { clamp, degToRad, getEasing, lerp, pointOnCircle } from '../utils/math';
import {
  createCircle,
  createGroup,
  createLine,
  createPath,
  createText,
  describeArc,
  setAttributes,
} from '../utils/svg';
import { safeColor, themeColor, uiColors } from '../utils/theme';

import { BaseChart } from './BaseChart';
import { mergeOptions } from './options';
import { ROUNDED } from './ticks';

import type { GaugeChartOptions, GaugeThreshold, Point } from '../types';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

type GaugeDefaults = Required<Omit<GaugeChartOptions, 'value' | UndefaultedOptionKeys>>;
type ResolvedGaugeOptions = GaugeDefaults & GaugeChartOptions;

interface GaugeGeometry {
  centerX: number;
  centerY: number;
  radius: number;
}

/** Tick marks sit outside the arc: gap, tick, gap to the label, then the label itself */
const TICK_GAP = 5;
const TICK_LENGTH = 8;
const TICK_LABEL_OFFSET = 12;
const TICK_LABEL_SIZE = 10;
const ZONE_LABEL_SIZE = 11;
/** Ticks at most, whatever is asked for */
const MAX_TICKS = 1000;
/** How far past the radius the tick labels reach, a full line of text included for the glyphs' ascent */
const TICK_LABEL_EXTENT = TICK_GAP + TICK_LENGTH + TICK_LABEL_OFFSET + TICK_LABEL_SIZE;

const DEFAULT_OPTIONS: GaugeDefaults = {
  width: 300,
  height: 300,
  padding: { top: 20, right: 20, bottom: 20, left: 20 },
  theme: 'accent',
  animate: true,
  animation: {
    enabled: true,
    duration: 1500,
    easing: 'easeOutCubic',
    delay: 0,
    stagger: 0,
  },
  tooltip: {
    enabled: false,
  },
  glow: true,
  scanlines: false,
  classPrefix: 'cyber-chart',
  responsive: false,
  dataTable: false,
  keyboard: false,
  min: 0,
  max: 100,
  startAngle: -135,
  endAngle: 135,
  thickness: 20,
  showValue: true,
  formatValue: (value: number) => String(Math.round(value)),
  showMinMax: true,
  label: '',
  thresholds: [],
  showTicks: true,
  tickCount: 10,
};

/** Point at an angle of the dial: 0 degrees is twelve o'clock */
function onDial({ centerX, centerY, radius }: GaugeGeometry, angle: number, at = radius): Point {
  return pointOnCircle(centerX, centerY, at, degToRad(angle - 90));
}

/** Room of a text around its middle */
interface Box extends Point {
  width: number;
  height: number;
}

const roomFor = (text: string, size: number) => ({
  width: textWidth(text, size) * ROUNDED,
  height: size,
});

/** Whether a text would be written over one of the others */
const touches = (box: Box, others: Box[]) =>
  others.some(
    ({ x, y, width, height }) =>
      Math.abs(box.x - x) * 2 < box.width + width && Math.abs(box.y - y) * 2 < box.height + height
  );

// ============================================================================
// GaugeChart Class
// ============================================================================

export class GaugeChart extends BaseChart<ResolvedGaugeOptions, number> {
  private currentValue: number = 0;
  private targetValue: number = 0;
  /** Height that was asked for; 0 before the container had a say */
  private askedHeight = 0;
  /** Side of the square that fits the container; 0 once the page has set another size */
  private fitting = 0;
  private readonly fit = (): void => this.resize(this.fitting, this.fitting);

  // Cached elements for animation frames, which only move the value
  private valueArcElement: SVGPathElement | null = null;
  private indicatorElement: SVGCircleElement | null = null;
  private valueTextElement: SVGTextElement | null = null;

  constructor(container: HTMLElement | string, options: GaugeChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 300, height: 300 });
    this.validateOptions();
    this.targetValue = this.sanitizeValue(this.options.value);
    this.currentValue = this.shouldAnimate() ? this.options.min : this.targetValue;

    this.createRoot(
      `${this.options.classPrefix} ${this.options.classPrefix}--gauge`,
      this.options.width,
      this.options.height
    );
    this.createDefinitions();
    this.render();
    this.showValue(this.targetValue);
    this.syncResponsive();
  }

  // ==========================================================================
  // Options
  // ==========================================================================

  private validateOptions(): void {
    const { width, height } = this.options;
    Object.assign(this.options, this.validateDimensions(width, height, 'GaugeChart'));

    if (!isFinite(this.options.min) || !isFinite(this.options.max)) {
      console.warn('GaugeChart: Invalid min/max values, using defaults (0-100)');
      this.options.min = 0;
      this.options.max = 100;
    }
    if (this.options.min === this.options.max) {
      console.warn('GaugeChart: min and max are equal, adjusting range');
      this.options.max = this.options.min + 100;
    }
  }

  /** Non-finite values render as the minimum */
  private sanitizeValue(value: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      console.warn(`GaugeChart: Invalid value (${value}), showing the minimum`);
      return this.options.min;
    }
    return value;
  }

  // ==========================================================================
  // Definitions
  // ==========================================================================

  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
  }

  // ==========================================================================
  // Geometry
  // ==========================================================================

  private geometry(): GaugeGeometry {
    const centerX = this.options.width / 2;
    const centerY = this.options.height / 2;
    const { top, right, bottom, left } = this.getPadding();
    const padding = Math.max(top, right, bottom, left);
    // Tick labels are drawn outside the arc, so they need at least their own room
    const inset = this.options.showTicks ? Math.max(padding, TICK_LABEL_EXTENT) : padding;
    return { centerX, centerY, radius: Math.max(0, Math.min(centerX, centerY) - inset) };
  }

  /** Value and label font sizes: full size on a large gauge, scaled down on a small one */
  private textSizes(radius: number): { value: number; label: number } {
    return { value: clamp(radius * 0.4, 14, 36), label: clamp(radius * 0.16, 10, 14) };
  }

  private angleFor(value: number): number {
    const { min, max, startAngle, endAngle } = this.options;
    return lerp(startAngle, endAngle, clamp((value - min) / (max - min), 0, 1));
  }

  private sortedThresholds(): GaugeThreshold[] {
    return [...this.options.thresholds].sort((a, b) => a.value - b.value);
  }

  private paint(zone: GaugeThreshold | undefined, shade?: 'dark'): string {
    const color = themeColor(zone?.theme ?? this.options.theme, shade);
    return zone?.color ? safeColor(zone.color, color) : color;
  }

  /** Arc colour: that of the zone the value lies in, as renderThresholds() paints them */
  private colorFor(value: number): string {
    return this.paint(this.zoneOf(value));
  }

  private zoneOf(value: number): GaugeThreshold | undefined {
    const sorted = this.sortedThresholds();
    return sorted.find((threshold) => value <= threshold.value) ?? sorted[sorted.length - 1];
  }

  /** The value in words: with the name of its zone, which the colour alone would tell */
  private valueText(): string {
    const label = this.zoneOf(this.targetValue)?.label;
    return this.options.formatValue(this.targetValue) + (label ? ` (${label})` : '');
  }

  // ==========================================================================
  // Rendering
  // ==========================================================================

  render(): void {
    if (!this.svg) {
      return;
    }
    this.chartArea?.remove();
    const prefix = this.options.classPrefix;
    this.chartArea = createGroup(`${prefix}__area`);
    this.svg.appendChild(this.chartArea);

    const geometry = this.geometry();
    const staticGroup = createGroup(`${prefix}__static`);
    staticGroup.setAttribute('aria-hidden', 'true');
    this.renderTrack(staticGroup, geometry);
    const text = this.textSizes(geometry.radius);
    const zones = this.renderThresholds(geometry);
    if (this.options.thresholds.length > 0) {
      staticGroup.appendChild(zones);
    }
    if (this.options.showTicks) {
      this.renderTicks(staticGroup, geometry);
    }
    if (this.options.showMinMax) {
      this.renderMinMaxLabels(staticGroup, geometry, text.value);
    }
    if (this.options.label) {
      // Under the value, clear of it at every size
      const below = this.options.showValue ? text.value / 2 + text.label / 2 + 5 : 0;
      const { label, thickness } = this.options;
      // As wide as the dial is at the foot of the letters
      const inner = Math.max(0, geometry.radius - thickness / 2 - 2);
      const room = 2 * Math.sqrt(Math.max(0, inner ** 2 - (below + text.label / 2) ** 2));
      staticGroup.appendChild(
        createText(geometry.centerX, geometry.centerY + below, fitLabel(label, room, text.label), {
          fill: uiColors.text,
          fontSize: text.label,
          className: `${prefix}__label`,
          title: label,
        })
      );
    }
    const { min, max, showValue, formatValue } = this.options;
    const { targetValue } = this;
    const [digits, ...ends] = [targetValue, min, max].map((n) => String(Math.round(n)).length);
    // Room for a value that grows. Only for its digits: the page may format no value but its own
    const readout =
      formatValue(targetValue) + '0'.repeat(Math.max(0, ...ends.map((n) => n - digits)));
    const { centerX: x, centerY: y } = geometry;
    const taken: Box[] = showValue ? [{ ...roomFor(readout, text.value), x, y }] : [];
    // The value first, then the label, the ends of the scale, its ticks and the names of the zones
    for (const element of [...staticGroup.querySelectorAll('text')].reverse()) {
      const [x, y, size] = ['x', 'y', 'font-size'].map((name) =>
        Number(element.getAttribute(name))
      );
      const box = { ...roomFor(element.lastChild?.textContent ?? '', size), x, y };
      if (touches(box, taken)) {
        element.remove();
      } else {
        taken.push(box);
      }
    }
    this.renderZoneNames(zones, geometry, taken);
    this.chartArea.appendChild(staticGroup);

    const dynamicGroup = createGroup(`${prefix}__dynamic`);
    dynamicGroup.setAttribute('aria-hidden', 'true');
    this.valueArcElement = createPath('', {
      strokeWidth: this.options.thickness,
      strokeLinecap: 'round',
      className: `${prefix}__value-arc`,
    });
    this.indicatorElement = createCircle(0, 0, this.options.thickness / 2 + 2, {
      className: `${prefix}__indicator`,
    });
    const lit = dynamicGroup.appendChild(createGroup());
    this.applyGlow(lit);
    lit.append(this.valueArcElement, this.indicatorElement);
    this.valueTextElement = this.options.showValue
      ? createText(geometry.centerX, geometry.centerY, '', {
          fontSize: text.value,
          fontWeight: 'bold',
          className: `${prefix}__value-text`,
        })
      : null;
    if (this.valueTextElement) {
      dynamicGroup.appendChild(this.valueTextElement);
    }
    this.chartArea.appendChild(dynamicGroup);
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.drawValue();
    this.updateAccessibility(this.options.label || 'Gauge chart', this.summary());
    this.updateMeter();
  }

  /** Moves the value arc, indicator and readout to `currentValue` */
  private drawValue(): void {
    const { centerX, centerY, radius } = this.geometry();
    const endAngle = this.angleFor(this.currentValue);
    const color = this.colorFor(this.currentValue);

    if (this.valueArcElement) {
      this.valueArcElement.setAttribute(
        'd',
        describeArc(centerX, centerY, radius, this.options.startAngle, endAngle)
      );
      this.valueArcElement.style.setProperty('stroke', color);
    }
    if (this.indicatorElement) {
      const { x, y } = onDial({ centerX, centerY, radius }, endAngle);
      setAttributes(this.indicatorElement, { cx: x, cy: y });
      this.indicatorElement.style.setProperty('fill', color);
    }
    if (this.valueTextElement) {
      this.valueTextElement.textContent = this.options.formatValue(this.currentValue);
      this.valueTextElement.style.setProperty('fill', color);
    }
  }

  private renderTrack(group: SVGGElement, { centerX, centerY, radius }: GaugeGeometry): void {
    group.appendChild(
      createPath(
        describeArc(centerX, centerY, radius, this.options.startAngle, this.options.endAngle),
        {
          stroke: uiColors.grid,
          strokeWidth: this.options.thickness,
          strokeLinecap: 'round',
          className: `${this.options.classPrefix}__track`,
        }
      )
    );
  }

  private renderThresholds({ centerX, centerY, radius }: GaugeGeometry): SVGGElement {
    const thresholdGroup = createGroup(`${this.options.classPrefix}__thresholds`);
    const sorted = this.sortedThresholds();
    let previous = this.options.startAngle;

    sorted.forEach((threshold, index) => {
      const angle = this.angleFor(threshold.value);
      const zone = createPath(describeArc(centerX, centerY, radius, previous, angle), {
        stroke: this.paint(threshold, 'dark'),
        strokeWidth: this.options.thickness,
        strokeLinecap: index === sorted.length - 1 ? 'round' : 'butt',
        opacity: 0.3,
        className: `${this.options.classPrefix}__threshold`,
      });
      thresholdGroup.appendChild(zone);
      previous = angle;
    });
    return thresholdGroup;
  }

  /**
   * Names the zones next to their middle: outside the arc, or inside it when more of them have a
   * place there. A name is written whole or not at all; the description has them all.
   */
  private renderZoneNames(
    group: SVGGElement,
    { centerX, centerY, radius }: GaugeGeometry,
    taken: Box[]
  ): void {
    const { width, height, thickness, showTicks, startAngle, classPrefix } = this.options;
    const outer = radius + Math.max(thickness / 2, showTicks ? TICK_GAP + TICK_LENGTH : 0) + 6;
    const inner = radius - thickness / 2 - 4;
    const sides: Array<Array<Box & { label: string }>> = [[], []];
    let previous = startAngle;

    for (const { label, value } of this.sortedThresholds()) {
      const angle = this.angleFor(value);
      const way = pointOnCircle(0, 0, 1, degToRad((previous + angle) / 2 - 90));
      previous = angle;
      if (!label) {
        continue;
      }
      const room = roomFor(label, ZONE_LABEL_SIZE);
      // From the middle of the name to its edge, on the way to the arc
      const reach = (Math.abs(way.x) * room.width + Math.abs(way.y) * room.height) / 2;
      // Inside, the corners stay in the circle. Not a number for a name that is wider than it
      const corners = (room.width ** 2 + room.height ** 2) / 4;
      const inside = Math.sqrt(reach ** 2 + inner ** 2 - corners) - reach;
      [outer + reach, inside].forEach((away, i) => {
        const [x, y] = [centerX + way.x * away, centerY + way.y * away];
        const box = { ...room, x, y, label };
        if (
          away > 0 &&
          Math.abs(x - centerX) * 2 + room.width <= width &&
          Math.abs(y - centerY) * 2 + room.height <= height &&
          !touches(box, [...taken, ...sides[i]])
        ) {
          sides[i].push(box);
        }
      });
    }
    const [outside, inside] = sides;
    for (const { x, y, label } of outside.length < inside.length ? inside : outside) {
      group.appendChild(
        createText(x, y, label, {
          fill: uiColors.text,
          fontSize: ZONE_LABEL_SIZE,
          className: `${classPrefix}__threshold-label`,
        })
      );
    }
  }

  private renderTicks(group: SVGGElement, geometry: GaugeGeometry): void {
    const tickGroup = createGroup(`${this.options.classPrefix}__ticks`);
    const tickRadius = geometry.radius + TICK_GAP;
    const count = clamp(this.options.tickCount, 1, MAX_TICKS);
    const { min, max } = this.options;
    // Steps below 1 keep their decimals: rounded, neighbours would read the same
    const whole = Math.abs(max - min) >= count;

    for (let i = 0; i <= count; i++) {
      const progress = i / count;
      const angle = lerp(this.options.startAngle, this.options.endAngle, progress);
      const [from, to, name] = [0, TICK_LENGTH, TICK_LENGTH + TICK_LABEL_OFFSET].map((distance) =>
        onDial(geometry, angle, tickRadius + distance)
      );
      const major = i % 5 === 0;
      tickGroup.appendChild(
        createLine(from.x, from.y, to.x, to.y, {
          stroke: uiColors.axis,
          strokeWidth: major ? 2 : 1,
          className: `${this.options.classPrefix}__tick`,
        })
      );
      if (major) {
        const value = lerp(min, max, progress);
        tickGroup.appendChild(
          createText(name.x, name.y, this.scaleText(whole ? Math.round(value) : value), {
            fill: uiColors.textMuted,
            fontSize: TICK_LABEL_SIZE,
            className: `${this.options.classPrefix}__tick-label`,
          })
        );
      }
    }

    group.appendChild(tickGroup);
  }

  /** A number on the scale: a short one takes the decimals that tell its ticks apart */
  private scaleText(value: number): string {
    const { min, max, locale } = this.options;
    const digits = Math.min(Math.ceil(2 - Math.log10(max - min)), 20);
    return digits > 2
      ? new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)
      : formatNumber(value, locale);
  }

  private renderMinMaxLabels(group: SVGGElement, geometry: GaugeGeometry, valueSize: number): void {
    const labelRadius = geometry.radius - this.options.thickness - 15;
    // On a small gauge they would land on the value; aria-valuemin and aria-valuemax still say them
    if (labelRadius < valueSize) {
      return;
    }
    const ends: Array<[number, number, string]> = [
      [this.options.startAngle, this.options.min, 'min'],
      [this.options.endAngle, this.options.max, 'max'],
    ];
    for (const [angle, value, name] of ends) {
      const { x, y } = onDial(geometry, angle, labelRadius);
      group.appendChild(
        createText(x, y, this.scaleText(value), {
          fill: uiColors.textMuted,
          fontSize: 12,
          className: `${this.options.classPrefix}__${name}-label`,
        })
      );
    }
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  private summary(): string {
    const { min, max, locale } = this.options;
    const zones = this.sortedThresholds()
      .filter(({ label }) => label)
      .map(({ label, value }) => `${label} to ${formatNumber(value, locale)}`);
    return (
      `${this.valueText()} on a scale from ${formatNumber(min, locale)} to ${formatNumber(max, locale)}.` +
      (zones.length > 0 ? ` Zones: ${zones.join(', ')}.` : '')
    );
  }

  /** The gauge is a meter: expose its target value, not the animated one */
  private updateMeter(): void {
    if (!this.svg) {
      return;
    }
    const { min, max } = this.options;
    setAttributes(this.svg, {
      role: 'meter',
      'aria-valuemin': min,
      'aria-valuemax': max,
      // Off the scale it is not valid; the text says the value as it is
      'aria-valuenow': clamp(this.targetValue, min, max),
      'aria-valuetext': this.valueText(),
    });
  }

  // ==========================================================================
  // Animation
  // ==========================================================================

  /** Animates (or jumps) to a value */
  private showValue(value: number): void {
    this.targetValue = value;
    if (this.svg) {
      this.updateAccessibility(this.options.label || 'Gauge chart', this.summary());
      this.updateMeter();
    }
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
    if (!this.svg || !this.shouldAnimate()) {
      this.currentValue = value;
      this.drawValue();
      return;
    }

    const startValue = this.currentValue;
    const startTime = performance.now() + (this.options.animation.delay ?? 0);
    const duration = this.options.animation.duration ?? 1500;
    const ease = getEasing(this.options.animation.easing ?? 'easeOutCubic');

    const step = (now: number) => {
      // The frame may have started before the call, and there may be no duration to divide by
      const moves = duration > 0 && this.shouldAnimate();
      const progress = moves ? clamp((now - startTime) / duration, 0, 1) : 1;
      this.currentValue = lerp(startValue, value, ease(progress));
      this.drawValue();
      this.animationFrame = progress < 1 ? requestAnimationFrame(step) : null;
    };
    this.animationFrame = requestAnimationFrame(step);
  }

  /** @internal */
  protected override settle(): void {
    super.settle();
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
      this.currentValue = this.targetValue;
      this.drawValue();
    }
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update gauge value
   */
  update(value: number): void {
    this.options.value = value;
    this.showValue(this.sanitizeValue(value));
  }

  /**
   * Update chart options
   */
  setOptions(options: Partial<GaugeChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.validateOptions();
    if (options.height) {
      this.askedHeight = 0;
    }
    if (options.width || options.height) {
      this.fitting = 0;
    }
    this.refresh();
    if (options.value !== undefined) {
      this.showValue(this.sanitizeValue(options.value));
    }
  }

  override resize(width?: number, height?: number): void {
    this.fitting = 0;
    super.resize(width, height);
  }

  /**
   * Keeps the gauge square inside its container. A container that grows with the chart sets no
   * limit: a gauge that shrank with its width could never grow back.
   */
  protected override handleContainerResize(width: number, height: number): void {
    const { container } = this;
    const { style } = this.getSVG();
    this.askedHeight ||= this.options.height;
    const before = container.clientHeight;
    // How much the container grows with a height of the gauge, tried before anything is drawn
    const growth = (tried: number) => {
      style.height = `${tried}px`;
      const by = container.clientHeight - before;
      style.height = '';
      return by;
    };
    this.fitting = Math.round(Math.min(width, height + growth(this.askedHeight)));
    if (growth(this.fitting) === 0) {
      this.fit();
    } else {
      // Changed while it is observed, the container would make browsers report an error to the page
      this.queueRedraw(this.fit);
    }
  }

  /**
   * Destroy chart and clean up
   */
  override destroy(): void {
    this.valueArcElement = null;
    this.indicatorElement = null;
    this.valueTextElement = null;
    super.destroy();
  }

  /**
   * Get current value
   */
  getValue(): number {
    return this.currentValue;
  }
}

export default GaugeChart;
