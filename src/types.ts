/**
 * CyberCore Charts - TypeScript Type Definitions
 * Zero-dependency SVG chart library with cyberpunk styling
 */

// ============================================================================
// Core Types
// ============================================================================

/**
 * Cyberpunk color theme options.
 * 'accent' (the default) follows the cybercore-css accent (`--color-accent`,
 * retinted by `[data-theme]`) and falls back to cyan without it.
 */
export type ChartTheme = 'accent' | 'cyan' | 'magenta' | 'green' | 'yellow';

/**
 * Animation easing functions
 */
export type EasingFunction =
  'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'easeInCubic' | 'easeOutCubic' | 'easeInOutCubic';

/**
 * Chart padding configuration
 */
export interface ChartPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Single data point for charts
 */
export interface DataPoint {
  /** X-axis value (can be number, string label, or Date) */
  x: number | string | Date;
  /** Y-axis value */
  y: number;
  /** Optional label for the data point */
  label?: string;
  /** Optional custom color override */
  color?: string;
  /** Optional metadata */
  meta?: Record<string, unknown>;
}

/**
 * Data series for multi-series charts
 */
export interface DataSeries {
  /** Unique identifier for the series */
  id: string;
  /** Display name for legend */
  name: string;
  /** Data points in this series */
  data: DataPoint[];
  /** Optional theme override for this series */
  theme?: ChartTheme;
  /** Optional custom color */
  color?: string;
  /** Whether this series is visible */
  visible?: boolean;
}

/**
 * Axis configuration. `T` is the type of the values that `formatLabel` gets
 */
export interface AxisConfig<T = number | string> {
  /** Show axis line */
  show?: boolean;
  /**
   * Show grid lines. The categories of a bar chart have none by default. Does not apply to a
   * heatmap, whose cells are the grid
   */
  showGrid?: boolean;
  /** Show axis labels */
  showLabels?: boolean;
  /**
   * Minimum value (auto-calculated if not provided). An axis of categories has no range: the
   * categories of a bar chart, both axes of a heatmap, the dates of a candlestick chart
   */
  min?: number;
  /** Maximum value (auto-calculated if not provided). See `min` */
  max?: number;
  /** Number of ticks, or of category names. A heatmap writes every name that fits */
  ticks?: number;
  /**
   * Text of a tick. It gets the number or the name on the axis, and the `Date` on an axis of
   * dates. A bar chart names its categories first: there it gets the text of a date or a number.
   * On the x axis of a line chart, write the type for dates: `(value: number | string | Date)`
   */
  // A method, not a function type: a formatter that takes fewer types of value stays valid
  formatLabel?(value: T): string;
  /** Name of the axis, drawn at its end */
  label?: string;
}

/**
 * Tooltip configuration
 */
export interface TooltipConfig {
  /** Enable tooltips */
  enabled?: boolean;
  /** Custom formatter for tooltip content */
  formatter?: (point: DataPoint, series?: DataSeries) => string;
  /** Move with the pointer over a mark, instead of staying where it entered (default: false) */
  followCursor?: boolean;
}

/**
 * Legend configuration
 */
export interface LegendConfig {
  /** Show legend */
  show?: boolean;
  /** Legend position */
  position?: 'top' | 'bottom' | 'left' | 'right';
  /** Legend alignment */
  align?: 'start' | 'center' | 'end';
}

/**
 * Animation configuration
 */
export interface AnimationConfig {
  /** Enable animations */
  enabled?: boolean;
  /** Animation duration in milliseconds */
  duration?: number;
  /** Easing function */
  easing?: EasingFunction;
  /** Delay before animation starts */
  delay?: number;
  /** Delay from one mark to the next. Does not apply to a gauge, which has one */
  stagger?: number;
}

/**
 * Glow effect configuration
 */
export interface GlowConfig {
  /** Enable glow effect */
  enabled?: boolean;
  /** Strength of the halo (0-1) */
  intensity?: number;
  /** How far the halo reaches; marks keep their exact shape */
  blur?: number;
  /** Glow in the chart's theme colour, instead of the colour of each mark (default: false) */
  useThemeColor?: boolean;
}

