/**
 * CyberCore Charts - Annotations
 * Thresholds, target ranges and event markers drawn over a line or bar chart.
 * The cursor of linked charts is drawn with the same marks.
 */

import { formatX, isPresent } from '../charts/series';
import { fitLabel, formatNumber, textWidth } from '../utils/format';
import { clamp } from '../utils/math';
import { createGroup, createPath, createRect, createText, setAttributes } from '../utils/svg';
import { safeColor, themeColor, uiColors } from '../utils/theme';

import type { ChartAnnotation, DataPoint } from '../types';

/**
 * Where values and categories sit inside the plot of the current render
 */
export interface PlotFrame {
  width: number;
  height: number;
  /** Values run along the x axis (horizontal bars) */
  flipped: boolean;
  /** Position of a `y` value on the value axis */
  value(y: number): number;
  /** Start, centre and end of an `x` value on the category axis; null when it has no place */
  slot(x: DataPoint['x']): [number, number, number] | null;
}

type Span = [number, number];

/** Place of a label: centre and width, in plot coordinates */
export type LabelSpot = [x: number, y: number, width: number];

/** Half the size of a point's diamond */
export const MARK = 7;

const FONT_SIZE = 11;
/** Height of a label, and the room it keeps from other things */
const ROW = 16;
const GAP = 4;

/** Finite `y` values of the annotations, for the value axis to include */
export function annotationValues(annotations: ChartAnnotation[] = []): number[] {
  return annotations.flatMap((annotation) => annotation.y ?? []).filter(Number.isFinite);
}

/** Plain-language list of the annotations for the chart's description */
export function annotationSummary(annotations: ChartAnnotation[], locale?: string): string {
  const text = (value: DataPoint['x']) =>
    typeof value === 'number' ? formatNumber(value, locale) : formatX(value, locale);
  const items = annotations.map(({ label, type, x, y }) => {
    const place = [x, y].filter(isPresent).map((value) => [value].flat().map(text).join(' to '));
    return `${label ? `${label}, ` : ''}${type} at ${place.join(', ')}`;
  });
  return ` Annotations: ${items.join('; ')}.`;
}

/** The part of [0, length] between the first and the last position, or null outside it */
function visible(positions: number[], length: number): Span | null {
  const from = Math.max(0, Math.min(...positions));
  const to = Math.min(length, Math.max(...positions));
  return from <= to ? [from, to] : null;
}

/** Horizontal and vertical extent of an annotation; null when there is nothing to draw */
function extentOf({ type, x, y }: ChartAnnotation, frame: PlotFrame): [Span, Span] | null {
  const { width, height, flipped } = frame;
  const [along, across] = flipped ? [height, width] : [width, height];
  // An axis the annotation does not limit is spanned
  const values = isPresent(y) ? [y].flat().map((value) => frame.value(value)) : [0, across];
  // A threshold spans every category
  const slots =
    isPresent(x) && !(type === 'line' && isPresent(y))
      ? [x].flat().map((value) => frame.slot(value) ?? [NaN, NaN, NaN])
      : [[0, 0, along]];
  const category = visible(
    slots.flatMap(([start, centre, end]) =>
      type === 'band' || !isPresent(x) ? [start, end] : centre
    ),
    along
  );
  const value = visible(values, across);
  if (!category || !value || !(isPresent(x) || isPresent(y))) {
    return null;
  }
  return flipped ? [value, category] : [category, value];
}

/**
 * Draws annotations.
 * @param taken - Text already on the chart (the legend); labels keep clear of it
 * @returns the layer that belongs behind the data (bands) and the one above it
 */
export function drawAnnotations(
  annotations: ChartAnnotation[],
  frame: PlotFrame,
  className: string,
  transform: string,
  taken: LabelSpot[]
): SVGGElement[] {
  const layers = [0, 1].map(() => {
    const layer = createGroup(`${className}s`, transform);
    // Described in <desc>; the marks underneath stay reachable
    setAttributes(layer, { 'aria-hidden': 'true', 'pointer-events': 'none' });
    return layer;
  });
  const spots = [...taken];
  // Drawn last, so no line crosses them
  const texts: SVGTextElement[] = [];

  for (const annotation of annotations) {
    const extent = extentOf(annotation, frame);
    if (!extent) {
      continue;
    }
    const [[x1, x2], [y1, y2]] = extent;
    const { type, label, color, theme = 'yellow' } = annotation;
    const stroke = color ? safeColor(color) : themeColor(theme);
    const band = type === 'band';
    const upright = type === 'line' && y1 !== y2;
    const mark = band
      ? createRect(x1, y1, x2 - x1, y2 - y1, { fill: stroke, stroke })
      : createPath(
          type === 'line'
            ? `M ${x1} ${y1} L ${x2} ${y2}`
            : `M ${x1} ${y1 - MARK} l ${MARK} ${MARK} l -${MARK} ${MARK} l -${MARK} -${MARK} Z`,
          { stroke }
        );
    setAttributes(mark, {
      class: `${className} ${className}--${type}`,
      'fill-opacity': band ? 0.12 : undefined,
      'stroke-opacity': band ? 0.4 : undefined,
      'stroke-dasharray': type === 'line' ? '8 4' : undefined,
    });
    layers[band ? 0 : 1].appendChild(mark);
    if (!label) {
      continue;
    }

    const text = fitLabel(label, frame.width - GAP * 2, FONT_SIZE);
    const width = textWidth(text, FONT_SIZE);
    const half = width / 2 + GAP;
    // Beside an upright line, over the middle of a short mark, at the end of a long one
    let x = x2 - x1 < frame.width ? (x1 + x2) / 2 : x2;
    if (upright) {
      x += x + half * 2 < frame.width ? half : -half;
    }
    x = clamp(x, half, frame.width - half);
    const near = band || upright || y1 < ROW * 1.5 ? y1 + ROW * 0.75 : y1 - ROW * 0.75;
    const free = (y: number) =>
      y >= ROW / 2 &&
      y <= frame.height - ROW / 2 &&
      !spots.some(
        (spot) => Math.abs(spot[0] - x) < spot[2] / 2 + half && Math.abs(spot[1] - y) < ROW
      );
    // The nearest row that is free, below before above
    let y = clamp(near, ROW / 2, frame.height - ROW / 2);
    for (let shift = 0; shift < frame.height; shift += ROW / 2) {
      const row = [near + shift, near - shift].find(free);
      if (row !== undefined) {
        y = row;
        break;
      }
    }
    spots.push([x, y, width]);
    const element = createText(x, y, text, {
      fill: uiColors.text,
      fontSize: FONT_SIZE,
      className: `${className}-label`,
      title: label,
    });
    // A halo in the surface colour keeps the text readable over lines and bars
    setAttributes(element, {
      stroke: uiColors.background,
      'stroke-width': 4,
      'paint-order': 'stroke',
    });
    texts.push(element);
  }
  layers[1].append(...texts);
  return layers;
}
