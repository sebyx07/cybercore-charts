/**
 * CyberCore Charts - React Scatter Chart Component
 */

import { forwardRef } from 'react';

import { ScatterChart } from '../charts/ScatterChart';

import { named, splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type { ChartEventHandler, ScatterChartOptions, ScatterPoint, ScatterSeries } from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof ScatterChartOptions, true> = {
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
  pointRadius: true,
  maxRadius: true,
  sizeLabel: true,
  showTrendLine: true,
  crosshair: true,
  xAxis: true,
  yAxis: true,
  legend: true,
  maxPoints: true,
};

/**
 * Props for CyberScatterChart: every scatter chart option, chart events, and any
 * attribute of the container `<div>`.
 */
export interface CyberScatterChartProps
  extends
    ScatterChartOptions,
    Omit<HTMLAttributes<HTMLDivElement>, keyof ScatterChartOptions | 'children'> {
  /** Fired when the pointer moves over a data point */
  onPointHover?: ChartEventHandler;
  /** Fired when a data point is clicked */
  onPointClick?: ChartEventHandler;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for CyberScatterChart
 */
export type CyberScatterChartRef = ChartHandle<
  ScatterChart,
  ScatterChartOptions,
  ScatterPoint[] | ScatterSeries[]
>;

/**
 * Scatter chart, or bubble chart when the points have a `size`.
 *
 * @example
 * ```tsx
 * <CyberScatterChart data={points} xAxis={{ label: 'Latency (ms)' }} showTrendLine responsive />
 * ```
 */
export const CyberScatterChart = /* @__PURE__ */ named(
  /* @__PURE__ */ forwardRef<CyberScatterChartRef, CyberScatterChartProps>((props, ref) => {
    const [options, rest] = splitProps<ScatterChartOptions, CyberScatterChartProps>(
      props,
      OPTION_KEYS
    );
    const { onPointHover, onPointClick, onResize, className, ...attributes } = rest;

    const { containerRef, getChart } = useChartBinding(ScatterChart, options, {
      pointHover: onPointHover,
      pointClick: onPointClick,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'CyberScatterChart');

    return (
      <div
        ref={containerRef}
        className={className ? `cyber-chart-container ${className}` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }),
  'CyberScatterChart'
);

export default CyberScatterChart;