// ============================================================================
// Base Chart Options
// ============================================================================

/**
 * Base options shared by all charts
 */
export interface BaseChartOptions {
  /** Chart width in pixels (default: container width or 400) */
  width?: number;
  /** Chart height in pixels (default: 300) */
  height?: number;
  /**
   * Chart padding. The default `left` of a chart with a y axis grows to fit the names there, up to a
   * third of the width; any other value is kept
   */
  padding?: Partial<ChartPadding>;
  /** Color theme */
  theme?: ChartTheme;
  /** Enable animations */
  animate?: boolean;
  /** Animation configuration */
  animation?: AnimationConfig;
  /** Tooltip configuration. Does not apply to a gauge, which always shows its value */
  tooltip?: TooltipConfig;
  /** Enable glow effects */
  glow?: boolean | GlowConfig;
  /** Show scanlines overlay */
  scanlines?: boolean;
  /** CSS class prefix */
  classPrefix?: string;
  /** Responsive - auto-resize on container resize */
  responsive?: boolean;
  /** Accessible name, rendered as the SVG <title> */
  ariaLabel?: string;
  /** Accessible description (SVG <desc>); a data summary is generated when omitted */
  description?: string;
  /**
   * Render a visually hidden data table for screen readers (default: true). Does not apply to a
   * gauge, whose one value is announced by its `meter` role
   */
  dataTable?: boolean;
  /**
   * Make data marks focusable and navigable with the arrow keys (default: true). Does not apply to
   * a gauge, which has no marks to move between
   */
  keyboard?: boolean;
  /** BCP 47 locale for number and date labels (default: the runtime locale) */
  locale?: string;
}

// ============================================================================
// Annotation, Streaming and Export Types
// ============================================================================

/**
 * What every annotation has
 */
export interface AnnotationBase {
  /** Text drawn next to it, kept inside the plot and added to the chart's description */
  label?: string;
  /** Color theme (default: 'yellow') */
  theme?: ChartTheme;
  /** Custom color; wins over `theme` */
  color?: string;
}

/**
 * A line across the plot: a threshold at `y`, or an event at `x`.
 * The value axis grows to show `y` unless its `min` or `max` is set.
 */
export interface LineAnnotation extends AnnotationBase {
  type: 'line';
  /** Value of a threshold or target */
  y?: number;
  /** Position of an event, used when `y` is not set */
  x?: DataPoint['x'];
}

/**
 * A shaded range: values between two `y`, positions between two `x`, or both
 */
export interface BandAnnotation extends AnnotationBase {
  type: 'band';
  /** Value range, e.g. a target corridor (default: the whole axis) */
  y?: [number, number];
  /** Position range, e.g. a maintenance window (default: the whole axis) */
  x?: [DataPoint['x'], DataPoint['x']];
}

/**
 * A marker on one spot of the plot
 */
export interface PointAnnotation extends AnnotationBase {
  type: 'point';
  /** Position */
  x: DataPoint['x'];
  /** Value */
  y: number;
}

/**
 * Annotation of a line or bar chart
 */
export type ChartAnnotation = LineAnnotation | BandAnnotation | PointAnnotation;

/**
 * Options of `append()`
 */
export interface AppendOptions {
  /** Keep only the latest `window` points (default: keep all) */
  window?: number;
  /**
   * Line chart: id of the series to extend (default: the first one).
   * An id the chart does not have yet starts a new series.
   */
  series?: string;
}

/**
 * Options of `toPNG()`
 */
export interface ExportOptions {
  /** Pixels per chart pixel, PNG only (default: 2) */
  scale?: number;
  /**
   * Any CSS color, `var()` included, or 'transparent'
   * (default: the background the chart has on the page)
   */
  background?: string;
}

/**
 * File formats of `downloadChart()`
 */
export type ExportFormat = 'png' | 'svg';

/**
 * Options of `downloadChart()`
 */
export interface DownloadOptions extends ExportOptions {
  /** File format (default: by the extension of the file name, else 'png') */
  format?: ExportFormat;
}

// ============================================================================
// Line Chart Types
// ============================================================================

