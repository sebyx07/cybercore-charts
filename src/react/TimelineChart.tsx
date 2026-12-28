/**
 * CyberCore Charts - React Timeline Chart Component
 */

import { forwardRef } from 'react';

import { TimelineChart } from '../charts/TimelineChart';

import { named, splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type {
  ChartEventHandler,
  TimelineChartOptions,
  TimelineEventData,
  TimelineLane,
} from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof TimelineChartOptions, true> = {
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
  dataTable: true,
  keyboard: true,
  locale: true,
  now: true,
  statuses: true,
  barHeight: true,
  borderRadius: true,
  showLabels: true,
  annotations: true,
  formatValue: true,
  xAxis: true,
  legend: true,
};

/**
 * Props for CyberTimelineChart: every timeline chart option, chart events, and any
 * attribute of the container `<div>`.
 */
export interface CyberTimelineChartProps
  extends
    TimelineChartOptions,
    Omit<HTMLAttributes<HTMLDivElement>, keyof TimelineChartOptions | 'children'> {
  /** Fired when the pointer or keyboard focus reaches an item */
  onBarHover?: ChartEventHandler<TimelineEventData>;
  /** Fired when an item is clicked */
  onBarClick?: ChartEventHandler<TimelineEventData>;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for CyberTimelineChart
 */
export type CyberTimelineChartRef = ChartHandle<
  TimelineChart,
  TimelineChartOptions,
  TimelineLane[]
>;

/**
 * Timeline: lanes of items with a start and an end.
 *
 * @example
 * ```tsx
 * <CyberTimelineChart data={lanes} responsive style={{ height: 280 }} />
 * ```
 */
export const CyberTimelineChart = /* @__PURE__ */ named(
  /* @__PURE__ */ forwardRef<CyberTimelineChartRef, CyberTimelineChartProps>((props, ref) => {
    const [options, rest] = splitProps<TimelineChartOptions, CyberTimelineChartProps>(
      props,
      OPTION_KEYS
    );
    const { onBarHover, onBarClick, onResize, className, ...attributes } = rest;

    const { containerRef, getChart } = useChartBinding(TimelineChart, options, {
      barHover: onBarHover,
      barClick: onBarClick,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'CyberTimelineChart');

    return (
      <div
        ref={containerRef}
        className={className ? `cyber-chart-container ${className}` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }),
  'CyberTimelineChart'
);

export default CyberTimelineChart;
