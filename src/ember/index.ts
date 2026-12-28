/**
 * CyberCore Charts - Ember integration
 *
 * One modifier, `cyberChart`, for Ember 5+ (Octane and Polaris). It needs
 * `ember-modifier` 4+ in the app and nothing else: no components to register
 * and no template compilation inside this package.
 *
 * @example
 * ```gts
 * import { cyberChart } from 'cybercore-charts/ember';
 *
 * <template>
 *   <div {{cyberChart "bar" data=@data orientation="horizontal" responsive=true}}></div>
 * </template>
 * ```
 *
 * @packageDocumentation
 */

export { default, default as cyberChart } from './cyber-chart';
export type {
  CyberChartCallbacks,
  CyberChartInstanceMap,
  CyberChartOptionsMap,
  CyberChartSignature,
  CyberChartType,
} from './cyber-chart';

export type {
  AnimationConfig,
  AnnotationBase,
  AppendOptions,
  AxisConfig,
  BandAnnotation,
  BarChartOptions,
  BarGroupMode,
  BarOrientation,
  BaseChartOptions,
  BoundingBox,
  CandlestickChartOptions,
  CandlestickPoint,
  ChartAnnotation,
  ChartEvent,
  ChartEventHandler,
  ChartEventType,
  ChartInstance,
  ChartPadding,
  ChartTheme,
  CyberColorPalette,
  DataPoint,
  DataSeries,
  DeepPartial,
  DonutChartOptions,
  DonutSegment,
  DownloadOptions,
  EasingFunction,
  ExportFormat,
  ExportOptions,
  GaugeChartOptions,
  GaugeThreshold,
  GlowConfig,
  HeatmapCell,
  HeatmapChartOptions,
  HeatmapDay,
  LegendConfig,
  LineAnnotation,
  LineChartOptions,
  LineInterpolation,
  MarkerShape,
  Point,
  PointAnnotation,
  RadarAxis,
  RadarChartOptions,
  ScaleFunction,
  ScatterChartOptions,
  ScatterPoint,
  ScatterSeries,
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
  TooltipConfig,
  TreemapChartOptions,
  TreemapGroup,
  TreemapItem,
  ZoomEventData,
} from '../types';
