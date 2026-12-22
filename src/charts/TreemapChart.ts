/**
 * CyberCore Charts - Treemap Chart
 * SVG treemap with a squarified layout and one level of grouping
 */

import { formatNumber, textWidth } from '../utils/format';
import { round, sum } from '../utils/math';
import { createGroup, createPath, createText } from '../utils/svg';
import { prefersHighContrast, safeColor, seriesColor, themeColor, uiColors } from '../utils/theme';
import { segmentContent } from '../utils/Tooltip';

import { BaseChart } from './BaseChart';
import { mergeOptions } from './options';
import { isPresent } from './series';

import type { BoundingBox, TreemapChartOptions, TreemapGroup, TreemapItem } from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

type TreemapDefaults = Required<
  Omit<TreemapChartOptions, 'data' | 'formatValue' | UndefaultedOptionKeys>
>;
type ResolvedTreemapOptions = TreemapDefaults & TreemapChartOptions;

/** A tile that has an area */
interface Tile {
  item: TreemapItem;
  color: string;
  /** Group label; undefined for a tile outside a group */
  group?: string;
}

/** A top-level rectangle: a lone tile, or a group with its tiles from large to small */
interface Block {
  label: string;
  value: number;
  color: string;
  grouped: boolean;
  tiles: Tile[];
}

const DEFAULT_OPTIONS: TreemapDefaults = {
  width: 400,
  height: 300,
  padding: { top: 10, right: 10, bottom: 10, left: 10 },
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
  tileGap: 3,
  showLabels: true,
  showValues: true,
};

/** Label sizes, largest first: a tile takes the first one that fits */
const LABEL_SIZES = [16, 12, 10];
const LABEL_INSET = 8;
const GROUP_FONT_SIZE = 11;
const GROUP_HEADER = 20;
/** Smallest group that keeps room for tiles under a header */
const MIN_GROUP_HEIGHT = 48;
const MAX_CUT = 10;
/** Fill opacity of the smallest and the largest tile. Text keeps 4.5:1 on the largest */
const FILL_OPACITY = [0.12, 0.3] as const;
/** Above this many tiles the chart fades in as one, not tile by tile */
const MAX_STAGGERED = 800;

// ============================================================================
// Layout
// ============================================================================

/** Worst aspect ratio in a row of tiles with the given total, along a side */
function worstRatio(total: number, largest: number, smallest: number, side: number): number {
  return Math.max(
    (side * side * largest) / (total * total),
    (total * total) / (side * side * smallest)
  );
}

/**
 * Squarified treemap (Bruls, Huizing, van Wijk): fills the box with one rectangle per weight,
 * in rows along the shorter side, as close to squares as a row allows.
 * @param weights - Positive weights, largest first
 */
function squarify(weights: number[], box: BoundingBox): BoundingBox[] {
  let { x, y, width, height } = box;
  const unit = (width * height) / sum(weights);
  const areas = weights.map((weight) => weight * unit);
  const boxes: BoundingBox[] = [];

  for (let start = 0; start < areas.length;) {
    const side = Math.min(width, height);
    let total = areas[start];
    let end = start + 1;
    let ratio = worstRatio(total, areas[start], areas[start], side);
    while (end < areas.length) {
      const next = worstRatio(total + areas[end], areas[start], areas[end], side);
      if (!(next <= ratio)) {
        break;
      }
      ratio = next;
      total += areas[end++];
    }

    const wide = width >= height;
    const depth = side > 0 ? total / side : 0;
    let offset = 0;
    for (let i = start; i < end; i++) {
      const length = total > 0 ? (areas[i] / total) * side : 0;
      boxes.push(
        wide
          ? { x, y: y + offset, width: depth, height: length }
          : { x: x + offset, y, width: length, height: depth }
      );
      offset += length;
    }
    if (wide) {
      x += depth;
      width = Math.max(0, width - depth);
    } else {
      y += depth;
      height = Math.max(0, height - depth);
    }
    start = end;
  }
  return boxes;
}

