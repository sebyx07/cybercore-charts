/**
 * CyberCore Charts - Gauge Chart
 * Radial gauge with cyberpunk styling and threshold zones
 */

import { fitLabel, formatNumber } from '../utils/format';
import { clamp, degToRad, getEasing, lerp } from '../utils/math';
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

import type { GaugeChartOptions, GaugeThreshold } from '../types';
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

// ============================================================================
// GaugeChart Class
// ============================================================================

export class GaugeChart extends BaseChart<ResolvedGaugeOptions, number> {
  private currentValue: number = 0;
  private targetValue: number = 0;
  /** Height that was asked for; 0 before the container had a say */
  private askedHeight = 0;

  // Cached elements for animation frames, which only move the value
  private valueArcElement: SVGPathElement | null = null;
  private indicatorElement: SVGCircleElement | null = null;
  private valueTextElement: SVGTextElement | null = null;

  constructor(container: HTMLElement | string, options: GaugeChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 300, height: 300 });
    this.validateOptions();
    this.currentValue = this.options.min;
    this.targetValue = this.sanitizeValue(this.options.value);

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
    if (this.options.thresholds.length > 0) {
      this.renderThresholds(staticGroup, geometry, text.value);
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
      staticGroup.appendChild(
        createText(geometry.centerX, geometry.centerY + below, this.options.label, {
          fill: uiColors.text,
          fontSize: text.label,
          className: `${prefix}__label`,
        })
      );
    }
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
      const angle = degToRad(endAngle - 90);
      this.indicatorElement.setAttribute('cx', String(centerX + radius * Math.cos(angle)));
      this.indicatorElement.setAttribute('cy', String(centerY + radius * Math.sin(angle)));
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

  private renderThresholds(group: SVGGElement, geometry: GaugeGeometry, valueSize: number): void {
    const { centerX, centerY, radius } = geometry;
    const labelRadius = radius - this.options.thickness / 2 - 8;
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
      // Inside the arc, growing towards the value, as long as there is room beside it
      if (threshold.label && labelRadius > valueSize * 2) {
        const middle = degToRad((previous + angle) / 2 - 90);
        const side = Math.cos(middle);
        thresholdGroup.appendChild(
          createText(
            centerX + labelRadius * side,
            centerY + labelRadius * Math.sin(middle),
            fitLabel(threshold.label, labelRadius - valueSize, ZONE_LABEL_SIZE),
            {
              fill: uiColors.text,
              fontSize: ZONE_LABEL_SIZE,
              textAnchor: Math.abs(side) < 0.3 ? 'middle' : side > 0 ? 'end' : 'start',
              className: `${this.options.classPrefix}__threshold-label`,
              title: threshold.label,
            }
          )
        );
      }
      previous = angle;
    });

    group.appendChild(thresholdGroup);
  }

  private renderTicks(group: SVGGElement, { centerX, centerY, radius }: GaugeGeometry): void {
    const tickGroup = createGroup(`${this.options.classPrefix}__ticks`);
    const tickRadius = radius + TICK_GAP;
    const count = Math.max(1, this.options.tickCount);
    const { min, max } = this.options;
    // Steps below 1 keep their decimals: rounded, neighbours would read the same
    const whole = Math.abs(max - min) >= count;

    for (let i = 0; i <= count; i++) {
      const progress = i / count;
      const angleRad = degToRad(
        lerp(this.options.startAngle, this.options.endAngle, progress) - 90
      );
      const cos = Math.cos(angleRad);
      const sin = Math.sin(angleRad);
      const major = i % 5 === 0;
      tickGroup.appendChild(
        createLine(
          centerX + tickRadius * cos,
          centerY + tickRadius * sin,
          centerX + (tickRadius + TICK_LENGTH) * cos,
          centerY + (tickRadius + TICK_LENGTH) * sin,
          {
            stroke: uiColors.axis,
            strokeWidth: major ? 2 : 1,
            className: `${this.options.classPrefix}__tick`,
          }
        )
      );
      if (major) {
        const labelRadius = tickRadius + TICK_LENGTH + TICK_LABEL_OFFSET;
        const value = lerp(min, max, progress);
        tickGroup.appendChild(
          createText(
            centerX + labelRadius * cos,
            centerY + labelRadius * sin,
            this.scaleText(whole ? Math.round(value) : value),
            {
              fill: uiColors.textMuted,
              fontSize: TICK_LABEL_SIZE,
              className: `${this.options.classPrefix}__tick-label`,
            }
          )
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

  private renderMinMaxLabels(
    group: SVGGElement,
    { centerX, centerY, radius }: GaugeGeometry,
    valueSize: number
  ): void {
    const labelRadius = radius - this.options.thickness - 15;
    // On a small gauge they would land on the value; aria-valuemin and aria-valuemax still say them
    if (labelRadius < valueSize) {
      return;
    }
    const ends: Array<[number, number, string]> = [
      [this.options.startAngle, this.options.min, 'min'],
      [this.options.endAngle, this.options.max, 'max'],
    ];
    for (const [angle, value, name] of ends) {
      const rad = degToRad(angle - 90);
      group.appendChild(
        createText(
          centerX + labelRadius * Math.cos(rad),
          centerY + labelRadius * Math.sin(rad),
          this.scaleText(value),
          {
            fill: uiColors.textMuted,
            fontSize: 12,
            className: `${this.options.classPrefix}__${name}-label`,
          }
        )
      );
    }
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  private summary(): string {
    const { min, max, locale } = this.options;
    return `${this.valueText()} on a scale from ${formatNumber(min, locale)} to ${formatNumber(max, locale)}.`;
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
      const progress = duration > 0 ? clamp((now - startTime) / duration, 0, 1) : 1;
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
    this.refresh();
    if (options.value !== undefined) {
      this.showValue(this.sanitizeValue(options.value));
    }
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
    // Tried at the height that was asked for, taken back before anything is drawn
    style.height = `${this.askedHeight}px`;
    const room = height + container.clientHeight - before;
    style.height = '';
    const size = Math.round(Math.min(width, room));
    this.resize(size, size);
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
