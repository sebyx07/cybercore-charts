/**
 * CyberCore Charts - React Components
 * React wrapper components for CyberCore chart library
 *
 * @packageDocumentation
 */

// ============================================================================
// Hooks
// ============================================================================

export { useChart, useChartInstance } from './useChart';
export type { ChartHandle } from './useChart';

// ============================================================================
// Components
// ============================================================================

export { CyberLineChart } from './LineChart';
export { CyberBarChart } from './BarChart';
export { CyberGaugeChart } from './GaugeChart';
export { CyberDonutChart } from './DonutChart';
export { CyberSparkline } from './Sparkline';
export { CyberTimelineChart } from './TimelineChart';
export { CyberSankeyChart } from './SankeyChart';
export { CyberHeatmapChart } from './HeatmapChart';
export { CyberCandlestickChart } from './CandlestickChart';
export { CyberTreemapChart } from './TreemapChart';
export { CyberRadarChart } from './RadarChart';
export { CyberScatterChart } from './ScatterChart';

// ============================================================================
// Component Types
// ============================================================================

export type { CyberLineChartProps, CyberLineChartRef } from './LineChart';
export type { CyberBarChartProps, CyberBarChartRef } from './BarChart';
export type { CyberGaugeChartProps, CyberGaugeChartRef } from './GaugeChart';
export type { CyberDonutChartProps, CyberDonutChartRef } from './DonutChart';
export type { CyberSparklineProps, CyberSparklineRef, SparklineStats } from './Sparkline';
export type { CyberTimelineChartProps, CyberTimelineChartRef } from './TimelineChart';
export type { CyberSankeyChartProps, CyberSankeyChartRef } from './SankeyChart';
export type { CyberHeatmapChartProps, CyberHeatmapChartRef } from './HeatmapChart';
export type { CyberCandlestickChartProps, CyberCandlestickChartRef } from './CandlestickChart';
export type { CyberTreemapChartProps, CyberTreemapChartRef } from './TreemapChart';
export type { CyberRadarChartProps, CyberRadarChartRef } from './RadarChart';
export type { CyberScatterChartProps, CyberScatterChartRef } from './ScatterChart';

// ============================================================================
// Re-export common types for convenience
// ============================================================================

export type {
  // Core types
  ChartTheme,
  EasingFunction,
  ChartPadding,
  DataPoint,
  DataSeries,
  Point,
  BoundingBox,
  ScaleFunction,
  DeepPartial,

  // Configuration types
  AxisConfig,
  TooltipConfig,
  LegendConfig,
  AnimationConfig,
  GlowConfig,
  BaseChartOptions,

  // Chart-specific types
  LineChartOptions,
  LineInterpolation,
  BarChartOptions,
  BarOrientation,
  BarGroupMode,
  GaugeChartOptions,
  GaugeThreshold,
  DonutChartOptions,
  DonutSegment,
  SparklineOptions,
  TimelineAxisConfig,
  TimelineChartOptions,
  TimelineEventData,
  TimelineItem,
  TimelineLane,
  TimelineStatus,
  TimelineTime,
  SankeyAlign,
  SankeyChartOptions,
  SankeyData,
  SankeyLink,
  SankeyLinkEvent,
  SankeyNode,
  SankeyNodeEvent,
  HeatmapChartOptions,
  HeatmapCell,
  HeatmapDay,
  CandlestickChartOptions,
  CandlestickPoint,
  TreemapChartOptions,
  TreemapItem,
  TreemapGroup,
  RadarChartOptions,
  RadarAxis,
  ScatterChartOptions,
  ScatterPoint,
  ScatterSeries,
  MarkerShape,

  // Annotation, streaming and export types
  ChartAnnotation,
  AnnotationBase,
  LineAnnotation,
  BandAnnotation,
  PointAnnotation,
  AppendOptions,
  ExportOptions,
  ExportFormat,
  DownloadOptions,

  // Event types
  ChartEventType,
  ChartEvent,
  ChartEventHandler,
  ZoomEventData,
  ChartInstance,

  // Color types
  CyberColorPalette,
} from '../types';

// ============================================================================
// Default export
// ============================================================================

export { CyberLineChart as default } from './LineChart';