/** Shrinks a box by half the gap on every side; small tiles keep most of their area */
function inset(box: BoundingBox, gap: number): BoundingBox {
  const dx = Math.min(gap, box.width / 4) / 2;
  const dy = Math.min(gap, box.height / 4) / 2;
  return {
    x: box.x + dx,
    y: box.y + dy,
    width: box.width - dx * 2,
    height: box.height - dy * 2,
  };
}

/** Rectangle with its top right corner cut off */
function cutCorner({ x, y, width, height }: BoundingBox, cut: number): string {
  const [left, top, right, bottom] = [x, y, x + width, y + height].map((n) => round(n, 2));
  const c = round(cut, 2);
  return `M${left} ${top}H${round(right - c, 2)}L${right} ${round(top + c, 2)}V${bottom}H${left}Z`;
}

function cutOf({ width, height }: BoundingBox): number {
  return Math.min(MAX_CUT, width / 5, height / 5);
}

function hasArea(item: TreemapItem | null | undefined): item is TreemapItem {
  return isPresent(item) && Number.isFinite(item.value) && item.value > 0;
}

function isGroup(entry: TreemapItem | TreemapGroup): entry is TreemapGroup {
  return 'children' in entry && Array.isArray(entry.children);
}

// ============================================================================
// TreemapChart Class
// ============================================================================

export class TreemapChart extends BaseChart<
  ResolvedTreemapOptions,
  Array<TreemapItem | TreemapGroup>
