/**
 * CyberCore Charts - Radar Chart
 * SVG radar (spider) chart: one or many series over named axes
 */

import { fitLabel, textWidth } from '../utils/format';
import { clamp, cssEasing, degToRad, pointOnCircle, round } from '../utils/math';
import {
  createCircle,
  createGroup,
  createPath,
  createRadialGradient,
  createText,
  pointsToPath,
} from '../utils/svg';
import { prefersHighContrast, safeColor, uiColors } from '../utils/theme';
import { dataPointContent } from '../utils/Tooltip';

import { BaseChart } from './BaseChart';
import { mergeOptions } from './options';
import {
  bindArrowKeys,
  createMarkerLegend,
  createReticle,
  formatQuantity,
  markerPath,
  seriesMarker,
  softenGlow,
} from './markers';
import {
  formatX,
  hasValue,
  isPresent,
  normalizeSeries,
  seriesPaint,
  seriesSummary,
} from './series';
import { ticksWithin } from './ticks';

import type {
  ChartPadding,
  DataPoint,
  DataSeries,
  Point,
  RadarAxis,
  RadarChartOptions,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

/** Options without a default: what they fall back to depends on the data */
type RadarUndefaultedKeys = UndefaultedOptionKeys | 'axes' | 'min' | 'max' | 'formatValue';
type RadarDefaults = Required<Omit<RadarChartOptions, 'data' | RadarUndefaultedKeys>>;
type ResolvedRadarOptions = RadarDefaults & RadarChartOptions;

/** An axis with its scale and direction */
interface Spoke {
  name: string;
  min: number;
  max: number;
  /** Radians, 0 pointing right and growing clockwise as SVG angles do */
  angle: number;
  /** Name as written around the grid, on two lines when it is long */
  lines: string[];
  /** Scale as written under the name; empty when all axes share one */
  range: string;
}

/** A value placed on its spoke, relative to the centre */
interface Vertex extends Point {
  spoke: number;
  datum: DataPoint;
}

interface RadarMark {
  series: number;
  spoke: number;
  value: number;
}

interface PlacedLabel {
  x: number;
  y: number;
  left: number;
  right: number;
  height: number;
  anchor: 'start' | 'middle' | 'end';
  lines: string[];
  /** Cut so short that it no longer identifies the axis */
  unreadable: boolean;
  spoke: Spoke;
}

interface Geometry {
  centerX: number;
  centerY: number;
  radius: number;
  /** Horizontal room for labels, in chart coordinates */
  left: number;
  right: number;
}

const DEFAULT_OPTIONS: RadarDefaults = {
  width: 400,
  height: 360,
  padding: { top: 12, right: 12, bottom: 12, left: 12 },
  theme: 'accent',
  animate: true,
  animation: {
    enabled: true,
    duration: 800,
    easing: 'easeOutCubic',
    delay: 0,
    stagger: 120,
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
  levels: 5,
  gridShape: 'polygon',
  showArea: true,
  areaOpacity: 0.18,
  showPoints: true,
  pointRadius: 4,
  lineWidth: 2,
  showLabels: true,
  showLevelLabels: true,
  startAngle: 0,
  connectNulls: false,
  legend: {
    show: true,
    position: 'bottom',
    align: 'center',
  },
};

const LABEL_SIZE = 12;
const RANGE_SIZE = 10;
const LINE_HEIGHT = 14;
/** Names wider than this wrap onto a second line */
const WRAP_WIDTH = 110;
/** Gap between the outer ring and the axis labels */
const LABEL_GAP = 12;
/** Long labels may shrink the grid to this share of its size, then they are shortened */
const MIN_GRID_SHARE = 0.55;
/** Space kept between neighbouring spokes and markers when there are hundreds of axes */
const MIN_SPOKE_GAP = 5;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Breaks a long name at the space that leaves the most even halves */
function wrapName(name: string): string[] {
  if (textWidth(name, LABEL_SIZE) <= WRAP_WIDTH) {
    return [name];
  }
  let halves = [name];
  for (let i = name.indexOf(' '); i !== -1; i = name.indexOf(' ', i + 1)) {
    const candidate = [name.slice(0, i), name.slice(i + 1)];
    if (labelWidth(candidate, '') < labelWidth(halves, '')) {
      halves = candidate;
    }
  }
  return halves;
}

function labelWidth(lines: string[], range: string): number {
  return Math.max(
    ...lines.map((line) => textWidth(line, LABEL_SIZE)),
    textWidth(range, RANGE_SIZE)
  );
}

function labelHeight({ lines, range }: Spoke): number {
  return (lines.length + (range ? 1 : 0)) * LINE_HEIGHT;
}

function overlaps(a: PlacedLabel, b: PlacedLabel): boolean {
  return (
    a.left < b.right + 6 && b.left < a.right + 6 && Math.abs(a.y - b.y) < (a.height + b.height) / 2
  );
}

// ============================================================================
// RadarChart Class
// ============================================================================

export class RadarChart extends BaseChart<ResolvedRadarOptions, DataPoint[] | DataSeries[]> {
  private series: DataSeries[] = [];
  private spokes: Spoke[] = [];
  /** Plottable points per series, by axis name */
  private values: Array<Map<string, DataPoint>> = [];
  private rings = 0;
  /** All axes share one scale, so ring values are the same on every axis */
  private sameScale = true;
  private marks: RadarMark[] = [];
  private cursor: SVGGElement | null = null;

  constructor(container: HTMLElement | string, options: RadarChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 400, height: 360 });
    this.applyDimensions();
    this.series = normalizeSeries(this.options.data);
    const { classPrefix, width, height } = this.options;
    const svg = this.createRoot(`${classPrefix} ${classPrefix}--radar`, width, height);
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
    const dims = this.validateDimensions(this.options.width, this.options.height, 'RadarChart');
    this.options.width = dims.width;
    this.options.height = dims.height;
  }

  private colorOf(index: number): string {
    return safeColor(
      seriesPaint(this.series[index], index, this.series.length, this.options.theme)
    );
  }

  private formatValue(value: number): string {
    return this.options.formatValue?.(value) ?? formatQuantity(value, this.options.locale);
  }

  /** Matches the points to the axes and gives every axis its scale and angle */
  private resolveData(): void {
    const axes = new Map<string, RadarAxis>();
    const given = this.options.axes ?? [];
    for (const axis of given) {
      const resolved = typeof axis === 'string' ? { name: axis } : axis;
      axes.set(resolved.name, resolved);
    }
    const unknown = new Set<string>();

    this.values = this.series.map((series) => {
      const row = new Map<string, DataPoint>();
      if (series.visible === false) {
        return row;
      }
      for (const point of series.data) {
        if (!isPresent(point) || !isPresent(point.x)) {
          continue;
        }
        const name = formatX(point.x, this.options.locale);
        if (!axes.has(name)) {
          if (given.length > 0) {
            unknown.add(name);
            continue;
          }
          axes.set(name, { name });
        }
        if (hasValue(point)) {
          row.set(name, point);
        }
      }
      return row;
    });
    if (unknown.size > 0) {
      console.warn(`RadarChart: no axis named ${[...unknown].join(', ')}, skipping its points`);
    }

    const shared = this.sharedScale([...axes.values()]);
    const turn = (2 * Math.PI) / Math.max(1, axes.size);
    const start = degToRad(isFiniteNumber(this.options.startAngle) ? this.options.startAngle : 0);
    this.spokes = [...axes.values()].map((axis, i) => {
      const own = isFiniteNumber(axis.max);
      const min = isFiniteNumber(axis.min)
        ? axis.min
        : own
          ? this.extent([axis.name])[0]
          : shared.min;
      const max = own ? (axis.max as number) : shared.max;
      return {
        name: axis.name,
        min,
        max: max > min ? max : min + 1,
        angle: start + i * turn - Math.PI / 2,
        lines: wrapName(axis.name),
        range: '',
      };
    });
    const [first] = this.spokes;
    this.sameScale = this.spokes.every(
      (spoke) => spoke.min === first.min && spoke.max === first.max
    );
    if (!this.sameScale) {
      for (const spoke of this.spokes) {
        spoke.range = `${this.formatValue(spoke.min)}–${this.formatValue(spoke.max)}`;
      }
    }
  }

  /** Lowest and highest value on the named axes, zero included */
  private extent(names: string[]): [number, number] {
    let min = 0;
    let max = 0;
    for (const row of this.values) {
      for (const name of names) {
        const value = row.get(name)?.y ?? 0;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    return [min, max];
  }

  /**
   * Scale of the axes without a maximum of their own. A derived maximum lands on a round ring
   * value, so the number of rings follows it.
   */
  private sharedScale(axes: RadarAxis[]): { min: number; max: number } {
    const { min: givenMin, max: givenMax, levels } = this.options;
    this.rings = clamp(Math.round(levels) || 1, 1, 20);
    const [dataMin, dataMax] = this.extent(
      axes.filter((axis) => !isFiniteNumber(axis.max)).map((axis) => axis.name)
    );
    let min = isFiniteNumber(givenMin) ? givenMin : dataMin;
    if (isFiniteNumber(givenMax)) {
      return { min, max: givenMax };
    }
    const range = dataMax - min;
    const [zero = 0, one = range > 0 ? range : 1] = ticksWithin(
      0,
      range > 0 ? range : 1,
      this.rings
    );
    const step = one - zero;
    if (!isFiniteNumber(givenMin)) {
      min = Math.floor(min / step + 1e-9) * step;
    }
    this.rings = clamp(Math.ceil((dataMax - min) / step - 1e-9) || 1, 1, 20);
    const max = min + this.rings * step;
    return Number.isFinite(max - min) ? { min, max } : { min: 0, max: 1 };
  }

  // ==========================================================================
  // Definitions
  // ==========================================================================

  protected createDefinitions(): void {
    if (!this.defs) {
      return;
    }
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
    softenGlow(this.defs);
    this.series.forEach((_, index) => {
      const color = this.colorOf(index);
      const { areaOpacity } = this.options;
      const gradient = createRadialGradient(
        this.ref(`area-${index}`),
        [
          { offset: '0%', color, opacity: areaOpacity * 0.35 },
          { offset: '100%', color, opacity: areaOpacity * 1.65 },
        ],
        { cx: '0', cy: '0' }
      );
      gradient.setAttribute('gradientUnits', 'userSpaceOnUse');
      this.defs?.appendChild(gradient);
    });
  }

  // ==========================================================================
  // Layout
  // ==========================================================================

  private spokePoint(spoke: Spoke, radius: number): Point {
    const point = pointOnCircle(0, 0, radius, spoke.angle);
    return { x: round(point.x, 2), y: round(point.y, 2) };
  }

  /**
   * Largest grid that leaves room for the axis labels. A pentagon or triangle reaches less far
   * down than up, so the centre moves to use the height.
   */
  private measure(inset: ChartPadding): Geometry {
    const padding = this.options.padding as ChartPadding;
    const left = padding.left + inset.left;
    const right = Math.max(left, this.options.width - padding.right - inset.right);
    const top = padding.top + inset.top;
    const height = Math.max(0, this.options.height - padding.bottom - inset.bottom - top);
    const half = (right - left) / 2;

    const circular = this.circularGrid();
    const sines = this.spokes.map((spoke) => Math.sin(spoke.angle));
    const up = circular ? 1 : Math.max(...sines.map((sine) => -sine));
    const down = circular ? 1 : Math.max(...sines);

    let margin = this.options.pointRadius + 2;
    const labels = this.options.showLabels && this.spokes.length > 0;
    if (labels) {
      margin = LABEL_GAP + Math.max(...this.spokes.map(labelHeight));
    }
    let radius = Math.max(0, Math.min((height - 2 * margin) / (up + down), half - 4));
    if (labels) {
      let fitted = radius;
      for (const spoke of this.spokes) {
        const reach = Math.abs(Math.cos(spoke.angle));
        if (reach > 0.02) {
          const width = labelWidth(spoke.lines, spoke.range);
          fitted = Math.min(fitted, (half - width - 1) / reach - LABEL_GAP);
        }
      }
      radius = Math.max(radius * MIN_GRID_SHARE, fitted);
    }

    const spare = Math.max(0, height - 2 * margin - radius * (up + down));
    return {
      centerX: (left + right) / 2,
      centerY: top + Math.min(margin, height / 2) + spare / 2 + radius * up,
      radius,
      left,
      right,
    };
  }

  /** Rings are circles on request, and when there are too few or too many axes for a polygon */
  private circularGrid(): boolean {
    const count = this.spokes.length;
    return this.options.gridShape === 'circle' || count < 3 || count > 60;
  }

  /** Every n-th spoke, so that `gap` pixels stay between them on the outer ring */
  private spokeStep(radius: number, gap: number): number {
    return Math.max(1, Math.ceil((gap * this.spokes.length) / Math.max(1, 2 * Math.PI * radius)));
  }

  private placeLabel(index: number, step: number, geometry: Geometry): PlacedLabel {
    const spoke = this.spokes[index];
    const { centerX, centerY, radius, left, right } = geometry;
    const height = labelHeight(spoke);
    const anchorOf = (other: Spoke): Point => {
      const point = pointOnCircle(centerX, centerY, radius + LABEL_GAP, other.angle);
      // The box grows away from the grid: up at the top, down at the bottom, level at the sides
      return { x: point.x, y: point.y + (labelHeight(other) / 2) * Math.sin(other.angle) };
    };
    const { x, y } = anchorOf(spoke);
    const cosine = Math.cos(spoke.angle);
    const anchor = Math.abs(cosine) < 0.02 ? 'middle' : cosine > 0 ? 'start' : 'end';

    let room = anchor === 'start' ? right - x : x - left;
    if (anchor === 'middle') {
      room = 2 * Math.min(right - x, x - left);
      // At the poles the neighbours start on the same line: stay between them
      for (const other of [index - step, index + step]) {
        const neighbour = this.spokes[(other + this.spokes.length) % this.spokes.length];
        const near = anchorOf(neighbour);
        const reach = (height + labelHeight(neighbour)) / 2;
        if (neighbour !== spoke && Math.abs(near.y - y) < reach) {
          room = Math.min(room, 2 * (Math.abs(near.x - x) - 7));
        }
      }
    }
    const lines = spoke.lines.map((line) => fitLabel(line, room, LABEL_SIZE));
    const width = labelWidth(lines, spoke.range);
    const start = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
    return {
      x,
      y,
      left: start,
      right: start + width,
      height,
      anchor,
      lines,
      unreadable: lines.some((line, i) => line !== spoke.lines[i] && Array.from(line).length < 5),
      spoke,
    };
  }

  /** Axis labels, thinned evenly until no two overlap */
  private placeLabels(geometry: Geometry): PlacedLabel[] {
    const count = this.spokes.length;
    let labels: PlacedLabel[] = [];
    for (let step = this.spokeStep(geometry.radius, 6); step <= count; step++) {
      labels = [];
      for (let i = 0; i < count && (i === 0 || i + step <= count); i += step) {
        labels.push(this.placeLabel(i, step, geometry));
      }
      const clear = labels.every(
        (label, i) =>
          !label.unreadable &&
          (labels.length === 1 || !overlaps(label, labels[(i + 1) % labels.length]))
      );
      if (clear) {
        break;
      }
    }
    return labels;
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
    this.marks = [];
    this.cursor = null;
    this.chartArea?.remove();
    const prefix = this.options.classPrefix;
    this.chartArea = createGroup(`${prefix}__area`);
    this.svg.appendChild(this.chartArea);

    this.resolveData();
    const legend = createMarkerLegend(
      this.options.legend.show && this.series.length > 1
        ? this.series.flatMap((series, i) =>
            series.visible === false
              ? []
              : [{ name: series.name, color: this.colorOf(i), shape: seriesMarker(i) }]
          )
        : [],
      this.options.legend,
      this.options,
      prefix
    );
    const geometry = this.measure(legend.inset);
    const { centerX, centerY, radius } = geometry;
    this.defs
      ?.querySelectorAll('radialGradient')
      .forEach((gradient) => gradient.setAttribute('r', String(round(radius, 2))));

    const center = `translate(${round(centerX, 2)}, ${round(centerY, 2)})`;
    const plot = createGroup(`${prefix}__plot`, center);
    plot.appendChild(this.createGrid(radius));
    const outlines = createGroup(`${prefix}__outlines`);
    outlines.setAttribute('aria-hidden', 'true');
    outlines.setAttribute('pointer-events', 'none');
    const markers = createGroup(`${prefix}__markers`);
    const shown = this.series.map((_, i) => i).filter((i) => (this.values[i]?.size ?? 0) > 0);
    shown.forEach((index, order) => {
      const vertices = this.vertices(index, radius);
      const outline = this.createOutline(index, vertices);
      const points = createGroup(`${prefix}__series`);
      points.setAttribute('data-series-id', this.series[index].id);
      if (this.options.showPoints) {
        this.addMarkers(points, index, vertices, radius);
      }
      if (animate) {
        this.growFromCenter([outline, points], order, shown.length);
      }
      outlines.appendChild(outline);
      markers.appendChild(points);
    });
    plot.append(outlines, this.createLevelLabels(radius), markers);
    this.chartArea.appendChild(plot);

    if (this.options.showLabels) {
      this.chartArea.appendChild(this.createAxisLabels(geometry));
    }
    this.chartArea.appendChild(legend.element);
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.updateAccessibility('Radar chart', this.summary());
  }

  private ringPath(radius: number): string {
    if (this.circularGrid()) {
      return markerPath('circle', 0, 0, radius);
    }
    return pointsToPath(
      this.spokes.map((spoke) => this.spokePoint(spoke, radius)),
      true
    );
  }

  private createGrid(radius: number): SVGGElement {
    const prefix = this.options.classPrefix;
    const grid = createGroup(`${prefix}__grid`);
    grid.setAttribute('aria-hidden', 'true');

    // One path: with the even-odd rule every other band between rings is tinted
    const rings = Array.from({ length: this.rings }, (_, i) =>
      this.ringPath((radius * (this.rings - i)) / this.rings)
    );
    const bands = createPath(rings.join(' '), {
      stroke: uiColors.grid,
      strokeWidth: 1,
      // High-contrast grid lines are bright: a tint of them would drown the data
      fill: prefersHighContrast(this.container) ? 'none' : uiColors.grid,
      className: `${prefix}__radar-rings`,
    });
    bands.setAttribute('fill-rule', 'evenodd');
    bands.setAttribute('fill-opacity', '0.35');
    grid.appendChild(bands);

    const step = this.spokeStep(radius, MIN_SPOKE_GAP);
    const shown = this.spokes.filter((_, i) => i % step === 0);
    const line = (spoke: Spoke, from: number, to: number) => {
      const a = this.spokePoint(spoke, from);
      const b = this.spokePoint(spoke, to);
      return `M${a.x} ${a.y}L${b.x} ${b.y}`;
    };
    grid.appendChild(
      createPath(shown.map((spoke) => line(spoke, 0, radius)).join(''), {
        stroke: uiColors.grid,
        strokeWidth: 1,
        className: `${prefix}__radar-spokes`,
      })
    );
    // Outer ring, and a notch where each axis leaves it
    grid.appendChild(
      createPath(
        this.ringPath(radius) + shown.map((spoke) => line(spoke, radius, radius + 5)).join(''),
        {
          stroke: uiColors.axis,
          strokeWidth: 1,
          strokeLinecap: 'butt',
          strokeLinejoin: 'miter',
          className: `${prefix}__axis-line`,
        }
      )
    );
    grid.appendChild(createCircle(0, 0, 1.5, { fill: uiColors.axis }));
    if (this.options.gridShape === 'circle') {
      // Bearing marks of a radar scope, every five degrees
      const marks = Array.from({ length: 72 }, (_, i) => {
        const angle = degToRad(i * 5);
        const from = pointOnCircle(0, 0, radius + 2, angle);
        const to = pointOnCircle(0, 0, radius + (i % 6 === 0 ? 6 : 4), angle);
        return `M${round(from.x, 2)} ${round(from.y, 2)}L${round(to.x, 2)} ${round(to.y, 2)}`;
      });
      grid.appendChild(
        createPath(marks.join(''), {
          stroke: uiColors.axis,
          strokeWidth: 1,
          strokeLinecap: 'butt',
          className: `${prefix}__radar-bearings`,
        })
      );
    }
    return grid;
  }

  /** Ring values beside the first axis; per-axis scales are written under the axis names instead */
  private createLevelLabels(radius: number): SVGGElement {
    const prefix = this.options.classPrefix;
    const group = createGroup(`${prefix}__levels`);
    group.setAttribute('aria-hidden', 'true');
    group.setAttribute('pointer-events', 'none');
    if (!this.options.showLevelLabels || this.spokes.length === 0 || !this.sameScale) {
      return group;
    }
    const [spoke] = this.spokes;
    const every = Math.max(1, Math.ceil((13 * this.rings) / Math.max(1, radius)));
    for (let ring = this.rings; ring > 0; ring -= every) {
      const point = this.spokePoint(spoke, (radius * ring) / this.rings);
      const value = spoke.min + ((spoke.max - spoke.min) * ring) / this.rings;
      const label = createText(
        point.x - 6,
        point.y,
        this.formatValue(Number(value.toPrecision(12))),
        {
          fill: uiColors.text,
          fontSize: 10,
          textAnchor: 'end',
          className: `${prefix}__level-label`,
        }
      );
      // A halo keeps the value legible where an outline runs through it
      label.style.setProperty('stroke', uiColors.background);
      label.style.setProperty('stroke-width', '3px');
      label.style.setProperty('paint-order', 'stroke');
      group.appendChild(label);
    }
    return group;
  }

  /** Points of a series in axis order; an axis without a value is left out */
  private vertices(index: number, radius: number): Vertex[] {
    return this.spokes.flatMap((spoke, i) => {
      const datum = this.values[index].get(spoke.name);
      const ratio = datum ? (datum.y - spoke.min) / (spoke.max - spoke.min) : NaN;
      return datum && Number.isFinite(ratio)
        ? [{ ...this.spokePoint(spoke, radius * clamp(ratio, 0, 1)), spoke: i, datum }]
        : [];
    });
  }

  /**
   * Outline and area of a series. A missing value opens the outline there, and the area falls back
   * to the centre, unless connectNulls is set.
   */
  private createOutline(index: number, vertices: Vertex[]): SVGGElement {
    const prefix = this.options.classPrefix;
    const group = createGroup(`${prefix}__series`);
    const closed = this.options.connectNulls || vertices.length === this.spokes.length;
    const runs: Vertex[][] = [];
    if (closed) {
      runs.push(vertices);
    } else {
      for (const vertex of vertices) {
        const run = runs[runs.length - 1];
        if (run && run[run.length - 1].spoke === vertex.spoke - 1) {
          run.push(vertex);
        } else {
          runs.push([vertex]);
        }
      }
      // The last axis neighbours the first
      const last = runs[runs.length - 1];
      if (
        runs.length > 1 &&
        runs[0][0].spoke === 0 &&
        last[last.length - 1].spoke === this.spokes.length - 1
      ) {
        runs[0] = [...last, ...runs[0]];
        runs.pop();
      }
    }

    if (this.options.showArea) {
      const area = runs
        .filter((run) => run.length > (closed ? 2 : 1))
        .map((run) => pointsToPath(closed ? run : [...run, { x: 0, y: 0 }], true))
        .join(' ');
      if (area) {
        group.appendChild(
          createPath(area, {
            fill: this.url(`area-${index}`),
            stroke: 'none',
            className: `${prefix}__area-fill`,
          })
        );
      }
    }
    const line = runs
      .filter((run) => run.length > 1)
      .map((run) => pointsToPath(run, closed))
      .join(' ');
    if (line) {
      const path = createPath(line, {
        stroke: this.colorOf(index),
        strokeWidth: this.options.lineWidth,
        strokeLinejoin: 'bevel',
        className: `${prefix}__line`,
      });
      this.applyGlow(path);
      group.appendChild(path);
    }
    return group;
  }

  private addMarkers(group: SVGGElement, index: number, vertices: Vertex[], radius: number): void {
    const { classPrefix, pointRadius } = this.options;
    const series = this.series[index];
    const color = this.colorOf(index);
    const step = this.spokeStep(radius, Math.min(MIN_SPOKE_GAP, pointRadius));

    for (const vertex of vertices) {
      if (vertex.spoke % step !== 0) {
        continue;
      }
      const { datum: point, spoke } = vertex;
      const marker = createPath(markerPath(seriesMarker(index), vertex.x, vertex.y, pointRadius), {
        fill: color,
        stroke: uiColors.background,
        strokeWidth: 1,
        className: `${classPrefix}__marker`,
      });
      const { name } = this.spokes[spoke];
      const value = this.formatValue(point.y);
      this.marks.push({ series: index, spoke, value: Math.hypot(vertex.x, vertex.y) });
      this.addItem({
        element: marker,
        label: this.series.length === 1 ? `${name}: ${value}` : `${series.name}, ${name}: ${value}`,
        enter: (event) => {
          this.moveCursor(vertex, color, radius);
          this.emit('pointHover', {
            type: 'pointHover',
            target: marker,
            data: { point, series },
            originalEvent: event,
          });
          this.showTooltip(
            this.options.tooltip.formatter
              ? this.options.tooltip.formatter(point, series)
              : dataPointContent(series.name, color, name, value, 'circle'),
            marker
          );
        },
        leave: () => {
          this.clearCursor();
          this.hideTooltip();
        },
        activate: (event) =>
          this.emit('pointClick', {
            type: 'pointClick',
            target: marker,
            data: { point, series },
            originalEvent: event,
          }),
      });
      group.appendChild(marker);
    }
  }

  private createAxisLabels(geometry: Geometry): SVGGElement {
    const prefix = this.options.classPrefix;
    const group = createGroup(`${prefix}__labels`);
    group.setAttribute('aria-hidden', 'true');
    for (const { x, y, lines, anchor, spoke } of this.placeLabels(geometry)) {
      const rows = [...lines, ...(spoke.range ? [spoke.range] : [])];
      rows.forEach((row, i) => {
        const isRange = i === lines.length;
        group.appendChild(
          createText(round(x, 2), round(y + (i - (rows.length - 1) / 2) * LINE_HEIGHT, 2), row, {
            fill: uiColors.text,
            fontSize: isRange ? RANGE_SIZE : LABEL_SIZE,
            textAnchor: anchor,
            className: `${prefix}__${isRange ? 'axis-range' : 'axis-label'}`,
            title: isRange ? row : spoke.name,
          })
        );
      });
    }
    return group;
  }

  /** Lights the axis of the active value and brackets its marker */
  private moveCursor(vertex: Vertex, color: string, radius: number): void {
    this.clearCursor();
    const { classPrefix, pointRadius } = this.options;
    const cursor = createGroup(`${classPrefix}__cursor`);
    cursor.setAttribute('aria-hidden', 'true');
    cursor.setAttribute('pointer-events', 'none');
    const end = this.spokePoint(this.spokes[vertex.spoke], radius + 5);
    cursor.append(
      createPath(`M0 0L${end.x} ${end.y}`, {
        stroke: color,
        strokeWidth: 1,
        strokeDasharray: '2 3',
        strokeLinecap: 'butt',
        className: `${classPrefix}__cursor-line`,
      }),
      createReticle(vertex.x, vertex.y, pointRadius, classPrefix)
    );
    this.chartArea?.querySelector(`.${classPrefix}__plot`)?.appendChild(cursor);
    this.cursor = cursor;
  }

  private clearCursor(): void {
    this.cursor?.remove();
    this.cursor = null;
  }

  private growFromCenter(groups: SVGGElement[], index: number, count: number): void {
    const { duration, easing } = this.options.animation;
    const delay = `${this.staggerDelay(index, count)}ms`;
    for (const group of groups) {
      group.style.opacity = '0';
      group.style.transform = 'scale(0)';
      group.style.transition = `opacity ${duration}ms, transform ${duration}ms ${cssEasing(easing)}`;
      group.style.transitionDelay = delay;
      this.nextFrame(() => {
        group.style.opacity = '1';
        group.style.transform = 'scale(1)';
      });
    }
  }

  // ==========================================================================
  // Keyboard and Accessibility
  // ==========================================================================

  /**
   * Left and right walk round the axes of a series, up and down step through the series on one
   * axis by value.
   */
  private neighbour(index: number, key: string): number {
    const from = this.marks[index];
    const forward = key === 'ArrowRight' || key === 'ArrowUp';
    const ring = key === 'ArrowRight' || key === 'ArrowLeft';
    const line = this.marks
      .map((mark, i) => ({ ...mark, i }))
      .filter((mark) => (ring ? mark.series === from.series : mark.spoke === from.spoke));
    if (!ring) {
      line.sort((a, b) => a.value - b.value || a.series - b.series);
    }
    const next = line.findIndex((mark) => mark.i === index) + (forward ? 1 : -1);
    return (ring ? line[(next + line.length) % line.length] : line[next])?.i ?? index;
  }

  private summary(): string {
    const visible = this.series.filter((series) => series.visible !== false);
    const names = this.spokes.slice(0, 12).map((spoke) => spoke.name);
    const more = this.spokes.length > names.length ? ', …' : '';
    const axes = names.length > 0 ? ` ${this.spokes.length} axes: ${names.join(', ')}${more}.` : '';
    return `${seriesSummary(visible, this.options.locale)}${axes}`;
  }

  /** One row per axis, one column per series, and the scale when the axes differ */
  protected override getTableData(): ChartDataTable {
    const shown = this.series.map((_, i) => i).filter((i) => this.series[i].visible !== false);
    const ranges = !this.sameScale;
    return {
      caption: this.options.ariaLabel || 'Radar chart',
      headers: ['Axis', ...shown.map((i) => this.series[i].name), ...(ranges ? ['Range'] : [])],
      rows: this.spokes.map((spoke) => [
        spoke.name,
        ...shown.map((i) => {
          const point = this.values[i].get(spoke.name);
          return point ? this.formatValue(point.y) : '';
        }),
        ...(ranges ? [spoke.range] : []),
      ]),
    };
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update chart with new data
   */
  update(data: DataPoint[] | DataSeries[]): void {
    this.options.data = data;
    this.series = normalizeSeries(data);
    this.requestEntryAnimation();
    this.rebuildDefinitions();
    this.render();
  }

  /**
   * Update chart options. Data, axes, theme, size and effects may all change.
   */
  setOptions(options: Partial<RadarChartOptions>): void {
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

  /**
   * Destroy chart and clean up
   */
  override destroy(): void {
    this.series = [];
    this.spokes = [];
    this.values = [];
    this.marks = [];
    this.cursor = null;
    super.destroy();
  }
}

export default RadarChart;