/**
 * Line interpolation methods
 */
export type LineInterpolation = 'linear' | 'smooth' | 'step' | 'stepBefore' | 'stepAfter';

/**
 * Line chart specific options
 */
export interface LineChartOptions extends BaseChartOptions {
  /** Chart data - single series or multiple */
  data: DataPoint[] | DataSeries[];
  /** Fill area under the line */
  showArea?: boolean;
  /** Area fill opacity (0-1) */
  areaOpacity?: number;
  /** Show data points */
  showPoints?: boolean;
  /** Point radius */
  pointRadius?: number;
  /** Line width */
  lineWidth?: number;
  /** Line interpolation method */
  interpolation?: LineInterpolation;
  /** X-axis configuration */
  xAxis?: AxisConfig;
  /** Y-axis configuration */
  yAxis?: AxisConfig;
  /** Legend configuration */
  legend?: LegendConfig;
  /** Connect null/missing values */
  connectNulls?: boolean;
  /**
   * Maximum number of points to render per series (default: 1000).
   * If data exceeds this limit, points will be reduced using
   * Douglas-Peucker algorithm to preserve the visual shape.
   * Set to 0 or Infinity to disable point reduction.
   */
  maxPoints?: number;
  /**
   * Tolerance for Douglas-Peucker simplification (default: 1).
   * Higher values result in more aggressive simplification.
   * Only used when point count exceeds maxPoints.
   */
  simplifyTolerance?: number;
  /** Lines, bands and points drawn over the plot: thresholds, target ranges, events */
  annotations?: ChartAnnotation[];
  /**
   * Links line and bar charts: hovering or focusing one shows the same `x` on every chart
   * with the same id
   */
  syncGroup?: string;
}

// ============================================================================
// Bar Chart Types
// ============================================================================

/**
 * Bar chart orientation
 */
export type BarOrientation = 'vertical' | 'horizontal';

/**
 * Bar chart grouping mode
 */
export type BarGroupMode = 'grouped' | 'stacked';

/**
 * Bar chart specific options
 */
export interface BarChartOptions extends BaseChartOptions {
  /** Chart data - single series or multiple */
  data: DataPoint[] | DataSeries[];
  /** Bar orientation */
  orientation?: BarOrientation;
  /** Grouping mode for multiple series */
  groupMode?: BarGroupMode;
  /** Bar corner radius */
  borderRadius?: number;
  /** Gap between bars (0-1, percentage of bar width) */
  barGap?: number;
  /** Gap between bar groups (0-1) */
  groupGap?: number;
  /** X-axis configuration */
  xAxis?: AxisConfig;
  /** Y-axis configuration */
  yAxis?: AxisConfig;
  /** Legend configuration */
  legend?: LegendConfig;
  /** Show value labels on bars */
  showValues?: boolean;
  /**
   * Value label position. A bar too short for its value has it outside, a horizontal bar with no
   * room beside it has it inside (default: 'outside')
   */
  valuePosition?: 'inside' | 'outside' | 'center';
  /** Lines, bands and points drawn over the plot: thresholds, target ranges, events */
  annotations?: ChartAnnotation[];
  /**
   * Links line and bar charts: hovering or focusing one shows the same `x` on every chart
   * with the same id
   */
  syncGroup?: string;
}

// ============================================================================
// Gauge Chart Types
// ============================================================================

/**
 * Gauge chart specific options
 */
export interface GaugeChartOptions extends BaseChartOptions {
  /** Current value */
  value: number;
  /** Minimum value */
  min?: number;
  /** Maximum value */
  max?: number;
  /** Start angle in degrees (default: -135) */
  startAngle?: number;
  /** End angle in degrees (default: 135) */
  endAngle?: number;
  /** Arc thickness */
  thickness?: number;
  /** Show value text in center */
  showValue?: boolean;
  /** Value formatter */
  formatValue?: (value: number) => string;
  /** Show min/max labels */
  showMinMax?: boolean;
  /** Gauge label */
  label?: string;
  /** Threshold zones for color changes */
  thresholds?: GaugeThreshold[];
  /** Show ticks around gauge */
  showTicks?: boolean;
  /** Number of tick marks */
  tickCount?: number;
}

