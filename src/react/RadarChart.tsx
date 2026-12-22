/**
 * CyberCore Charts - React Radar Chart Component
 */

import { forwardRef } from 'react';

import { RadarChart } from '../charts/RadarChart';

import { named, splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type { ChartEventHandler, DataPoint, DataSeries, RadarChartOptions } from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof RadarChartOptions, true> = {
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
  axes: true,
  min: true,
  max: true,
  levels: true,
  gridShape: true,
  showArea: true,
  areaOpacity: true,
  showPoints: true,
  pointRadius: true,
  lineWidth: true,
  showLabels: true,
  showLevelLabels: true,
  startAngle: true,
  connectNulls: true,
  formatValue: true,
  legend: true,
};

/**
 * Props for CyberRadarChart: every radar chart option, chart events, and any
 * attribute of the container `<div>`.
 */
export interface CyberRadarChartProps
  extends
    RadarChartOptions,
    Omit<HTMLAttributes<HTMLDivElement>, keyof RadarChartOptions | 'children'> {
  /** Fired when the pointer moves over a data point */
  onPointHover?: ChartEventHandler;
  /** Fired when a data point is clicked */
  onPointClick?: ChartEventHandler;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for CyberRadarChart
 */
export type CyberRadarChartRef = ChartHandle<
  RadarChart,
  RadarChartOptions,
  DataPoint[] | DataSeries[]
>;

/**
 * Radar chart: one or many series over named axes.
 *
 * @example
 * ```tsx
 * <CyberRadarChart data={builds} axes={['Stealth', 'Armor', 'Speed']} max={100} responsive />
 * ```
 */
export const CyberRadarChart = /* @__PURE__ */ named(
  /* @__PURE__ */ forwardRef<CyberRadarChartRef, CyberRadarChartProps>((props, ref) => {
    const [options, rest] = splitProps<RadarChartOptions, CyberRadarChartProps>(props, OPTION_KEYS);
    const { onPointHover, onPointClick, onResize, className, ...attributes } = rest;

    const { containerRef, getChart } = useChartBinding(RadarChart, options, {
      pointHover: onPointHover,
      pointClick: onPointClick,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'CyberRadarChart');

    return (
      <div
        ref={containerRef}
        className={className ? `cyber-chart-container ${className}` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }),
  'CyberRadarChart'
);

export default CyberRadarChart;
