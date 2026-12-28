/**
 * CyberCore Charts - Tooltip
 * The tooltip element and the builders of its content. The charts use these;
 * the exported TooltipManager is the same class with the builders attached,
 * which a bundler could not drop one by one.
 */

import { TOOLTIP } from '../constants';

import { safeColor, uiColors } from './theme';

// ============================================================================
// Types
// ============================================================================

export interface TooltipOptions {
  enabled: boolean;
  backgroundColor?: string;
  textColor?: string;
  borderColor?: string;
  padding?: string;
  borderRadius?: string;
  fontSize?: string;
  zIndex?: number;
}

type RequiredTooltipOptions = Required<TooltipOptions>;

/**
 * Start of the tooltip along one axis of the viewport: at an offset from its mark, or before the
 * mark when the far edge is too close
 */
function place(mark: number, offset: number, size: number, viewport: number): number {
  let start = mark + offset;
  if (start + size > viewport - TOOLTIP.BOUNDARY_THRESHOLD) {
    start = mark - size - Math.abs(offset);
  }
  // A small screen may have room on neither side. A mark that is scrolled out of view keeps its
  // tooltip there.
  return mark >= 0 && mark <= viewport ? Math.max(TOOLTIP.BOUNDARY_THRESHOLD, start) : start;
}

// ============================================================================
// Tooltip Class
// ============================================================================

/**
 * One tooltip: creation, position and display
 */
export class Tooltip {
  private element: HTMLDivElement | null = null;
  private container: HTMLElement;
  private options: RequiredTooltipOptions;

  constructor(container: HTMLElement, options: Partial<TooltipOptions> = {}) {
    this.container = container;
    this.options = {
      enabled: true,
      backgroundColor: uiColors.tooltipBg,
      textColor: uiColors.tooltipText,
      borderColor: uiColors.tooltipBorder,
      padding: '10px 14px',
      borderRadius: '4px',
      fontSize: '13px',
      zIndex: 1000,
      ...options,
    };
  }

  /**
   * Create the tooltip DOM element.
   * This is called automatically on first show() if not called manually.
   * Can be called explicitly for eager initialization if desired.
   */
  create(): void {
    if (!this.options.enabled || this.element) {
      return;
    }

    const { options } = this;
    const element = (this.element = document.createElement('div'));
    element.className = 'cyber-chart-tooltip';
    element.setAttribute('role', 'tooltip');
    element.style.cssText =
      'position:fixed;inset:auto;margin:0;pointer-events:none;opacity:0;' +
      'transition:opacity 0.15s ease;text-align:start;white-space:normal;overflow-wrap:anywhere;' +
      `z-index:${options.zIndex};padding:${options.padding};color:${options.textColor};` +
      `background:${options.backgroundColor};border:1px solid ${options.borderColor};` +
      `border-radius:${options.borderRadius};box-shadow:0 4px 20px rgba(0, 0, 0, 0.5);` +
      `font-family:${uiColors.font};font-size:${options.fontSize};`;
    if ('togglePopover' in element) {
      // In the top layer it shows above a modal dialog, whatever clips or transforms the chart. In
      // the container it has the theme of the chart, and goes away with it.
      element.popover = 'manual';
      // Of the page there, so it scrolls with its mark
      element.style.position = 'absolute';
      this.container.appendChild(element);
    } else {
      document.body.appendChild(element);
    }
  }