/**
 * Gauge threshold zone
 */
export interface GaugeThreshold {
  /**
   * Value the zone ends at, included; it starts after the previous threshold, or at `min`.
   * The value arc takes the colour of the zone it ends in, and keeps the last zone's
   * colour above the last threshold.
   */
  value: number;
  /** Color for this threshold */
  color?: string;
  /** Theme for this threshold */
  theme?: ChartTheme;
  /** Name of the zone, drawn inside the arc where there is room and announced with the value */
  label?: string;
}

// ============================================================================
// Donut Chart Types
// ============================================================================

/**
 * Donut/Pie chart segment
 */
export interface DonutSegment {
  /** Segment label */
  label: string;
  /** Segment value */
  value: number;
  /** Optional custom color */
  color?: string;
  /** Optional theme */
  theme?: ChartTheme;
  /** Optional metadata */
  meta?: Record<string, unknown>;
}

/**
 * Donut chart specific options
 */
export interface DonutChartOptions extends BaseChartOptions {
  /** Chart data */
  data: DonutSegment[];
  /** Inner radius ratio (0 = pie, 0.5 = donut) */
  innerRadius?: number;
  /** Gap between segments in degrees */
  segmentGap?: number;
  /** Show labels */
  showLabels?: boolean;
  /** Label position. Inside, a label is shortened or left out to fit its segment (default: 'outside') */
  labelPosition?: 'inside' | 'outside';
  /** Show percentages */
  showPercentages?: boolean;
  /** Center text (for donut) */
  centerText?: string;
  /** Center subtext */
  centerSubtext?: string;
  /** Legend configuration */
  legend?: LegendConfig;
  /** Starting angle in degrees */
  startAngle?: number;
  /** Sort segments by value */
  sortSegments?: boolean | 'asc' | 'desc';
}

// ============================================================================
// Sparkline Types
// ============================================================================

/**
 * Sparkline specific options
 */
export interface SparklineOptions {
  /** Data values */
  data: number[];
  /** Sparkline width */
  width?: number;
  /** Sparkline height */
  height?: number;
  /** Color theme */
  theme?: ChartTheme;
  /** Custom color */
  color?: string;
  /** Line width */
  lineWidth?: number;
  /** Show area fill */
  showArea?: boolean;
  /** Area opacity */
  areaOpacity?: number;
  /** Show end point */
  showEndPoint?: boolean;
  /** Show min/max points */
  showMinMax?: boolean;
  /** Enable glow effect */
  glow?: boolean;
  /** Interpolation method */
  interpolation?: 'linear' | 'smooth';
  /** Animate on load */
  animate?: boolean;
  /** Animation duration */
  animationDuration?: number;
  /** Accessible name, rendered as the SVG <title> (default: 'Sparkline') */
  ariaLabel?: string;
  /** Accessible description; a trend summary is generated when omitted */
  description?: string;
  /** BCP 47 locale for numbers in the generated description */
  locale?: string;
}

// ============================================================================
// Radar Chart Types
// ============================================================================

/**
 * One spoke of a radar chart
 */
export interface RadarAxis {
  /** Axis name: the `x` value of the points that belong to it */
  name: string;
  /** Value at the centre (default: the shared minimum, or 0 when the axis has its own `max`) */
  min?: number;
  /** Value at the outer ring (default: the shared maximum) */
  max?: number;
}

/**
 * Radar chart specific options
 */
