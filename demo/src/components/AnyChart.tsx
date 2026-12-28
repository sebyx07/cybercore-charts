import {
  CyberBarChart,
  CyberCandlestickChart,
  CyberDonutChart,
  CyberGaugeChart,
  CyberHeatmapChart,
  CyberLineChart,
  CyberRadarChart,
  CyberScatterChart,
  CyberSparkline,
  CyberTimelineChart,
  CyberSankeyChart,
  CyberTreemapChart,
} from '@cybercore-charts/react';

import type { ChartSlug } from '../routes';
import type { ExportableChart } from '@cybercore-charts/index';
import type { ComponentType, Ref } from 'react';

type ChartOptions = Record<string, unknown>;
type ChartComponent = ComponentType<ChartOptions & { ref?: Ref<ExportableChart> }>;

/**
 * The React component of each chart type, taking options that only exist as
 * data: a playground's controls, a gallery recipe. The playground validates
 * what people type before it gets here, which is what makes the casts safe.
 */
const COMPONENTS: Record<ChartSlug, ChartComponent> = {
  line: CyberLineChart as unknown as ChartComponent,
  bar: CyberBarChart as unknown as ChartComponent,
  donut: CyberDonutChart as unknown as ChartComponent,
  gauge: CyberGaugeChart as unknown as ChartComponent,
  sparkline: CyberSparkline as unknown as ChartComponent,
  timeline: CyberTimelineChart as unknown as ChartComponent,
  sankey: CyberSankeyChart as unknown as ChartComponent,
  radar: CyberRadarChart as unknown as ChartComponent,
  scatter: CyberScatterChart as unknown as ChartComponent,
  heatmap: CyberHeatmapChart as unknown as ChartComponent,
  candlestick: CyberCandlestickChart as unknown as ChartComponent,
  treemap: CyberTreemapChart as unknown as ChartComponent,
};

interface AnyChartProps {
  type: ChartSlug;
  options: ChartOptions;
  /** The mounted chart, for saving it as a file. */
  ref?: Ref<ExportableChart>;
}

function AnyChart({ type, options, ref }: AnyChartProps) {
  const Chart = COMPONENTS[type];
  return <Chart {...options} ref={ref} />;
}

export default AnyChart;