  /**
   * Show the tooltip with content at specified position.
   * The tooltip DOM element is created lazily on first hover,
   * saving DOM nodes for charts that never get hovered.
   * @param content - HTML element or safe text content
   * @param x - X coordinate (viewport-relative)
   * @param y - Y coordinate (viewport-relative)
   */
  show(content: HTMLElement | string, x: number, y: number): void {
    this.create();
    const element = this.element;
    if (!element) {
      return;
    }

    // A string becomes a text node, never markup
    element.replaceChildren(content);
    if (element.popover && element.isConnected && element.style.opacity !== '1') {
      // Shown anew each time: a dialog opened since would cover it
      element.togglePopover(false);
      element.togglePopover(true);
    }

    // Measured where the whole viewport is free, then positioned with boundary detection
    element.style.left = element.style.top = '0';
    const { width, height } = element.getBoundingClientRect();
    const [scrollX, scrollY] =
      element.style.position === 'absolute' ? [window.scrollX, window.scrollY] : [0, 0];
    // CSS zoom around the chart scales what is written here, not what was measured
    const zoom = element.currentCSSZoom || 1;
    const left = place(x, TOOLTIP.OFFSET_X, width, window.innerWidth) + scrollX;
    const top = place(y, -TOOLTIP.OFFSET_Y, height, window.innerHeight) + scrollY;
    element.style.left = `${left / zoom}px`;
    element.style.top = `${top / zoom}px`;
    element.style.opacity = '1';
  }

  /**
   * Hide the tooltip
   */
  hide(): void {
    if (this.element) {
      this.element.style.opacity = '0';
    }
  }

  /**
   * Destroy the tooltip and clean up
   */
  destroy(): void {
    this.element?.remove();
    this.element = null;
  }

  /**
   * Check if tooltip is enabled
   */
  isEnabled(): boolean {
    return this.options.enabled;
  }

  /**
   * Get the tooltip DOM element (if created)
   */
  getElement(): HTMLDivElement | null {
    return this.element;
  }

  /**
   * Get the container element
   */
  getContainer(): HTMLElement {
    return this.container;
  }
}

// ============================================================================
// Content
// ============================================================================

/**
 * First row: colour swatch and name. The colour goes through safeColor so a
 * series colour cannot inject further CSS.
 */
function headerRow(color: string, borderRadius: string, name: string): HTMLElement {
  const swatch = document.createElement('span');
  swatch.style.cssText = `display: inline-block; width: 10px; height: 10px; border-radius: ${borderRadius};`;
  swatch.style.setProperty('background', safeColor(color));
  const row = valueRow('', name);
  row.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 4px;';
  row.prepend(swatch);
  return row;
}

/** Text followed by a strong value */
function valueRow(label: string, value: string | number): HTMLElement {
  const strong = document.createElement('strong');
  strong.textContent = String(value);
  return stack(label, strong);
}

function stack(...children: Array<Node | string>): HTMLElement {
  const element = document.createElement('div');
  element.append(...children.filter(Boolean));
  return element;
}

/**
 * Helper to create tooltip content with color indicator
 * @param color - The color for the indicator dot
 * @param label - The label text
 * @param value - The value to display
 * @param extraInfo - Optional extra information to display
 */
export function coloredContent(
  color: string,
  label: string,
  value: string | number,
  extraInfo?: string
): HTMLElement {
  const content = stack(headerRow(color, '50%', label), valueRow('', value));
  if (extraInfo) {
    const extra = content.appendChild(stack(extraInfo));
    extra.style.cssText = 'margin-top: 4px; opacity: 0.7; font-size: 11px;';
  }
  return content;
}

/**
 * Helper to create tooltip content for data points (used by LineChart and BarChart)
 * @param seriesName - The name of the series
 * @param color - The color for the indicator
 * @param xLabel - The X-axis label
 * @param yValue - The Y-axis value
 * @param indicatorShape - Shape of the color indicator ('circle' | 'square')
 */
export function dataPointContent(
  seriesName: string,
  color: string,
  xLabel: string,
  yValue: number | string,
  indicatorShape: 'circle' | 'square' = 'circle'
): HTMLElement {
  return stack(
    headerRow(color, indicatorShape === 'circle' ? '50%' : '2px', seriesName),
    valueRow(`${xLabel}: `, yValue)
  );
}

/**
 * Helper to create tooltip content for donut/pie chart segments
 * @param label - The segment label
 * @param color - The segment color
 * @param value - The segment value
 * @param percentage - The percentage string (e.g., "25.5%")
 */
export function segmentContent(
  label: string,
  color: string,
  value: number | string,
  percentage: string
): HTMLElement {
  return stack(
    headerRow(color, '2px', label),
    valueRow('Value: ', value),
    valueRow('Percentage: ', percentage)
  );
}
