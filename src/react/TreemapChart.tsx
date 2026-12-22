/**
 * CyberCore Charts - React Treemap Chart Component
 */

import { forwardRef } from 'react';

import { TreemapChart } from '../charts/TreemapChart';

import { named, splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type { ChartEventHandler, TreemapChartOptions, TreemapGroup, TreemapItem } from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof TreemapChartOptions, true> = {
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
  tileGap: true,
  showLabels: true,
  showValues: true,
  formatValue: true,
};

/**
 * Props for CyberTreemapChart: every treemap chart option, chart events, and any
 * attribute of the container `<div>`.
 */
export interface CyberTreemapChartProps
  extends
    TreemapChartOptions,
    Omit<HTMLAttributes<HTMLDivElement>, keyof TreemapChartOptions | 'children'> {
  /** Fired when the pointer or keyboard focus reaches a tile */
  onSegmentHover?: ChartEventHandler;
  /** Fired when a tile is clicked */
  onSegmentClick?: ChartEventHandler;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for CyberTreemapChart
 */
export type CyberTreemapChartRef = ChartHandle<
  TreemapChart,
  TreemapChartOptions,
  Array<TreemapItem | TreemapGroup>
>;

/**
 * Treemap: tiles sized by value, in groups when the data has them.
 *
 * @example
 * ```tsx
 * <CyberTreemapChart data={services} responsive style={{ height: 320 }} />
 * ```
 */
export const CyberTreemapChart = /* @__PURE__ */ named(
  /* @__PURE__ */ forwardRef<CyberTreemapChartRef, CyberTreemapChartProps>((props, ref) => {
    const [options, rest] = splitProps<TreemapChartOptions, CyberTreemapChartProps>(
      props,
      OPTION_KEYS
    );
    const { onSegmentHover, onSegmentClick, onResize, className, ...attributes } = rest;

    const { containerRef, getChart } = useChartBinding(TreemapChart, options, {
      segmentHover: onSegmentHover,
      segmentClick: onSegmentClick,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'CyberTreemapChart');

    return (
      <div
        ref={containerRef}
        className={className ? `cyber-chart-container ${className}` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }),
  'CyberTreemapChart'
);

export default CyberTreemapChart;
