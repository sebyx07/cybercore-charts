import { useCallback, useRef } from 'react';

import { Link } from 'react-router';

import { downloadChart } from '@cybercore-charts/index';
import { CyberBarChart, CyberLineChart } from '@cybercore-charts/react';

import CodeBlock from '../../components/CodeBlock';
import DocSection from '../../components/DocSection';
import LiveSwitch from '../../components/LiveSwitch';
import { randomStep, seeded, walk } from '../../data/samples';
import { SPIKE } from '../../data/series';
import {
  FEATURE_ANNOTATIONS,
  FEATURE_APPEND,
  FEATURE_EVENTS,
  FEATURE_EXPORT,
  FEATURE_SYNC,
  FEATURE_ZOOM,
} from '../../data/snippets';
import { useLiveToggle, useTicker } from '../../lib/useLive';

import type { CyberLineChartRef } from '@cybercore-charts/react';
import type { ChartAnnotation, DataPoint } from '@cybercore-charts/types';

const WINDOW = 60;
const HISTORY: DataPoint[] = walk(seeded(71), WINDOW, { start: 48, step: 9 }).map((y, x) => ({
  x,
  y,
}));

const clock = (index: number) =>
  `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`;
const LATENCY: DataPoint[] = SPIKE.map((y, index) => ({ x: clock(index), y }));
const ANNOTATIONS: ChartAnnotation[] = [
  { type: 'band', y: [50, 160], label: 'Normal', theme: 'green' },
  { type: 'line', y: 200, label: 'Limit', theme: 'magenta' },
  { type: 'line', x: '14:30', label: 'Deploy 4.2' },
  { type: 'band', x: ['20:00', '22:00'], label: 'Maintenance', theme: 'cyan' },
];

const VISITS: DataPoint[] = walk(seeded(101), 180, { start: 60, step: 14, min: 12 }).map(
  (y, day) => ({ x: new Date(2026, 0, 1 + day), y })
);

const REQUESTS: DataPoint[] = walk(seeded(83), 24, { start: 52, step: 12, min: 20 }).map(
  (y, hour) => ({ x: String(hour), y })
);
const ERRORS: DataPoint[] = walk(seeded(89), 24, { start: 9, step: 4, min: 1, max: 22 }).map(
  (y, hour) => ({ x: String(hour), y })
);

function StreamingDemo() {
  const chartRef = useRef<CyberLineChartRef>(null);
  // Where the feed stands: the last point, and the state of the seeded random source.
  const feedRef = useRef({ x: WINDOW - 1, y: HISTORY[WINDOW - 1]?.y ?? 50, random: 97 });
  const [live, setLive] = useLiveToggle();

  const tick = useCallback(() => {
    const feed = feedRef.current;
    const [roll, random] = randomStep(feed.random);
    const y = Math.round(Math.min(95, Math.max(5, feed.y + (roll - 0.5) * 18)));
    feedRef.current = { x: feed.x + 1, y, random };
    chartRef.current?.getChart()?.append({ x: feed.x + 1, y }, { window: WINDOW });
  }, []);
  useTicker(tick, 400, live);

  return (
    <div className="site-sample">
      <CyberLineChart
        ref={chartRef}
        style={{ height: 220 }}
        data={HISTORY}
        interpolation="smooth"
        showArea
        pointRadius={1.5}
        animate={false}
        responsive
        xAxis={{ showGrid: false }}
        yAxis={{ min: 0, max: 100 }}
        ariaLabel="A live feed, last 60 samples"
      />
      <LiveSwitch live={live} onChange={setLive} />
    </div>
  );
}

function ExportDemo() {
  const chartRef = useRef<CyberLineChartRef>(null);
  const save = (file: string) => {
    if (chartRef.current) {
      void downloadChart(chartRef.current, file);
    }
  };

  return (
    <div className="site-sample">
      <CyberLineChart
        ref={chartRef}
        style={{ height: 200 }}
        data={REQUESTS}
        interpolation="smooth"
        showArea
        responsive
        ariaLabel="Requests per hour"
      />
      <div className="site-play__actions">
        <button
          type="button"
          className="cyber-btn cyber-btn--sm"
          onClick={() => save('requests.png')}
        >
          Save PNG
        </button>
        <button
          type="button"
          className="cyber-btn cyber-btn--sm"
          onClick={() => save('requests.svg')}
        >
          Save SVG
        </button>
      </div>
    </div>
  );
}

