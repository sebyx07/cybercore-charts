/**
 * CyberCore Charts - React Candlestick Chart Component
 */

import { forwardRef } from 'react';

import { CandlestickChart } from '../charts/CandlestickChart';

import { named, splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type { CandlestickChartOptions, CandlestickPoint, ChartEventHandler } from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof CandlestickChartOptions, true> = {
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
  upTheme: true,
  downTheme: true,
  showVolume: true,
  showGaps: true,
  crosshair: true,
  maxPoints: true,
  formatValue: true,
  xAxis: true,
  yAxis: true,
  legend: true,
};

/**
 * Props for CyberCandlestickChart: every candlestick chart option, chart events, and any
 * attribute of the container `<div>`.
 */
export interface CyberCandlestickChartProps
  extends
    CandlestickChartOptions,
    Omit<HTMLAttributes<HTMLDivElement>, keyof CandlestickChartOptions | 'children'> {
  /** Fired when the pointer or keyboard focus reaches a candle */
  onBarHover?: ChartEventHandler;
  /** Fired when a candle is clicked */
  onBarClick?: ChartEventHandler;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for CyberCandlestickChart
 */
export type CyberCandlestickChartRef = ChartHandle<
  CandlestickChart,
  CandlestickChartOptions,
  CandlestickPoint[]
>;

/**
 * Candlestick chart: open, high, low and close per session, with volume bars.
 *
 * @example
 * ```tsx
 * <CyberCandlestickChart data={sessions} responsive style={{ height: 360 }} />
 * ```
 */
export const CyberCandlestickChart = /* @__PURE__ */ named(
  /* @__PURE__ */ forwardRef<CyberCandlestickChartRef, CyberCandlestickChartProps>((props, ref) => {
    const [options, rest] = splitProps<CandlestickChartOptions, CyberCandlestickChartProps>(
      props,
      OPTION_KEYS
    );
    const { onBarHover, onBarClick, onResize, className, ...attributes } = rest;

    const { containerRef, getChart } = useChartBinding(CandlestickChart, options, {
      barHover: onBarHover,
      barClick: onBarClick,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'CyberCandlestickChart');

    return (
      <div
        ref={containerRef}
        className={className ? `cyber-chart-container ${className}` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }),
  'CyberCandlestickChart'
);

export default CyberCandlestickChart;