export interface RadarChartOptions extends BaseChartOptions {
  /** Chart data - single series or multiple. `x` names the axis, `y` is the value on it */
  data: DataPoint[] | DataSeries[];
  /**
   * Axes in clockwise order, by name or with their own scale
   * (default: the distinct `x` values in order of appearance)
   */
  axes?: Array<string | RadarAxis>;
  /** Value at the centre for axes without their own scale (default: 0, lower for negative data) */
  min?: number;
  /** Value at the outer ring for axes without their own scale (default: follows the data) */
  max?: number;
  /** Number of grid rings (default: 5). Without `max` it is a target: ring values stay round */
  levels?: number;
  /** Shape of the grid rings (default: 'polygon') */
  gridShape?: 'polygon' | 'circle';
  /** Fill the area inside each series (default: true) */
  showArea?: boolean;
  /** Area fill opacity (0-1, default: 0.18) */
  areaOpacity?: number;
  /** Show a marker on every value (default: true) */
  showPoints?: boolean;
  /** Marker radius (default: 4) */
  pointRadius?: number;
  /** Line width (default: 2) */
  lineWidth?: number;
  /** Show the axis names around the grid (default: true) */
  showLabels?: boolean;
  /** Show the ring values when all axes share one scale (default: true) */
  showLevelLabels?: boolean;
  /** Angle of the first axis in degrees, clockwise from twelve o'clock (default: 0) */
  startAngle?: number;
  /** Join the neighbours of a missing value instead of breaking the outline (default: false) */
  connectNulls?: boolean;
  /** Value formatter for ring labels, tooltips, mark labels and the data table */
  formatValue?: (value: number) => string;
  /** Legend configuration (default: shown for several series, bottom centre) */
  legend?: LegendConfig;
}

// ============================================================================
// Scatter Chart Types
// ============================================================================

/**
 * Marker shapes. Every shape covers the same area at the same radius.
 */
export type MarkerShape =
  'circle' | 'diamond' | 'triangle' | 'square' | 'cross' | 'triangleDown' | 'star';

/**
 * Scatter point: both coordinates are quantities, `x` may be a date
 */
export interface ScatterPoint extends DataPoint {
  /** Position on the x axis */
  x: number | Date;
  /** Third quantity, drawn as the marker's area (bubble chart) */
  size?: number;
}

/**
 * Scatter series
 */
export interface ScatterSeries extends DataSeries {
  /** Points in this series */
  data: ScatterPoint[];
  /** Marker shape (default: a different one per series) */
  marker?: MarkerShape;
}

/**
 * Scatter chart specific options
 */
export interface ScatterChartOptions extends BaseChartOptions {
  /** Chart data - single series or multiple */
  data: ScatterPoint[] | ScatterSeries[];
  /** Radius of a point without a `size` (default: 5) */
  pointRadius?: number;
  /**
   * Radius of the point with the largest `size` (default: 22, less on small charts).
   * The other points are scaled by area.
   */
  maxRadius?: number;
  /** Name of the `size` quantity in tooltips, labels and the data table (default: 'Size') */
  sizeLabel?: string;
  /** Draw a least-squares trend line per series (default: false) */
  showTrendLine?: boolean;
  /** Project the active point onto both axes (default: true) */
  crosshair?: boolean;
  /** X-axis configuration. With dates, `min` and `max` are epoch milliseconds */
  xAxis?: AxisConfig<number | string | Date>;
  /** Y-axis configuration */
  yAxis?: AxisConfig;
  /** Legend configuration (default: shown for several series, top right) */
  legend?: LegendConfig;
  /**
   * Number of interactive marks at most (default: 1000). Larger data is still drawn in full:
   * points crowded by an interactive neighbour share one static shape per series.
   * Set to 0 or Infinity to make every point interactive.
   */
  maxPoints?: number;
}

// ============================================================================
// Heatmap Chart Types
// ============================================================================

/**
 * Cell of a matrix heatmap. A `null` or non-finite value is a missing cell
 */
export interface HeatmapCell {
  /** Column */
  x: number | string | Date;
  /** Row */
  y: number | string | Date;
  /** Value shown as colour */
  value: number | null;
  /** Optional label, used instead of the row and column names */
  label?: string;
  /** Optional metadata */
  meta?: Record<string, unknown>;
}

/**
 * Day of a calendar heatmap. A `null` or non-finite value is a missing day
 */
export interface HeatmapDay {
  /** The day, read in local time: `new Date(2026, 0, 31)` */
  date: Date;
  /** Value shown as colour */
  value: number | null;
  /** Optional label, used instead of the date */
  label?: string;
  /** Optional metadata */
  meta?: Record<string, unknown>;
}

