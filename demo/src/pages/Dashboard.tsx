import { memo, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';

import { downloadChart } from '@cybercore-charts/index';
import {
  CyberGaugeChart,
  CyberHeatmapChart,
  CyberLineChart,
  CyberRadarChart,
  CyberSparkline,
  CyberTreemapChart,
} from '@cybercore-charts/react';

import CodeBlock from '../components/CodeBlock';
import Deferred from '../components/Deferred';
import LiveSwitch from '../components/LiveSwitch';
import ThemePicker from '../components/ThemePicker';
import { DASHBOARD_SOURCE } from '../data/snippets';
import {
  axisTime,
  LATENCY_LIMIT,
  LINK_CAPACITY,
  LOSS_LIMIT,
  missionTime,
  pointOf,
  Simulation,
  WINDOW,
} from '../lib/telemetry';
import { useLiveToggle, useTicker } from '../lib/useLive';
import { useLongTasks } from '../lib/useLongTasks';
import { CSS_URL } from '../site';

import type { Sample, Severity, Snapshot } from '../lib/telemetry';
import type { CyberLineChartRef, CyberSparklineRef } from '@cybercore-charts/react';
import type { ChartAnnotation, DataSeries, GaugeThreshold } from '@cybercore-charts/types';

const RATES = [1, 4, 10] as const;
/** Links the three telemetry charts: hovering one shows the same moment on all. */
const SYNC = 'relay-7';

const percent = (value: number) => `${Math.round(value)}%`;

const X_AXIS = { showGrid: false, ticks: 6, formatLabel: axisTime };
const X_AXIS_BARE = { showGrid: false, showLabels: false };
const PLOT = { top: 16, right: 12, bottom: 24, left: 44 };
const PLOT_BARE = { top: 14, right: 12, bottom: 8, left: 44 };

/** The gauges get a value every second: shorter than that, so they come to rest in between. */
const GAUGE_MOTION = { duration: 350 };
/** Room for the arc and the indicator, which are wider than the radius. */
const DIAL_PADDING = { top: 8, right: 8, bottom: 4, left: 8 };

const RISING: GaugeThreshold[] = [
  { value: 70, theme: 'green', label: 'Nominal' },
  { value: 85, theme: 'yellow', label: 'High' },
  { value: 100, theme: 'magenta', label: 'Critical' },
];
const FALLING: GaugeThreshold[] = [
  { value: 30, theme: 'magenta', label: 'Critical' },
  { value: 55, theme: 'yellow', label: 'Low' },
  { value: 100, theme: 'green', label: 'Nominal' },
];

const STATUS: Record<Severity, { text: string; badge: string; dot: string }> = {
  ok: { text: 'Nominal', badge: 'cyber-badge--green', dot: '' },
  warning: { text: 'Recovering', badge: 'cyber-badge--yellow', dot: 'cyber-status--warning' },
  critical: { text: 'Link degraded', badge: 'cyber-badge--magenta', dot: 'cyber-status--error' },
};
const SEVERITY: Record<Severity, string> = { ok: 'Info', warning: 'Watch', critical: 'Alert' };

function series(history: Sample[], id: 'downlink' | 'uplink' | 'latency' | 'loss', name: string) {
  return { id, name, data: history.map((sample) => pointOf(sample, id)) };
}

interface StatProps {
  label: string;
  value: string;
  unit: string;
  tone?: 'magenta' | 'green' | 'yellow';
  history: number[];
  sparkRef: (chart: CyberSparklineRef | null) => void;
}

function Stat({ label, value, unit, tone, history, sparkRef }: StatProps) {
  return (
    <div
      className={`cyber-stat cyber-stat--start ${tone ? `cyber-stat--${tone}` : ''} site-mc__stat`}
    >
      <div className="cyber-stat__label">{label}</div>
      <div className="cyber-stat__value">
        {value}
        <span className="site-mc__unit"> {unit}</span>
      </div>
      {/* The number is in text; the sparkline only shows where it came from. */}
      <CyberSparkline
        ref={sparkRef}
        data={history}
        theme={tone}
        width={132}
        height={34}
        showArea
        animate={false}
        aria-hidden="true"
      />
    </div>
  );
}

interface DialProps {
  label: string;
  /** Accessible name of the gauge. */
  name: string;
  value: number;
  zones: GaugeThreshold[];
}

function Dial({ label, name, value, zones }: DialProps) {
  return (
    <figure className="site-mc__dial">
      <CyberGaugeChart
        style={{ height: 104 }}
        value={value}
        thresholds={zones}
        animation={GAUGE_MOTION}
        formatValue={percent}
        thickness={9}
        showMinMax={false}
        showTicks={false}
        padding={DIAL_PADDING}
        responsive
        ariaLabel={name}
      />
      <figcaption className="cyber-stat__label">{label}</figcaption>
    </figure>
  );
}

const STATS = [
  { id: 'downlink', label: 'Downlink', unit: 'Mb/s', tone: undefined },
  { id: 'uplink', label: 'Uplink', unit: 'Mb/s', tone: 'green' },
  { id: 'latency', label: 'Latency', unit: 'ms', tone: 'yellow' },
  { id: 'loss', label: 'Packet loss', unit: '%', tone: 'magenta' },
] as const;

interface RateSelectProps {
  rate: number;
  onChange: (rate: number) => void;
}

const RateSelect = memo(function RateSelect({ rate, onChange }: RateSelectProps) {
  return (
    <div className="cyber-field site-mc__rate">
      <label className="cyber-field__label" htmlFor="mc-rate">
        Samples per second
      </label>
      <select
        id="mc-rate"
        className="cyber-select cyber-select--sm"
        value={rate}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {RATES.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
    </div>
  );
});

/** What makes a chart redraw as a whole: annotations, the heatmap and the treemap. */
type SlowData = Pick<Snapshot, 'incidents' | 'sectors' | 'power'>;

/** Passes on one change per second, so no single task pays for two redraws. */
function takeTurn(shown: SlowData, now: SlowData, second: number): SlowData {
  const order: (keyof SlowData)[] =
    second % 2 === 0 ? ['incidents', 'sectors', 'power'] : ['incidents', 'power', 'sectors'];
  const due = order.find((key) => shown[key] !== now[key]);
  return due ? { ...shown, [due]: now[due] } : shown;
}

/** Outside the component, so the render of every second skips it. */
const FOOT = (
  <>
    <section className="site-mc__theme" aria-labelledby="mc-theme">
      <h2 className="site-panel__title" id="mc-theme">
        Accent
      </h2>
      <ThemePicker />
      <p className="site-mc__note">
        One attribute on the page. The charts read the same tokens as the frames, so nothing is
        redrawn.
      </p>
    </section>

    <section className="site-section" aria-labelledby="mc-source">
      <h2 className="site-section__title" id="mc-source">
        How it stays smooth
      </h2>
      <p>
        The line charts and sparklines get their data once. After that each sample goes straight
        into the chart with <code>append()</code>, which moves the existing marks instead of drawing
        new ones; calls between two frames are drawn together. React renders once a second, for the
        numbers and the slow charts. The feed stops while the tab is hidden, and starts paused when
        you ask for reduced motion.
      </p>
      <p>
        Frames, stats, badges and buttons are <a href={CSS_URL}>cybercore-css</a>. The mission is
        made up.
      </p>
      <CodeBlock code={DASHBOARD_SOURCE} language="tsx" title="Telemetry.tsx" />
    </section>
  </>
);

function Dashboard() {
  const [live, setLive] = useLiveToggle();
  const [rate, setRate] = useState<number>(4);
  const [simulation] = useState(() => new Simulation());
  const [snapshot, setSnapshot] = useState(() => simulation.snapshot());
  const [slow, setSlow] = useState<SlowData>(snapshot);
  const longTasks = useLongTasks(live);

  const linkRef = useRef<CyberLineChartRef>(null);
  const latencyRef = useRef<CyberLineChartRef>(null);
  const lossRef = useRef<CyberLineChartRef>(null);
  const sparksRef = useRef<Partial<Record<keyof Sample, CyberSparklineRef | null>>>({});
  const ticksRef = useRef(0);

  // The charts get their history once. From then on every sample is appended to the
  // chart itself, so React has nothing to compare or render at ten samples a second.
  const [initial] = useState(() => {
    const { history } = simulation;
    return {
      link: [series(history, 'downlink', 'Downlink'), series(history, 'uplink', 'Uplink')],
      latency: [series(history, 'latency', 'Latency')],
      loss: [series(history, 'loss', 'Packet loss')],
      sparks: Object.fromEntries(
        STATS.map(({ id }) => [id, history.slice(-40).map((sample) => sample[id])])
      ),
    } satisfies Record<string, DataSeries[] | Record<string, number[]>>;
  });

  const tick = useCallback(() => {
    const sample = simulation.step();
    const link = linkRef.current?.getChart();
    link?.append(pointOf(sample, 'downlink'), { series: 'downlink', window: WINDOW });
    link?.append(pointOf(sample, 'uplink'), { series: 'uplink', window: WINDOW });
    latencyRef.current?.getChart()?.append(pointOf(sample, 'latency'), { window: WINDOW });
    lossRef.current?.getChart()?.append(pointOf(sample, 'loss'), { window: WINDOW });
    for (const { id } of STATS) {
      sparksRef.current[id]?.getChart()?.append(sample[id], { window: 40 });
    }

    // Text, gauges and the slow charts follow once a second.
    ticksRef.current += 1;
    if (ticksRef.current % rate === 0) {
      const next = simulation.snapshot();
      setSnapshot(next);
      setSlow((shown) => takeTurn(shown, next, ticksRef.current / rate));
    }
  }, [simulation, rate]);

  useTicker(tick, 1000 / rate, live);

  const savePng = () => {
    if (linkRef.current) {
      void downloadChart(linkRef.current, 'relay-7-link.png');
    }
  };

  const inject = () => {
    simulation.trigger();
    const next = simulation.snapshot();
    setSnapshot(next);
    setSlow((shown) => ({ ...shown, incidents: next.incidents }));
  };

  // Rendered after the readouts, in a task of its own: these redraw whole charts.
  const { incidents, sectors, power } = useDeferredValue(slow);
  const annotations = useMemo(() => {
    const events: ChartAnnotation[] = incidents.map((incident) => ({
      type: 'line',
      x: incident.t,
      label: incident.label,
      theme: 'magenta',
    }));
    const marks: ChartAnnotation[] = events.map(({ label: _label, ...mark }) => mark);
    return {
      link: [{ type: 'line', y: LINK_CAPACITY, label: 'Capacity' }, ...events],
      latency: [
        { type: 'line', y: LATENCY_LIMIT, label: `Limit ${LATENCY_LIMIT} ms`, theme: 'magenta' },
        ...marks,
      ],
      loss: [{ type: 'band', y: [0, LOSS_LIMIT], label: 'Tolerated', theme: 'green' }, ...marks],
    } satisfies Record<string, ChartAnnotation[]>;
  }, [incidents]);

  const status = STATUS[snapshot.status];

  return (
    <article className="site-wrap site-wrap--wide site-page site-mc">
      <header className="site-mc__bar">
        <div className="site-mc__id">
          <h1 className="site-mc__title">Mission control</h1>
          <p className="site-mc__sub">
            Relay 7, <span className="site-mc__clock">{missionTime(snapshot.t)}</span>
          </p>
          <span className={`cyber-status ${status.dot} ${live ? '' : 'cyber-status--offline'}`}>
            <span className="cyber-status__dot" aria-hidden="true" />
            {live ? status.text : 'Feed paused'}
          </span>
        </div>
        <div className="site-mc__controls">
          <LiveSwitch live={live} onChange={setLive} />
          <RateSelect rate={rate} onChange={setRate} />
          <button
            type="button"
            className="cyber-btn cyber-btn--sm cyber-btn--magenta"
            onClick={inject}
          >
            Inject a fault
          </button>
          <button type="button" className="cyber-btn cyber-btn--sm" onClick={savePng}>
            Save PNG
          </button>
        </div>
      </header>

      <div className="site-mc__grid">
        <section className="cyber-hud site-mc__stats" aria-labelledby="mc-now">
          <h2 className="cyber-hud__label" id="mc-now">
            Link now
          </h2>
          {STATS.map((stat) => (
            <Stat
              key={stat.id}
              label={stat.label}
              unit={stat.unit}
              tone={stat.tone}
              value={String(snapshot.latest[stat.id])}
              history={initial.sparks[stat.id] ?? []}
              sparkRef={(chart) => {
                sparksRef.current[stat.id] = chart;
              }}
            />
          ))}
        </section>

        <section className="cyber-hud cyber-hud--grid site-mc__link" aria-labelledby="mc-link">
          <h2 className="cyber-hud__label" id="mc-link">
            Deep space link, last {WINDOW} s
          </h2>
          <h3 className="site-mc__plot">Throughput, Mb/s</h3>
          <CyberLineChart
            ref={linkRef}
            style={{ height: 290 }}
            data={initial.link}
            annotations={annotations.link}
            syncGroup={SYNC}
            interpolation="smooth"
            showArea
            areaOpacity={0.28}
            pointRadius={1.2}
            animate={false}
            responsive
            xAxis={X_AXIS_BARE}
            yAxis={{ min: 0, max: 100, ticks: 5 }}
            padding={PLOT_BARE}
            ariaLabel="Downlink and uplink throughput, last two minutes"
          />
          <h3 className="site-mc__plot">Latency, ms</h3>
          <CyberLineChart
            ref={latencyRef}
            style={{ height: 150 }}
            data={initial.latency}
            annotations={annotations.latency}
            syncGroup={SYNC}
            theme="yellow"
            pointRadius={1.2}
            lineWidth={1.5}
            animate={false}
            responsive
            xAxis={X_AXIS_BARE}
            yAxis={{ min: 0, max: 300, ticks: 3 }}
            padding={PLOT_BARE}
            ariaLabel="Latency, last two minutes"
          />
          <h3 className="site-mc__plot">Packet loss, %</h3>
          <CyberLineChart
            ref={lossRef}
            style={{ height: 160 }}
            data={initial.loss}
            annotations={annotations.loss}
            syncGroup={SYNC}
            theme="magenta"
            interpolation="stepAfter"
            showArea
            pointRadius={1.2}
            lineWidth={1.5}
            animate={false}
            responsive
            xAxis={X_AXIS}
            yAxis={{ min: 0, max: 12, ticks: 3 }}
            padding={PLOT}
            ariaLabel="Packet loss, last two minutes"
          />
          <p className="site-mc__note">
            {live ? `${rate} ${rate === 1 ? 'sample' : 'samples'} a second` : 'Paused'}
            {longTasks === null
              ? null
              : `, ${longTasks} main-thread ${longTasks === 1 ? 'task' : 'tasks'} over 50 ms since you opened this page`}
          </p>
        </section>

        <div className="site-mc__side">
          <section className="cyber-hud site-mc__core" aria-labelledby="mc-core">
            <h2 className="cyber-hud__label" id="mc-core">
              Core
            </h2>
            <div className="site-mc__gauges">
              <Dial label="Reactor" name="Reactor load" value={snapshot.reactor} zones={RISING} />
              <Dial
                label="Coolant"
                name="Coolant temperature, percent of limit"
                value={snapshot.coolant}
                zones={RISING}
              />
              <Dial
                label="Battery"
                name="Battery charge"
                value={snapshot.battery}
                zones={FALLING}
              />
            </div>
            <CyberRadarChart
              className="site-mc__radar"
              data={snapshot.health}
              min={0}
              max={100}
              levels={4}
              showLevelLabels={false}
              animate={false}
              responsive
              ariaLabel="Subsystem health, percent"
            />
          </section>

          <section className="cyber-hud" aria-labelledby="mc-log">
            <h2 className="cyber-hud__label" id="mc-log">
              Event log
            </h2>
            <ol className="site-mc__entries">
              {snapshot.log.map((entry) => (
                <li key={entry.id} className="site-mc__entry">
                  <span className="site-mc__when">{missionTime(entry.t)}</span>
                  <span className={`cyber-badge cyber-badge--sm ${STATUS[entry.severity].badge}`}>
                    {SEVERITY[entry.severity]}
                  </span>
                  <span>{entry.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <section className="cyber-hud site-mc__sectors" aria-labelledby="mc-sectors">
          <h2 className="cyber-hud__label" id="mc-sectors">
            Radiation by sector
          </h2>
          <Deferred>
            <CyberHeatmapChart
              style={{ height: 280 }}
              data={sectors}
              min={0}
              max={100}
              animate={false}
              responsive
              ariaLabel="Radiation by hull sector, percent of limit, last four minutes"
            />
          </Deferred>
        </section>

        <section className="cyber-hud site-mc__power" aria-labelledby="mc-power">
          <h2 className="cyber-hud__label" id="mc-power">
            Power draw, kW
          </h2>
          <Deferred>
            <CyberTreemapChart
              style={{ height: 280 }}
              data={power}
              animate={false}
              responsive
              padding={{ top: 0, right: 0, bottom: 0, left: 0 }}
              ariaLabel="Power draw by system, in kilowatts"
            />
          </Deferred>
        </section>
      </div>

      {FOOT}
    </article>
  );
}

export default Dashboard;