> {
  private blocks: Block[] = [];
  private total = 0;

  constructor(container: HTMLElement | string, options: TreemapChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 400, height: 300 });
    this.applyDimensions();
    this.readBlocks();
    const prefix = this.options.classPrefix;
    this.createRoot(`${prefix} ${prefix}--treemap`, this.options.width, this.options.height);
    this.createDefinitions();
    this.render();
    this.syncResponsive();
  }

  // ==========================================================================
  // Options and Data
  // ==========================================================================

  private applyDimensions(): void {
    const dims = this.validateDimensions(this.options.width, this.options.height, 'TreemapChart');
    this.options.width = dims.width;
    this.options.height = dims.height;
  }

  /**
   * Sorts tiles and groups from large to small. Groups are coloured by their position in the
   * data, so a group keeps its colour when its rank changes; tiles without groups share one.
   */
  private readBlocks(): void {
    const { theme } = this.options;
    const paint = (entry: TreemapItem | TreemapGroup, inherited: string) =>
      entry.color
        ? safeColor(entry.color, inherited)
        : entry.theme
          ? themeColor(entry.theme)
          : inherited;
    let groups = 0;
    const blocks = (this.options.data ?? []).filter(isPresent).map((entry): Block => {
      if (!isGroup(entry)) {
        const color = paint(entry, themeColor(theme));
        return {
          label: entry.label,
          value: hasArea(entry) ? entry.value : 0,
          color,
          grouped: false,
          tiles: [{ item: entry, color }],
        };
      }
      const color = paint(entry, seriesColor(groups++, theme));
      const tiles = entry.children
        .filter(hasArea)
        .sort((a, b) => b.value - a.value)
        .map((item) => ({ item, color: paint(item, color), group: entry.label }));
      return {
        label: entry.label,
        value: sum(tiles.map((tile) => tile.item.value)),
        color,
        grouped: true,
        tiles,
      };
    });
    this.blocks = blocks.filter((block) => block.value > 0).sort((a, b) => b.value - a.value);
    this.total = sum(this.blocks.map((block) => block.value));
  }

  private tiles(): Tile[] {
    return this.blocks.flatMap((block) => block.tiles);
  }

  private formatValue(value: number): string {
    return this.options.formatValue?.(value) ?? formatNumber(value, this.options.locale);
  }

  private percentage(value: number): string {
    return `${formatNumber(round((value / this.total) * 100, 1), this.options.locale)}%`;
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
    this.chartArea?.remove();
    this.chartArea = createGroup(`${this.options.classPrefix}__area`);
    this.svg.appendChild(this.chartArea);

    const { width, height, padding, classPrefix: prefix } = this.options;
    const [top, right, bottom, left] = [
      padding.top ?? 0,
      padding.right ?? 0,
      padding.bottom ?? 0,
      padding.left ?? 0,
    ];
    const plot: BoundingBox = {
      x: left,
      y: top,
      width: Math.max(0, width - left - right),
      height: Math.max(0, height - top - bottom),
    };
    const groups = createGroup(`${prefix}__groups`);
    const tiles = createGroup(`${prefix}__tiles`);
    const labels = createGroup(`${prefix}__labels`);
    groups.setAttribute('aria-hidden', 'true');
    labels.setAttribute('aria-hidden', 'true');
    labels.setAttribute('pointer-events', 'none');
    this.chartArea.append(groups, tiles, labels);

    const largest = this.tiles().reduce((max, tile) => Math.max(max, tile.item.value), 0);
    const boxes = squarify(
      this.blocks.map((block) => block.value),
      plot
    );
    let surface = '';
    this.blocks.forEach((block, index) => {
      const box = inset(boxes[index], this.options.tileGap);
      if (!block.grouped) {
        surface += cutCorner(box, cutOf(box));
      }
      const inner = block.grouped ? this.renderGroup(groups, labels, block, box) : box;
      const tileBoxes = squarify(
        block.tiles.map((tile) => tile.item.value),
        inner
      );
      block.tiles.forEach((tile, i) => {
        const tileBox = block.grouped ? inset(tileBoxes[i], this.options.tileGap) : tileBoxes[i];
        this.renderTile(tiles, labels, tile, tileBox, tile.item.value / largest);
      });
    });
    if (surface) {
      // Fills are translucent: without a group's frame behind them labels would depend on the page
      groups.appendChild(createPath(surface, { stroke: 'none', fill: uiColors.background }));
    }
    this.dropOverflowing(labels);
    if (animate) {
      this.animateTiles(tiles, labels);
    }
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }

    this.updateAccessibility('Treemap', this.summary());
  }

  /** Draws a group's frame and header, and returns the space left for its tiles */
  private renderGroup(
    groups: SVGGElement,
    labels: SVGGElement,
    block: Block,
    box: BoundingBox
  ): BoundingBox {
    const prefix = this.options.classPrefix;
    const cut = cutOf(box);
    const frame = createPath(cutCorner(box, cut), {
      stroke: block.color,
      strokeWidth: 1,
      strokeLinejoin: 'miter',
      fill: uiColors.background,
      className: `${prefix}__group`,
    });
    frame.setAttribute('stroke-opacity', '0.45');
    groups.appendChild(frame);

    const headed =
      this.options.showLabels && Boolean(block.label) && box.height >= MIN_GROUP_HEIGHT;
    const margin = Math.min(4, box.width / 8, box.height / 8);
    if (headed) {
      const room = box.width - LABEL_INSET * 2 - cut - 10;
      const y = box.y + GROUP_HEADER / 2 + 2;
      const share = this.percentage(block.value);
      const named = textWidth(block.label, GROUP_FONT_SIZE);
      if (named <= room) {
        const mark = createPath(
          `M${round(box.x + LABEL_INSET, 2)} ${round(y - 4, 2)}h4l3 4l-3 4h-4z`,
          {
            stroke: 'none',
            fill: block.color,
            className: `${prefix}__group-mark`,
          }
        );
        const label = createText(box.x + LABEL_INSET + 12, y, block.label, {
          fill: uiColors.tooltipText,
          fontSize: GROUP_FONT_SIZE,
          fontWeight: 600,
          textAnchor: 'start',
          className: `${prefix}__group-label`,
        });
        label.setAttribute('data-room', String(round(room, 2)));
        labels.append(mark, label);
        if (named + textWidth(share, GROUP_FONT_SIZE) + LABEL_INSET * 2 <= room) {
          labels.appendChild(
            createText(box.x + box.width - LABEL_INSET - cut, y, share, {
              fill: uiColors.text,
              fontSize: GROUP_FONT_SIZE,
              textAnchor: 'end',
              className: `${prefix}__group-share`,
            })
          );
        }
      }
    }
    const header = headed ? GROUP_HEADER : margin;
    return {
      x: box.x + margin,
      y: box.y + header,
      width: box.width - margin * 2,
      height: box.height - header - margin,
    };
  }

  private renderTile(
    tiles: SVGGElement,
    labels: SVGGElement,
    tile: Tile,
    box: BoundingBox,
    share: number
  ): void {
    const prefix = this.options.classPrefix;
    const [faint, strong] = FILL_OPACITY;
    const opacity = round(faint + (strong - faint) * Math.sqrt(share), 3);
    const path = createPath(cutCorner(box, cutOf(box)), {
      stroke: tile.color,
      strokeWidth: Math.min(1, box.width / 4, box.height / 4),
      strokeLinejoin: 'miter',
      fill: tile.color,
      className: `${prefix}__tile`,
    });
    path.setAttribute('fill-opacity', String(opacity));
    path.setAttribute('stroke-opacity', prefersHighContrast(this.container) ? '1' : '0.75');
    this.addTileItem(path, tile, opacity);
    tiles.appendChild(path);
    if (this.options.showLabels) {
      labels.append(...this.tileLabels(tile, box));
    }
  }

  /** The label at the largest size that fits whole, with the value under it; nothing otherwise */
  private tileLabels({ item }: Tile, box: BoundingBox): SVGTextElement[] {
    if (!item.label) {
      return [];
    }
    const prefix = this.options.classPrefix;
    const room = box.width - LABEL_INSET * 2;
    const fits = (text: string, size: number) =>
      // The first line stands beside the cut corner
      textWidth(text, size) <= room - cutOf(box) / 2 && box.height >= size + LABEL_INSET * 1.5;
    const size = LABEL_SIZES.find(
      (candidate) => fits(item.label, candidate) && box.height >= candidate * 2.2
    );
    if (size === undefined) {
      return [];
    }
    const line = (text: string, y: number, fontSize: number, element: string) => {
      const label = createText(round(box.x + LABEL_INSET, 2), round(y, 2), text, {
        fill: uiColors.tooltipText,
        fontSize,
        fontWeight: element === 'tile-label' ? 600 : undefined,
        textAnchor: 'start',
        className: `${prefix}__${element}`,
      });
      label.setAttribute('data-room', String(round(room, 2)));
      return label;
    };
    const first = box.y + LABEL_INSET + size / 2;
    const lines = [line(item.label, first, size, 'tile-label')];
    const value = this.formatValue(item.value);
    const valueSize = Math.max(10, size - 2);
    const valueY = first + size / 2 + 5 + valueSize / 2;
    if (
      this.options.showValues &&
      textWidth(value, valueSize) <= room &&
      valueY + valueSize / 2 + LABEL_INSET / 2 <= box.y + box.height
    ) {
      lines.push(line(value, valueY, valueSize, 'tile-value'));
    }
    return lines;
  }

  /**
   * Label widths are estimated for a monospace font. Where the browser can measure them, a
   * label that came out wider (another font, wide characters) is removed.
   */
  private dropOverflowing(labels: SVGGElement): void {
    const measured = [...labels.querySelectorAll<SVGTextElement>('[data-room]')].map((label) => ({
      label,
      over:
        typeof label.getComputedTextLength === 'function' &&
        label.getComputedTextLength() > Number(label.getAttribute('data-room')) + 1,
    }));
    for (const { label, over } of measured) {
      label.removeAttribute('data-room');
      if (over) {
        label.remove();
      }
    }
  }

  private animateTiles(tiles: SVGGElement, labels: SVGGElement): void {
    const { duration } = this.options.animation;
    const fade = (element: SVGElement, delay: number) => {
      element.style.opacity = '0';
      element.style.transition = `opacity ${duration}ms`;
      element.style.transitionDelay = `${delay}ms`;
      this.nextFrame(() => {
        element.style.opacity = '1';
      });
    };
    if (this.items.length > MAX_STAGGERED) {
      fade(tiles, 0);
    } else {
      this.items.forEach(({ element }, index) =>
        fade(element, this.staggerDelay(index, this.items.length))
      );
    }
    fade(labels, this.staggerDelay(this.items.length, this.items.length));
  }

  private addTileItem(path: SVGPathElement, tile: Tile, opacity: number): void {
    const { item, color, group } = tile;
    const name = group === undefined ? item.label : `${group}, ${item.label}`;
    const value = this.formatValue(item.value);
    const percentage = this.percentage(item.value);
    this.addItem({
      element: path,
      label: `${name}: ${value} (${percentage})`,
      enter: (event) => {
        path.setAttribute('fill-opacity', String(round(opacity + 0.12, 3)));
        this.applyGlow(path);
        this.emit('segmentHover', {
          type: 'segmentHover',
          target: path,
          data: item,
          originalEvent: event,
        });
        const { formatter } = this.options.tooltip;
        this.showTooltip(
          formatter
            ? formatter({ x: item.label, y: item.value, label: name, meta: item.meta })
            : segmentContent(name, color, value, percentage),
          path,
          event
        );
      },
      leave: () => {
        path.setAttribute('fill-opacity', String(opacity));
        path.removeAttribute('filter');
        this.hideTooltip();
      },
      activate: (event) =>
        this.emit('segmentClick', {
          type: 'segmentClick',
          target: path,
          data: item,
          originalEvent: event,
        }),
    });
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  private summary(): string {
    const tiles = this.tiles();
    if (tiles.length === 0) {
      return 'No data';
    }
    const groups = this.blocks.filter((block) => block.grouped).length;
    const largest = tiles.reduce((best, tile) => (tile.item.value > best.item.value ? tile : best));
    return (
      `${tiles.length} tiles${groups > 0 ? ` in ${groups} groups` : ''}, ` +
      `total ${this.formatValue(this.getTotal())}. Largest: ${largest.item.label} ` +
      `(${this.percentage(largest.item.value)}).`
    );
  }

  protected override getTableData(): ChartDataTable {
    const grouped = this.blocks.some((block) => block.grouped);
    return {
      caption: this.options.ariaLabel || 'Treemap',
      headers: ['Label', ...(grouped ? ['Group'] : []), 'Value', 'Share'],
      rows: this.tiles().map(({ item, group }) => [
        item.label,
        ...(grouped ? [group ?? ''] : []),
        this.formatValue(item.value),
        this.percentage(item.value),
      ]),
    };
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update the chart with new data
   * @param data - New tiles or groups to display
   */
  update(data: Array<TreemapItem | TreemapGroup>): void {
    this.options.data = data;
    this.readBlocks();
    this.requestEntryAnimation();
    this.render();
  }

  /**
   * Update chart configuration options. Data, theme, size and effects may all change.
   * @param options - Partial options object to merge with existing options
   */
  setOptions(options: Partial<TreemapChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.requestEntryAnimation();
    }
    this.readBlocks();
    this.refresh();
  }

  /**
   * Destroy the chart instance and clean up all resources
   */
  override destroy(): void {
    super.destroy();
    this.blocks = [];
    this.total = 0;
  }

  /**
   * Get total value of the drawn tiles
   */
  getTotal(): number {
    return this.total;
  }
}

export default TreemapChart;