function Features() {
  return (
    <>
      <header className="site-page__header">
        <h1 className="site-page__title">Live data and annotations</h1>
        <p className="site-page__lead">
          What turns a chart into an instrument: data that keeps coming, marks that say what it
          means, a closer look, and several charts that read as one.
        </p>
      </header>

      <DocSection id="streaming" title="Streaming">
        <p>
          <code>append()</code> adds points to the end of a line chart or a sparkline without
          redrawing the rest or replaying the entrance. Give it a <code>window</code> and the oldest
          points leave as new ones arrive.
        </p>
        <StreamingDemo />
        <CodeBlock code={FEATURE_APPEND} language="js" title="append()" />
        <p>
          Screen readers are not told about every point: the labels and the data table catch up
          every few seconds. The feed itself is yours, so pausing it is too. Offer a switch, and
          start paused for people who ask for reduced motion.
        </p>
      </DocSection>

      <DocSection id="annotations" title="Annotations">
        <p>
          Thresholds, target ranges, events and marked points on a line or bar chart. The value axis
          grows to include a threshold, labels keep out of each other&rsquo;s way, and the text is
          added to the chart&rsquo;s description.
        </p>
        <div className="site-sample" style={{ height: 280 }}>
          <CyberLineChart
            data={LATENCY}
            annotations={ANNOTATIONS}
            showPoints={false}
            responsive
            xAxis={{ ticks: 8, showGrid: false }}
            yAxis={{ min: 0, max: 300, ticks: 6 }}
            ariaLabel="Latency over one day, in milliseconds, with a limit, a deploy and a maintenance window"
          />
        </div>
        <CodeBlock code={FEATURE_ANNOTATIONS} language="js" title="annotations" />
      </DocSection>

      <DocSection id="zoom" title="Zoom">
        <p>
          With <code>zoom</code>, drag over a range of a line chart to see it in full. Ctrl or Cmd
          with the wheel zooms at the pointer, and a plain wheel still scrolls the page. On a
          focused point, + and - do the same and Shift with an arrow key moves along. Double click,
          Escape or the button beside the plot shows everything again.
        </p>
        <div className="site-sample" style={{ height: 260 }}>
          <CyberLineChart
            data={VISITS}
            zoom
            showArea
            pointRadius={1.5}
            responsive
            ariaLabel="Visits per day over half a year, in thousands"
          />
        </div>
        <CodeBlock code={FEATURE_ZOOM} language="js" title="zoom" />
      </DocSection>

      <DocSection id="linked" title="Linked charts">
        <p>
          Charts with the same <code>syncGroup</code> share a cursor. Point at one, or move through
          it with the arrow keys, and the others show the same moment.
        </p>
        <div className="site-sample">
          <CyberLineChart
            style={{ height: 170 }}
            data={REQUESTS}
            syncGroup="docs"
            interpolation="smooth"
            showArea
            responsive
            xAxis={{ showGrid: false, ticks: 12 }}
            ariaLabel="Requests per hour, thousands"
          />
          <CyberBarChart
            style={{ height: 150 }}
            data={ERRORS}
            syncGroup="docs"
            theme="magenta"
            responsive
            ariaLabel="Errors per hour"
          />
        </div>
        <CodeBlock code={FEATURE_SYNC} language="js" title="syncGroup" />
      </DocSection>

      <DocSection id="export" title="PNG and SVG export">
        <p>
          <code>downloadChart()</code> saves a chart as you see it, theme included.{' '}
          <code>toPNG()</code> and <code>chart.toSVG()</code> hand you the result instead. They are
          functions of their own, so an app that does not export does not ship them. In a PNG, web
          fonts fall back to an installed font of the same stack.
        </p>
        <ExportDemo />
        <CodeBlock code={FEATURE_EXPORT} language="js" title="Export" />
      </DocSection>

      <DocSection id="events" title="Events">
        <p>
          Marks fire hover and click events, for the mouse and the keyboard alike. The{' '}
          <Link to="/docs/options#ChartEventType">reference</Link> lists them; React takes them as
          props, such as <code>onPointClick</code>.
        </p>
        <CodeBlock code={FEATURE_EVENTS} language="js" title="on()" />
      </DocSection>
    </>
  );
}

export default Features;
