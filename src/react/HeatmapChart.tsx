/**
 * CyberCore Charts - React Heatmap Chart Component
 */

import { forwardRef } from 'react';

import { HeatmapChart } from '../charts/HeatmapChart';

import { named, splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type { ChartEventHandler, HeatmapCell, HeatmapChartOptions, HeatmapDay } from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof HeatmapChartOptions, true> = {
  data: true,
  width: true,
  height: true,
  padding: true,
  theme: true,
  animate: true,
  animation: true,
  tooltip: true,
  glow: true,
  scanlines: true,
  classPrefix: true,
  responsive: true,
  ariaLabel: true,
  description: true,
  locale: true,
  dataTable: true,
  keyboard: true,
  layout: true,
  scale: true,
  min: true,
  max: true,
  midpoint: true,
  negativeTheme: true,
  levels: true,
  showValues: true,
  formatValue: true,
  cellGap: true,
  cellRadius: true,
  weekStart: true,
  from: true,
  to: true,
  xAxis: true,
  yAxis: true,
  legend: true,
};

/**
 * Props for CyberHeatmapChart: every heatmap chart option, chart events, and any
 * attribute of the container `<div>`.
 */
export interface CyberHeatmapChartProps
  extends
    HeatmapChartOptions,
    Omit<HTMLAttributes<HTMLDivElement>, keyof HeatmapChartOptions | 'children'> {
  /** Fired when the pointer or keyboard focus reaches a cell */
  onPointHover?: ChartEventHandler;
  /** Fired when a cell is clicked */
  onPointClick?: ChartEventHandler;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for CyberHeatmapChart
 */
export type CyberHeatmapChartRef = ChartHandle<
  HeatmapChart,
  HeatmapChartOptions,
  HeatmapCell[] | HeatmapDay[]
>;

/**
 * Heatmap: a matrix of cells, or a calendar when the data has dates.
 *
 * @example
 * ```tsx
 * <CyberHeatmapChart data={cells} scale="diverging" showValues responsive style={{ height: 320 }} />
 * ```
 */
export const CyberHeatmapChart = /* @__PURE__ */ named(
  /* @__PURE__ */ forwardRef<CyberHeatmapChartRef, CyberHeatmapChartProps>((props, ref) => {
    const [options, rest] = splitProps<HeatmapChartOptions, CyberHeatmapChartProps>(
      props,
      OPTION_KEYS
    );
    const { onPointHover, onPointClick, onResize, className, ...attributes } = rest;

    const { containerRef, getChart } = useChartBinding(HeatmapChart, options, {
      pointHover: onPointHover,
      pointClick: onPointClick,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'CyberHeatmapChart');

    return (
      <div
        ref={containerRef}
        className={className ? `cyber-chart-container ${className}` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }),
  'CyberHeatmapChart'
);

export default CyberHeatmapChart;
