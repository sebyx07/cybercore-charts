/**
 * CyberCore Charts - Legend Layout
 * Where legend entries go, and how they are drawn. The layout is a pure
 * function, so a chart can ask how much room its legend takes before drawing.
 */

import { LEGEND } from '../constants';
import { fitLabel, textWidth } from '../utils/format';
import { createGroup, createText } from '../utils/svg';
import { uiColors } from '../utils/theme';

import type { LegendEntry } from './BaseChart';
import type { ChartPadding, LegendConfig } from '../types';

export interface LegendSlot {
  /** Left edge of the icon; the text starts LEGEND_ICON further right */
  x: number;
  /** Centre of the row */
  y: number;
  text: string;
  /** Full text, when it had to be cut */
  title: string;
  /** Entry shown here; undefined for the "+n" that counts the entries left out */
  index?: number;
}

export interface LegendLayout {
  slots: LegendSlot[];
  /** Space the legend takes from each side of the chart */
  inset: ChartPadding;
}

interface Size {
  width?: number;
  height?: number;
}

const { ITEM_SPACING, ICON_SIZE, ICON_TEXT_GAP, TOP_MARGIN } = LEGEND;
/** Icon and the gap to its text */
export const LEGEND_ICON = ICON_SIZE + ICON_TEXT_GAP;
export const LEGEND_FONT_SIZE = 11;
export const LEGEND_ROW = 18;
const ITEM_GAP = 16;
const EDGE = 10;
/** Narrower charts move a side legend to the top, where it can wrap */
const MIN_SIDE_WIDTH = 420;

/**
 * Lays out a legend that wraps, honours position and alignment, and takes at most a third of the
 * chart; entries beyond that are counted in a last "+n".
 */
export function layoutLegend(
  names: string[],
  { position = 'top', align = 'end' }: LegendConfig,
  { width = 0, height = 0 }: Size
): LegendLayout {
  const inset: ChartPadding = { top: 0, right: 0, bottom: 0, left: 0 };
  const side = (position === 'left' || position === 'right') && width >= MIN_SIDE_WIDTH;
  const room = Math.max(0, side ? width / 3 : width - 2 * EDGE);
  const maxRows = Math.max(
    1,
    Math.floor((side ? height - 2 * EDGE : Math.max(0, height) / 3) / LEGEND_ROW)
  );
  const widthOf = (text: string) =>
    Math.min(room, LEGEND_ICON + Math.ceil(textWidth(text, LEGEND_FONT_SIZE)));

  const rows: Array<{ width: number; items: number[] }> = [];
  names.forEach((name, index) => {
    const row = rows[rows.length - 1];
    const needed = widthOf(name);
    if (row && !side && row.width + ITEM_GAP + needed <= room) {
      row.items.push(index);
      row.width += ITEM_GAP + needed;
    } else {
      rows.push({ width: needed, items: [index] });
    }
  });
  let hidden = 0;
  if (rows.length > maxRows) {
    hidden = rows.splice(maxRows - 1).reduce((sum, row) => sum + row.items.length, 0);
    rows.push({ width: widthOf(`+${hidden}`), items: [] });
  }
  if (rows.length === 0) {
    return { slots: [], inset };
  }

  const blockWidth = Math.max(...rows.map((row) => row.width));
  const blockHeight = rows.length * LEGEND_ROW;
  const aligned = (space: number, length: number) =>
    align === 'start' ? 0 : align === 'center' ? (space - length) / 2 : space - length;

  let first = TOP_MARGIN;
  if (side) {
    first = EDGE + LEGEND_ROW / 2 + aligned(height - 2 * EDGE, blockHeight);
    inset[position === 'left' ? 'left' : 'right'] = blockWidth + EDGE;
  } else if (position === 'bottom') {
    first = height - blockHeight + LEGEND_ROW / 2 - 2;
    inset.bottom = blockHeight;
  } else {
    inset.top = blockHeight;
  }

  const slots = rows.flatMap((row, i) => {
    let x = EDGE + aligned(room, row.width);
    if (side) {
      x = position === 'left' ? EDGE : width - EDGE - blockWidth;
    }
    const y = first + i * LEGEND_ROW;
    if (row.items.length === 0) {
      return [{ x, y, text: `+${hidden}`, title: `+${hidden}` }];
    }
    return row.items.map((index): LegendSlot => {
      const name = names[index];
      const slot = {
        x,
        y,
        text: fitLabel(name, room - LEGEND_ICON, LEGEND_FONT_SIZE),
        title: name,
        index,
      };
      x += widthOf(name) + ITEM_GAP;
      return slot;
    });
  });
  return { slots, inset };
}

/**
 * Legend of the line and bar charts: one right-aligned row of fixed slots along the top as long as
 * that fits and nothing else is asked for, otherwise the layout above.
 */
export function layoutSeriesLegend(
  names: string[],
  config: LegendConfig = {},
  size: Size
): LegendLayout {
  const { position = 'top', align = 'end' } = config;
  const start = (size.width ?? 0) - names.length * ITEM_SPACING;
  if (position !== 'top' || align !== 'end' || start < 0) {
    const layout = layoutLegend(names, config, size);
    // The first row along the top sits in the padding above the plot
    layout.inset.top = Math.max(0, layout.inset.top - LEGEND_ROW);
    return layout;
  }
  return {
    slots: names.map((name, index) => ({
      x: start + index * ITEM_SPACING,
      y: TOP_MARGIN,
      text: fitLabel(name, ITEM_SPACING - LEGEND_ICON - ICON_TEXT_GAP, LEGEND_FONT_SIZE),
      title: name,
      index,
    })),
    inset: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

/**
 * Room the legend of a line or bar chart needs next to the chart's padding: nothing while it fits
 * the row along the top.
 */
export function legendInset(
  names: string[],
  config: LegendConfig | undefined,
  size: Size
): ChartPadding {
  return layoutSeriesLegend(names, config, size).inset;
}

/**
 * Draws a layout. Positions are written to the x and y attributes of each text, never to a
 * transform: annotation labels read them to stay clear of the legend.
 */
export function drawLegend<T extends LegendEntry>(
  { slots }: LegendLayout,
  entries: T[],
  prefix: string,
  icon: (entry: T, x: number, y: number) => SVGElement
): SVGGElement {
  const legend = createGroup(`${prefix}__legend`);
  legend.setAttribute('aria-hidden', 'true');
  for (const { x, y, text, title, index } of slots) {
    if (index !== undefined) {
      legend.appendChild(icon(entries[index], x, y));
    }
    legend.appendChild(
      createText(index === undefined ? x : x + LEGEND_ICON, y, text, {
        fill: uiColors.text,
        fontSize: LEGEND_FONT_SIZE,
        textAnchor: 'start',
        className: `${prefix}__legend-text`,
        title,
      })
    );
  }
  return legend;
}
