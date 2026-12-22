/**
 * CyberCore Charts with React (18 and 19).
 *
 *   npm install cybercore-charts
 *
 * The components take the chart options as props, update the chart in place
 * when a prop changes and destroy it on unmount (StrictMode included). They
 * draw after mount: in the Next.js App Router, put them in a client component.
 */

import { useEffect, useRef, useState } from 'react';

import { downloadChart } from 'cybercore-charts';
import {
  CyberBarChart,
  CyberDonutChart,
  CyberGaugeChart,
  CyberHeatmapChart,
  CyberLineChart,
  CyberSparkline,
} from 'cybercore-charts/react';

import type { ChartAnnotation } from 'cybercore-charts';
import type {
  ChartEvent,
  CyberDonutChartRef,
  CyberLineChartRef,
  DataPoint,
  DonutSegment,
  GaugeThreshold,
  HeatmapCell,
} from 'cybercore-charts/react';

// A zone ends at its value; the arc takes the colour of the zone it stops in.
const ZONES: GaugeThreshold[] = [
  { value: 60, theme: 'green' },
  { value: 85, theme: 'yellow' },
  { value: 100, theme: 'magenta' },
];

const PROTOCOLS: DonutSegment[] = [
  { label: 'HTTPS', value: 54 },
  { label: 'WebSocket', value: 21 },
  { label: 'gRPC', value: 14 },
  { label: 'Other', value: 11 },
];

const REGIONS: DataPoint[] = [
  { x: 'Tokyo', y: 84 },
  { x: 'Lagos', y: 61 },
  { x: 'Berlin', y: 47 },
];

const LIMIT: ChartAnnotation[] = [{ type: 'line', y: 80, label: 'Limit', theme: 'magenta' }];

const LOAD: HeatmapCell[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].flatMap((y, day) =>
  ['00h', '06h', '12h', '18h'].map((x, slot) => ({ x, y, value: 10 + slot * 20 + day * 4 }))
);

const FIRST_MINUTE: DataPoint[] = Array.from({ length: 60 }, (_, second) => ({
  x: second,
  y: Math.round(50 + 20 * Math.sin(second / 6)),
}));

const percent = (value: number) => `${Math.round(value)}%`;

/** New points go to the chart directly: no render per point. */
function LiveTraffic() {
  const chart = useRef<CyberLineChartRef>(null);
  const second = useRef(FIRST_MINUTE.length);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!live) {
      return undefined;
    }
    const timer = setInterval(() => {
      const x = second.current++;
      const y = Math.round(50 + 20 * Math.sin(x / 6) + Math.random() * 20);
      chart.current?.getChart()?.append({ x, y }, { window: 60 });
    }, 1000);
    return () => clearInterval(timer);
  }, [live]);

  return (
    <section aria-labelledby="live-title">
      <h2 id="live-title">Live traffic</h2>
      <CyberLineChart
        ref={chart}
        data={FIRST_MINUTE}
        annotations={LIMIT}
        showPoints={false}
        responsive
        ariaLabel="Requests per second, last minute"
        style={{ height: 240 }}
      />
      {/* Starts on a click, so nothing moves for people who prefer reduced motion. */}
      <button type="button" aria-pressed={live} onClick={() => setLive(!live)}>
        Live data
      </button>
    </section>
  );
}

export function Dashboard() {
  const [points, setPoints] = useState<DataPoint[]>([
    { x: 'Mon', y: 12 },
    { x: 'Tue', y: 30 },
    { x: 'Wed', y: 18 },
    { x: 'Thu', y: 41 },
  ]);
  const [selected, setSelected] = useState('Nothing selected yet.');
  const donut = useRef<CyberDonutChartRef>(null);

  const load = Math.min(100, (points[points.length - 1]?.y ?? 0) * 2);

  const addPoint = () => {
    const next = Math.round(10 + Math.random() * 40);
    // New array, new chart data: the line updates without being rebuilt.
    setPoints((current) => [...current, { x: `Day ${current.length + 1}`, y: next }]);
  };

  const onPointClick = (event: ChartEvent) => {
    const { point } = event.data as { point: DataPoint };
    setSelected(`${String(point.x)}: ${point.y}`);
  };

  const exportDonut = () => {
    // The ref exposes update, setOptions, resize, getSVG, toSVG and getChart.
    if (donut.current) {
      void downloadChart(donut.current, 'protocols.svg');
    }
  };

  return (
    <main>
      <section aria-labelledby="traffic-title">
        <h2 id="traffic-title">Traffic</h2>
        <p>
          Latest: {points[points.length - 1]?.y ?? 0}{' '}
          {/* The number is in text, so the sparkline is decoration. */}
          <CyberSparkline data={points.map((point) => point.y)} aria-hidden="true" />
        </p>
        {/* A responsive chart fills its container, so the container needs a height. */}
        <CyberLineChart
          data={points}
          interpolation="smooth"
          showArea
          responsive
          ariaLabel="Requests per day"
          style={{ height: 280 }}
          onPointClick={onPointClick}
        />
        <p aria-live="polite">{selected}</p>
        <button type="button" onClick={addPoint}>
          Add a day
        </button>
      </section>

      <LiveTraffic />

      <section aria-labelledby="load-title">
        <h2 id="load-title">Core load</h2>
        <CyberGaugeChart
          value={load}
          thresholds={ZONES}
          formatValue={percent}
          responsive
          ariaLabel="Core load"
          style={{ height: 220 }}
        />
      </section>

      <section aria-labelledby="regions-title">
        <h2 id="regions-title">Requests by region</h2>
        <CyberBarChart
          data={REGIONS}
          orientation="horizontal"
          showValues
          responsive
          ariaLabel="Requests by region, thousands per minute"
          style={{ height: 240 }}
        />
      </section>

      <section aria-labelledby="hours-title">
        <h2 id="hours-title">Load by weekday</h2>
        <CyberHeatmapChart
          data={LOAD}
          formatValue={percent}
          responsive
          ariaLabel="Load by weekday and hour"
          style={{ height: 220 }}
        />
      </section>

      <section aria-labelledby="protocols-title">
        <h2 id="protocols-title">Traffic by protocol</h2>
        <CyberDonutChart
          ref={donut}
          data={PROTOCOLS}
          centerText="100%"
          responsive
          ariaLabel="Traffic by protocol"
          style={{ height: 280 }}
        />
        <button type="button" onClick={exportDonut}>
          Export as SVG
        </button>
      </section>
    </main>
  );
}

export default Dashboard;
