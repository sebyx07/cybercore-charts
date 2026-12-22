/**
 * CyberCore Charts - Markers
 * Marker shapes, the marker legend and the target reticle shared by the radar
 * and scatter charts: a series is told apart by shape as well as by colour.
 */

import { formatNumber } from '../utils/format';
import { round } from '../utils/math';
import { createPath } from '../utils/svg';
import { uiColors } from '../utils/theme';

import { drawLegend, layoutLegend } from './legend';

import type { ChartItem, LegendEntry } from './BaseChart';
import type { ChartPadding, LegendConfig, MarkerShape } from '../types';

// ============================================================================
// Shapes
// ============================================================================

/** Seven shapes against six palette hues: a shape and hue pair repeats after 42 series */
const SHAPE_ORDER: MarkerShape[] = [
  'circle',
  'diamond',
  'triangle',
  'square',
  'cross',
  'triangle-down',
  'star',
];

/** Corners as x, y pairs for radius 1. Each polygon has the area of the unit circle. */
const CORNERS: Record<Exclude<MarkerShape, 'circle'>, number[]> = {
  diamond: [0, -1.253, 1.253, 0, 0, 1.253, -1.253, 0],
  triangle: [0, -1.555, 1.347, 0.778, -1.347, 0.778],
  square: [-0.886, -0.886, 0.886, -0.886, 0.886, 0.886, -0.886, 0.886],
  cross: [
    -0.396, -1.189, 0.396, -1.189, 0.396, -0.396, 1.189, -0.396, 1.189, 0.396, 0.396, 0.396, 0.396,
    1.189, -0.396, 1.189, -0.396, 0.396, -1.189, 0.396, -1.189, -0.396, -0.396, -0.396,
  ],
  'triangle-down': [0, 1.555, -1.347, -0.778, 1.347, -0.778],
  star: [
    0, -1.71, 0.459, -0.459, 1.71, 0, 0.459, 0.459, 0, 1.71, -0.459, 0.459, -1.71, 0, -0.459,
    -0.459,
  ],
};

/** Marker of the series at `index` */
export function seriesMarker(index: number): MarkerShape {
  return SHAPE_ORDER[index % SHAPE_ORDER.length];
}

/** Path data of a marker centred on (x, y) with the area of a circle of `radius` */
export function markerPath(shape: MarkerShape, x: number, y: number, radius: number): string {
  const corners = shape === 'circle' ? undefined : CORNERS[shape];
  const r = round(radius, 2);
  if (!corners) {
    const arc = `a${r} ${r} 0 1 0`;
    return `M${round(x - r, 2)} ${round(y, 2)}${arc} ${2 * r} 0${arc} ${-2 * r} 0Z`;
  }
  let path = '';
  for (let i = 0; i < corners.length; i += 2) {
    path += `${i === 0 ? 'M' : 'L'}${round(x + corners[i] * r, 2)} ${round(y + corners[i + 1] * r, 2)}`;
  }
  return `${path}Z`;
}

/** Corner brackets around the active mark, visible against any marker colour */
export function createReticle(
  x: number,
  y: number,
  radius: number,
  prefix: string
): SVGPathElement {
  const half = radius + 6;
  const arm = Math.min(half, 5);
  const corner = (sx: number, sy: number) =>
    `M${round(x + sx * half, 2)} ${round(y + sy * (half - arm), 2)}v${sy * arm}h${-sx * arm}`;
  return createPath(corner(-1, -1) + corner(1, -1) + corner(1, 1) + corner(-1, 1), {
    stroke: uiColors.focus,
    strokeWidth: 1.5,
    strokeLinecap: 'butt',
    strokeLinejoin: 'miter',
    className: `${prefix}__reticle`,
  });
}

/**
 * Turns the shared glow filter into a soft halo that also shows on thin outlines and small
 * markers. Its region covers the whole chart: one sized by the bounding box would hide a
 * straight line, whose box has no width or no height.
 */
export function softenGlow(defs: SVGDefsElement | null): void {
  const filter = defs?.querySelector('filter');
  filter?.setAttribute('filterUnits', 'userSpaceOnUse');
  filter
    ?.querySelector('feColorMatrix')
    ?.setAttribute('values', '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1.6 0');
}

// ============================================================================
// Values
// ============================================================================

/** Like formatNumber, but small quantities keep three significant digits instead of reading "0" */
export function formatQuantity(value: number, locale?: string): string {
  return value !== 0 && Math.abs(value) < 0.01
    ? new Intl.NumberFormat(locale, { maximumSignificantDigits: 3 }).format(value)
    : formatNumber(value, locale);
}

// ============================================================================
// Legend
// ============================================================================

export interface MarkerLegendEntry extends LegendEntry {
  shape: MarkerShape;
}

/**
 * Legend with the marker of each series.
 * @returns the legend and the space it takes from each side of the chart
 */
export function createMarkerLegend(
  entries: MarkerLegendEntry[],
  config: LegendConfig,
  size: { width: number; height: number },
  prefix: string
): { element: SVGGElement; inset: ChartPadding } {
  const layout = layoutLegend(
    entries.map((entry) => entry.name),
    config,
    size
  );
  const element = drawLegend(layout, entries, prefix, ({ color, shape }, x, y) =>
    createPath(markerPath(shape, x + 8, y, 4.5), {
      fill: color,
      stroke: 'none',
      className: `${prefix}__legend-icon`,
    })
  );
  return { element, inset: layout.inset };
}

// ============================================================================
// Keyboard
// ============================================================================

/**
 * Arrow keys that follow the layout instead of the drawing order: `pick` gets the focused mark's
 * index and the arrow key, and returns the index of the mark to focus. Runs in the capture phase
 * on the chart's own root, ahead of BaseChart's previous/next handling, and goes away with it.
 */
export function bindArrowKeys(
  svg: SVGSVGElement,
  items: () => ChartItem[],
  pick: (index: number, key: string) => number
): void {
  svg.addEventListener(
    'keydown',
    (event) => {
      const marks = items();
      const index = marks.findIndex((item) => item.element === event.target);
      if (index === -1 || !event.key.startsWith('Arrow')) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const target = marks[pick(index, event.key)]?.element;
      if (target && target !== event.target) {
        marks[index].element.setAttribute('tabindex', '-1');
        target.setAttribute('tabindex', '0');
        target.focus();
      }
    },
    true
  );
}