/**
 * Heatmap chart specific options
 */
export interface HeatmapChartOptions extends BaseChartOptions {
  /**
   * Cells of a matrix or days of a calendar. A later entry for the same place replaces an
   * earlier one. Rows and columns keep the order of the data; numbers and dates are sorted
   */
  data: HeatmapCell[] | HeatmapDay[];
  /** Cell arrangement (default: 'calendar' when the data has a `date`, otherwise 'matrix') */
  layout?: 'matrix' | 'calendar';
  /**
   * 'sequential' runs from dark to the chart theme, 'diverging' runs from a neutral midpoint
   * to one hue above it and another below it (default: 'sequential')
   */
  scale?: 'sequential' | 'diverging';
  /** Low end of the colour scale (default: the smallest value; 0 for a calendar) */
  min?: number;
  /** High end of the colour scale (default: the largest value) */
  max?: number;
  /** Neutral value of a diverging scale (default: 0) */
  midpoint?: number;
  /**
   * Hue below the midpoint of a diverging scale (default: 'magenta', or 'cyan' when `theme` is
   * 'magenta'). Above it the hue is `theme`, with 'accent' drawn as cyan so the two never match
   */
  negativeTheme?: ChartTheme;
  /** Number of colour steps, 0 for a continuous scale (default: 5 for a calendar, otherwise 0) */
  levels?: number;
  /** Write each value into its cell when the cells are large enough (default: false) */
  showValues?: boolean;
  /** Value formatter for cells, legend, tooltip, mark labels and the data table */
  formatValue?: (value: number) => string;
  /** Gap between cells in pixels (default: 2) */
  cellGap?: number;
  /** Cell corner radius (default: 2) */
  cellRadius?: number;
  /** First day of a calendar week: 0 Sunday, 1 Monday, 6 Saturday (default: 0) */
  weekStart?: 0 | 1 | 6;
  /** First day of a calendar (default: the first day in the data) */
  from?: Date;
  /** Last day of a calendar (default: the last day in the data) */
  to?: Date;
  /** Column labels: `show`, `showLabels`, `formatLabel` and `label` apply */
  xAxis?: AxisConfig<number | string | Date>;
  /** Row labels: `show`, `showLabels`, `formatLabel` and `label` apply */
  yAxis?: AxisConfig<number | string | Date>;
  /** Colour scale legend: `show`, `position` 'top' or 'bottom', `align` (default: top end) */
  legend?: LegendConfig;
}

// ============================================================================
// Candlestick Chart Types
// ============================================================================

/**
 * One trading session. A session whose four prices are not all finite is a gap
 */
export interface CandlestickPoint {
  /** Session: a date, a number or a label */
  x: number | string | Date;
  /** First price */
  open: number;
  /** Highest price */
  high: number;
  /** Lowest price */
  low: number;
  /** Last price */
  close: number;
  /** Traded volume */
  volume?: number;
  /** Optional label, used instead of `x` */
  label?: string;
  /** Optional metadata */
  meta?: Record<string, unknown>;
}

/**
 * Candlestick chart specific options
 */
export interface CandlestickChartOptions extends BaseChartOptions {
  /** Sessions. Dates and numbers are sorted, labels keep the order of the data */
  data: CandlestickPoint[];
  /** Hue of sessions that close at or above their open, drawn hollow (default: 'green') */
  upTheme?: ChartTheme;
  /** Hue of sessions that close below their open, drawn solid (default: 'magenta') */
  downTheme?: ChartTheme;
  /** Draw volume bars under the prices when the data has volumes (default: true) */
  showVolume?: boolean;
  /**
   * Leave an empty slot for sessions missing between two dates or numbers (default: true).
   * Weekends are not missing unless the data trades on weekends, nor are the hours between two
   * days of intraday data
   */
  showGaps?: boolean;
  /** Project the active session onto the price axis (default: true) */
  crosshair?: boolean;
  /**
   * Maximum number of candles drawn (default: one per 4 pixels). Beyond it neighbouring
   * sessions are merged into one candle that keeps their open, close, highest high, lowest low
   * and total volume. Set to 0 or Infinity to draw every session.
   */
  maxPoints?: number;
  /** Price formatter for the axis, tooltip, mark labels and the data table */
  formatValue?: (value: number) => string;
  /** X-axis configuration */
  xAxis?: AxisConfig<number | string | Date>;
  /** Price axis configuration */
  yAxis?: AxisConfig;
  /** Legend configuration (default: shown, top right) */
  legend?: LegendConfig;
}

