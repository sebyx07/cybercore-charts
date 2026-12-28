/**
 * CyberCore Charts - React Sankey Chart Component
 */

import { forwardRef } from 'react';

import { SankeyChart } from '../charts/SankeyChart';

import { named, splitProps, useChartBinding, useChartHandle } from './useChart';

import type { ChartHandle } from './useChart';
import type {
  ChartEventHandler,
  SankeyChartOptions,
  SankeyData,
  SankeyLink,
  SankeyLinkEvent,
  SankeyNodeEvent,
} from '../types';
import type { HTMLAttributes } from 'react';

const OPTION_KEYS: Record<keyof SankeyChartOptions, true> = {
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
  orientation: true,
  align: true,
  nodeWidth: true,
  nodePadding: true,
  iterations: true,
  linkColor: true,
  showLabels: true,
  showValues: true,
  labelPosition: true,
  animateFlow: true,
  formatValue: true,
};

/**
 * Props for CyberSankeyChart: every sankey chart option, chart events, and any
 * attribute of the container `<div>`.
 */
export interface CyberSankeyChartProps
  extends
    SankeyChartOptions,
    Omit<HTMLAttributes<HTMLDivElement>, keyof SankeyChartOptions | 'children'> {
  /** Fired when the pointer or keyboard focus reaches a node */
  onPointHover?: ChartEventHandler<SankeyNodeEvent>;
  /** Fired when a node is clicked */
  onPointClick?: ChartEventHandler<SankeyNodeEvent>;
  /** Fired when the pointer or keyboard focus reaches a link */
  onSegmentHover?: ChartEventHandler<SankeyLinkEvent>;
  /** Fired when a link is clicked */
  onSegmentClick?: ChartEventHandler<SankeyLinkEvent>;
  /** Fired after the chart resizes */
  onResize?: ChartEventHandler;
}

/**
 * Ref handle for CyberSankeyChart
 */
export type CyberSankeyChartRef = ChartHandle<
  SankeyChart,
  SankeyChartOptions,
  SankeyLink[] | SankeyData
>;

/**
 * Sankey chart: flows between nodes, as ribbons whose thickness is their value.
 *
 * @example
 * ```tsx
 * <CyberSankeyChart
 *   data={[{ source: 'Grid', target: 'Homes', value: 120 }]}
 *   responsive
 *   style={{ height: 320 }}
 * />
 * ```
 */
export const CyberSankeyChart = /* @__PURE__ */ named(
  /* @__PURE__ */ forwardRef<CyberSankeyChartRef, CyberSankeyChartProps>((props, ref) => {
    const [options, rest] = splitProps<SankeyChartOptions, CyberSankeyChartProps>(
      props,
      OPTION_KEYS
    );
    const {
      onPointHover,
      onPointClick,
      onSegmentHover,
      onSegmentClick,
      onResize,
      className,
      ...attributes
    } = rest;

    const { containerRef, getChart } = useChartBinding(SankeyChart, options, {
      pointHover: onPointHover,
      pointClick: onPointClick,
      segmentHover: onSegmentHover,
      segmentClick: onSegmentClick,
      resize: onResize,
    });
    useChartHandle(ref, getChart, 'CyberSankeyChart');

    return (
      <div
        ref={containerRef}
        className={className ? `cyber-chart-container ${className}` : 'cyber-chart-container'}
        {...attributes}
      />
    );
  }),
  'CyberSankeyChart'
);

export default CyberSankeyChart;
