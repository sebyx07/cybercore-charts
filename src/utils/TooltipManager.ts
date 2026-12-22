/**
 * CyberCore Charts - Tooltip Manager
 * Manages tooltip creation, positioning, and display for charts
 */

import { Tooltip, coloredContent, dataPointContent, segmentContent } from './Tooltip';

export type { TooltipOptions } from './Tooltip';

/**
 * Manages tooltip creation, positioning, and display for charts, with builders for its content
 */
export class TooltipManager extends Tooltip {
  /**
   * Helper to create tooltip content with color indicator
   * @param color - The color for the indicator dot
   * @param label - The label text
   * @param value - The value to display
   * @param extraInfo - Optional extra information to display
   */
  static createColoredContent = coloredContent;

  /**
   * Helper to create tooltip content for data points (used by LineChart and BarChart)
   * @param seriesName - The name of the series
   * @param color - The color for the indicator
   * @param xLabel - The X-axis label
   * @param yValue - The Y-axis value
   * @param indicatorShape - Shape of the color indicator ('circle' | 'square')
   */
  static createDataPointContent = dataPointContent;

  /**
   * Helper to create tooltip content for donut/pie chart segments
   * @param label - The segment label
   * @param color - The segment color
   * @param value - The segment value
   * @param percentage - The percentage string (e.g., "25.5%")
   */
  static createSegmentContent = segmentContent;
}

export default TooltipManager;