// ============================================================================
// Treemap Chart Types
// ============================================================================

/**
 * Treemap tile. Its area is proportional to `value`; zero, negative and non-finite values
 * have no tile
 */
export interface TreemapItem {
  /** Tile label */
  label: string;
  /** Tile value */
  value: number;
  /** Optional custom color */
  color?: string;
  /** Optional theme */
  theme?: ChartTheme;
  /** Optional metadata */
  meta?: Record<string, unknown>;
}

/**
 * Group of treemap tiles
 */
export interface TreemapGroup {
  /** Group label */
  label: string;
  /** Tiles in this group */
  children: TreemapItem[];
  /** Optional custom color for the group's tiles */
  color?: string;
  /** Optional theme for the group's tiles */
  theme?: ChartTheme;
}

/**
 * Treemap chart specific options
 */
export interface TreemapChartOptions extends BaseChartOptions {
  /** Tiles, or groups of tiles */
  data: Array<TreemapItem | TreemapGroup>;
  /** Gap between tiles in pixels (default: 3) */
  tileGap?: number;
  /** Write labels into the tiles they fit in (default: true) */
  showLabels?: boolean;
  /** Write the value under the label when it fits (default: true) */
  showValues?: boolean;
  /** Value formatter for tiles, tooltip, mark labels and the data table */
  formatValue?: (value: number) => string;
}

// ============================================================================
// Event Types
// ============================================================================

/**
 * Chart event types
 */
export type ChartEventType =
  | 'pointHover'
  | 'pointClick'
  | 'segmentHover'
  | 'segmentClick'
  | 'barHover'
  | 'barClick'
  /** @deprecated Never emitted. */
  | 'legendClick'
  | 'resize';

/**
 * Chart event data
 */
export interface ChartEvent<T = unknown> {
  type: ChartEventType;
  target: SVGElement | null;
  data: T;
  originalEvent?: MouseEvent;
}

/**
 * Event handler type. A handler may name the data it expects:
 * `(event: ChartEvent<{ point: DataPoint }>) => void`
 */
export type ChartEventHandler<T = unknown> = {
  // TypeScript compares the parameters of a method, not of a function, in both directions
  handle(event: ChartEvent<T>): void;
}['handle'];

// ============================================================================
// Chart Instance Interface
// ============================================================================

/**
 * Base chart instance interface
 */
export interface ChartInstance<TOptions = BaseChartOptions, TData = unknown> {
  /** Update chart with new data */
  update(data: TData): void;
  /** Update chart options */
  setOptions(options: Partial<TOptions>): void;
  /** Resize chart */
  resize(width?: number, height?: number): void;
  /** Destroy chart and clean up */
  destroy(): void;
  /** Get SVG element */
  getSVG(): SVGSVGElement;
  /** Export as SVG string */
  toSVG(): string;
  /** Add event listener */
  on<T = unknown>(event: ChartEventType, handler: ChartEventHandler<T>): void;
  /** Remove event listener */
  off(event: ChartEventType, handler?: ChartEventHandler): void;
}

// ============================================================================
// Color Tokens
// ============================================================================

/**
 * Cyberpunk color palette tokens
 */
export interface CyberColorPalette {
  cyan: {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
  };
  magenta: {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
  };
  green: {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
  };
  yellow: {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
  };
  void: {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
  };
  chrome: {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
  };
}

// ============================================================================
// Utility Types
// ============================================================================

/**
 * Coordinates
 */
export interface Point {
  x: number;
  y: number;
}

/**
 * Bounding box
 */
export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Scale function type
 */
export type ScaleFunction = (value: number) => number;

/**
 * Deep partial type for nested options
 */
export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};
