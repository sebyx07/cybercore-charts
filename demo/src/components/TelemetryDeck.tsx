import { useCallback, useMemo, useRef, useState } from 'react';

import {
  CyberGaugeChart,
  CyberHeatmapChart,
  CyberLineChart,
  CyberRadarChart,
} from '@cybercore-charts/react';

import { pointOf, Simulation } from '../lib/telemetry';
import { useOnScreen, useTicker } from '../lib/useLive';

import Deferred from './Deferred';

import type { CyberLineChartRef } from '@cybercore-charts/react';
import type { ChartAnnotation, GaugeThreshold } from '@cybercore-charts/types';

const SAMPLES = 60;
/** Samples a second; the readouts follow once a second. */
const RATE = 2;

const ZONES: GaugeThreshold[] = [
  { value: 70, theme: 'green', label: 'Nominal' },
  { value: 85, theme: 'yellow', label: 'High' },
  { value: 100, theme: 'magenta', label: 'Critical' },
];
/** Shorter than the second between two values, so the gauge comes to rest in between. */
const GAUGE_MOTION = { duration: 350 };
const HIDDEN_AXIS = { showLabels: false, showGrid: false };
const NO_AXIS = { show: false };
const Y_AXIS = { min: 0, max: 100, ticks: 4 };
const PLOT = { top: 16, right: 8, bottom: 8, left: 36 };
/** Room for the arc and the indicator, which are wider than the radius. */
const DIAL_PADDING = { top: 8, right: 8, bottom: 4, left: 8 };
const EDGE = { top: 0, right: 0, bottom: 0, left: 0 };

const percent = (value: number) => `${Math.round(value)}%`;

interface TelemetryDeckProps {
  live: boolean;
}

/**
 * The panel on the home page and the social card: a small mission control,
 * fed by the same simulation as the dashboard. Its charts mount one by one, so
 * the page around them is drawn first.
 */
function TelemetryDeck({ live }: TelemetryDeckProps) {
  const [simulation] = useState(() => new Simulation());
  const [snapshot, setSnapshot] = useState(() => simulation.snapshot());
  const chartRef = useRef<CyberLineChartRef>(null);
  const ticksRef = useRef(0);
  const deckRef = useRef<HTMLElement>(null);
  const [history] = useState(() => {
    const samples = simulation.history.slice(-SAMPLES);
    return [
      { id: 'downlink', name: 'Downlink', data: samples.map((s) => pointOf(s, 'downlink')) },
      { id: 'uplink', name: 'Uplink', data: samples.map((s) => pointOf(s, 'uplink')) },
    ];
  });

  const tick = useCallback(() => {
    const sample = simulation.step();
    const chart = chartRef.current?.getChart();
    chart?.append(pointOf(sample, 'downlink'), { series: 'downlink', window: SAMPLES });
    chart?.append(pointOf(sample, 'uplink'), { series: 'uplink', window: SAMPLES });
    ticksRef.current += 1;
    if (ticksRef.current % RATE === 0) {
      setSnapshot(simulation.snapshot());
    }
  }, [simulation]);
  const onScreen = useOnScreen(deckRef);
  useTicker(tick, 1000 / RATE, live && onScreen);

  const { incidents, t } = snapshot;
  const annotations = useMemo<ChartAnnotation[]>(
    () =>
      incidents
        .filter((incident) => incident.t > t - SAMPLES)
        .map((incident) => ({
          type: 'line',
          x: incident.t,
          label: incident.label,
          theme: 'yellow',
        })),
    [incidents, t]
  );

  return (
    <section
      ref={deckRef}
      className="cyber-hud cyber-hud--grid site-deck"
      aria-labelledby="deck-title"
    >
      <h2 className="cyber-hud__label" id="deck-title">
        Relay 7 telemetry
      </h2>

      <div className="site-deck__chart">
        <Deferred>
          <CyberLineChart
            ref={chartRef}
            data={history}
            annotations={annotations}
            interpolation="smooth"
            showArea
            areaOpacity={0.3}
            pointRadius={1.2}
            animate={false}
            responsive
            xAxis={HIDDEN_AXIS}
            yAxis={Y_AXIS}
            padding={PLOT}
            ariaLabel="Downlink and uplink, last minute"
          />
        </Deferred>
      </div>

      <div className="site-deck__row">
        <div className="site-deck__cell">
          <Deferred>
            <CyberGaugeChart
              value={snapshot.reactor}
              animation={GAUGE_MOTION}
              label="Reactor"
              thresholds={ZONES}
              formatValue={percent}
              thickness={10}
              showMinMax={false}
              showTicks={false}
              responsive
              padding={DIAL_PADDING}
              ariaLabel="Reactor load"
            />
          </Deferred>
        </div>
        <div className="site-deck__cell">
          <Deferred>
            <CyberRadarChart
              data={snapshot.health}
              min={0}
              max={100}
              levels={3}
              pointRadius={2.5}
              showLabels={false}
              showLevelLabels={false}
              animate={false}
              responsive
              padding={EDGE}
              ariaLabel="Subsystem health, percent"
            />
          </Deferred>
        </div>
        <div className="site-deck__cell">
          <Deferred>
            <CyberHeatmapChart
              data={snapshot.sectors}
              min={0}
              max={100}
              cellGap={1}
              cellRadius={1}
              xAxis={NO_AXIS}
              yAxis={NO_AXIS}
              legend={NO_AXIS}
              animate={false}
              responsive
              padding={EDGE}
              ariaLabel="Radiation by hull sector, last four minutes"
            />
          </Deferred>
        </div>
      </div>
    </section>
  );
}

export default TelemetryDeck;
