/**
 * CyberCore Charts - React Line Chart Component
 */

import { forwardRef } from 'react';

import { LineChart } from '../charts/LineChart';

import { named, splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type {
  ChartEventHandler,
  DataPoint,
  DataSeries,
  LineChartOptions,
  ZoomEventData,
} from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof LineChartOptions, true> = {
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
  showArea: true,
  areaOpacity: true,
  showPoints: true,
  pointRadius: true,
  lineWidth: true,
  interpolation: true,
  xAxis: true,
  yAxis: true,
  legend: true,
  connectNulls: true,
  stacked: true,
  zoom: true,
  maxPoints: true,
  simplifyTolerance: true,
  annotations: true,
  syncGroup: true,
};

/**
 * Props for CyberLineChart: every line chart option, chart events, and any
 * attribute of the container `<div>`.
 */
export interface CyberLineChartProps
  extends
    LineChartOptions,
    Omit<HTMLAttributes<HTMLDivElement>, keyof LineChartOptions | 'children'> {
  /** Fired when the pointer moves over a data point */
  onPointHover?: ChartEventHandler;
  /** Fired when a data point is clicked */
  onPointClick?: ChartEventHandler;
  /**
   * Fired when the chart shows another range of its x axis, with every step of a gesture. Keep
   * `data` in `useMemo` when the handler sets state: a new array is drawn again each time
   */
  onZoom?: ChartEventHandler<ZoomEventData>;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for CyberLineChart
 */
export type CyberLineChartRef = ChartHandle<
  LineChart,
  LineChartOptions,
  DataPoint[] | DataSeries[]
>;

/**
 * Line and area chart.
 *
 * @example
 * ```tsx
 * <CyberLineChart data={points} theme="cyan" showArea responsive style={{ height: 280 }} />
 * ```
 */
export const CyberLineChart = /* @__PURE__ */ named(
  /* @__PURE__ */ forwardRef<CyberLineChartRef, CyberLineChartProps>((props, ref) => {
    const [options, rest] = splitProps<LineChartOptions, CyberLineChartProps>(props, OPTION_KEYS);
    const { onPointHover, onPointClick, onZoom, onResize, className, ...attributes } = rest;

    const { containerRef, getChart } = useChartBinding(LineChart, options, {
      pointHover: onPointHover,
      pointClick: onPointClick,
      zoom: onZoom,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'CyberLineChart');

    return (
      <div
        ref={containerRef}
        className={className ? `cyber-chart-container ${className}` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }),
  'CyberLineChart'
);

export default CyberLineChart;
