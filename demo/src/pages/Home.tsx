import { Link } from 'react-router';

import ChartGallery from '../components/ChartGallery';
import CodeTabs from '../components/CodeTabs';
import CopyButton from '../components/CopyButton';
import LazyChart from '../components/LazyChart';
import LiveSwitch from '../components/LiveSwitch';
import TelemetryDeck from '../components/TelemetryDeck';
import ThemePicker from '../components/ThemePicker';
import benchmarks from '../data/benchmarks.json';
import { BAR_SINGLE } from '../data/samples';
import { RADAR_SERIES, TREEMAP_FLAT } from '../data/series';
import { chartCodeTabs } from '../lib/chart-code';
import { THEMES } from '../lib/theme';
import { useLiveToggle } from '../lib/useLive';
import { CHART_ROUTES } from '../routes';
import { cdnSnippet, CSS_URL, NPM_INSTALL, OWNER_URL } from '../site';

import type { DataPoint } from '@cybercore-charts/types';

// The chart of the quick start: what the code beside it draws, character for character.
const QUICK_DATA: DataPoint[] = [
  { x: 'Mon', y: 12 },
  { x: 'Tue', y: 30 },
  { x: 'Wed', y: 18 },
  { x: 'Thu', y: 42 },
  { x: 'Fri', y: 35 },
];
const QUICK_OPTIONS = {
  interpolation: 'smooth',
  showArea: true,
  responsive: true,
  ariaLabel: 'Requests per day, in thousands',
};
const QUICK_TABS = chartCodeTabs({
  type: 'line',
  className: 'LineChart',
  options: QUICK_OPTIONS,
  dataKey: 'data',
  data: QUICK_DATA,
  height: 260,
});

const byHour = (values: number[]): DataPoint[] => values.map((y, hour) => ({ x: String(hour), y }));
const ORDERS = byHour([
  21, 17, 14, 12, 13, 19, 31, 46, 62, 74, 79, 83, 88, 85, 47, 29, 58, 77, 86, 81, 69, 52, 38, 27,
]);
const FAILURES = byHour([1, 0, 1, 0, 0, 1, 1, 2, 2, 3, 2, 3, 3, 9, 24, 19, 7, 3, 2, 3, 2, 1, 1, 0]);
const SLIM = { top: 14, right: 12, bottom: 24, left: 40 };

const ORDERS_CHART = {
  data: ORDERS,
  annotations: [{ type: 'band', x: ['13', '16'], label: 'Incident', theme: 'magenta' }],
  syncGroup: 'home',
  interpolation: 'smooth',
  showArea: true,
  pointRadius: 2.5,
  responsive: true,
  xAxis: { showGrid: false, showLabels: false },
  yAxis: { min: 0, max: 100, ticks: 4 },
  padding: SLIM,
  ariaLabel: 'Orders per hour, thousands, with an incident between 13 and 16 hours',
};
const FAILURES_CHART = {
  data: FAILURES,
  annotations: [{ type: 'line', y: 10, label: 'Alert at 10', theme: 'magenta' }],
  syncGroup: 'home',
  theme: 'magenta',
  responsive: true,
  yAxis: { min: 0, max: 30, ticks: 3 },
  padding: SLIM,
  ariaLabel: 'Failed payments per hour, with the alert threshold at 10',
};

const smallest = Math.min(...benchmarks.sizes.map((row) => row.kb));
const FACTS: { value: string; label: string }[] = [
  { value: '0', label: 'runtime dependencies' },
  { value: `${smallest} KB`, label: 'smallest chart, gzipped' },
  { value: `${benchmarks.append} ms`, label: 'to append to 1,000 points' },
  { value: '1', label: 'tab stop per chart, arrows inside' },
];

function Home() {
  const [live, setLive] = useLiveToggle();
  const themed = THEMES.length > 1;

  return (
    <>
      <section className="site-hero" aria-labelledby="hero-title">
        <div className="site-wrap site-hero__grid">
          <div className="site-hero__copy">
            <h1 id="hero-title" className="site-hero__title">
              Neon charts in{' '}
              <span
                className="cyber-glitch cyber-inline-block site-hero__accent"
                data-text="plain SVG"
              >
                plain SVG
              </span>
            </h1>
            <p className="site-hero__lead">
              {CHART_ROUTES.length} chart types, live data, annotations and keyboard access in one
              TypeScript library. No dependencies. Any page, React, Ember, or an HTML tag.
            </p>
            <div className="site-hero__install">
              <code className="site-hero__command">{NPM_INSTALL}</code>
              <CopyButton text={NPM_INSTALL} label="Copy npm install command" />
            </div>
            <div className="site-hero__cdn">
              <span>No build step?</span>
              <CopyButton
                text={cdnSnippet('jsdelivr')}
                label="Copy a script tag with a first chart"
                className="cyber-btn--ghost"
              >
                Copy a script tag
              </CopyButton>
            </div>
            <div className="cyber-flex cyber-flex-wrap cyber-gap-sm">
              <Link to="/charts/line" className="cyber-btn cyber-btn--filled cyber-btn--lg">
                Open the playground
              </Link>
              <Link to="/dashboard" className="cyber-btn cyber-btn--lg">
                See it live
              </Link>
            </div>
          </div>

          <div className="site-hero__panel">
            <TelemetryDeck live={live} />
            <div className="site-hero__feed">
              <LiveSwitch live={live} onChange={setLive} />
              <span className="site-hero__feed-note">Four chart types on one made-up mission.</span>
            </div>
          </div>
        </div>

        <div className="site-wrap">
          <dl className="site-facts">
            {FACTS.map((fact) => (
              <div key={fact.label} className="site-facts__item">
                <dt className="site-facts__label">{fact.label}</dt>
                <dd className="site-facts__value">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="site-band" aria-labelledby="start-title">
        <div className="site-wrap site-split">
          <div className="site-stack">
            <div>
              <h2 id="start-title" className="site-band__title">
                Paste one of these
              </h2>
              <p className="site-band__lead">
                All of them draw this chart. Each playground writes the same code for whatever you
                have on screen.
              </p>
            </div>
            <div className="cyber-hud">
              <div style={{ height: 260 }}>
                <LazyChart type="line" options={{ ...QUICK_OPTIONS, data: QUICK_DATA }} />
              </div>
            </div>
            <Link to="/docs" className="site-more">
              Read the setup guide
            </Link>
          </div>
          <CodeTabs label="Ways to use the package" tabs={QUICK_TABS} />
        </div>
      </section>

      <section className="site-band" aria-labelledby="gallery-title">
        <div className="site-wrap">
          <div className="site-band__head">
            <h2 id="gallery-title" className="site-band__title">
              {CHART_ROUTES.length} charts, each with a playground
            </h2>
            <p className="site-band__lead">
              Nothing below is a screenshot. Open one, move the controls, edit the data, and take
              the code with you.
            </p>
          </div>
          <ChartGallery />
          <p className="site-band__foot">
            <Link to="/gallery" className="site-more">
              See them doing real jobs
            </Link>
          </p>
        </div>
      </section>

      <section className="site-band" aria-labelledby="linked-title">
        <div className="site-wrap site-split site-split--flip">
          <div className="cyber-hud cyber-hud--magenta site-linked">
            <h3 className="cyber-hud__label">Checkout, last 24 hours</h3>
            <div className="site-linked__plot" style={{ height: 220 }}>
              <LazyChart type="line" options={ORDERS_CHART} />
            </div>
            <div className="site-linked__plot" style={{ height: 150 }}>
              <LazyChart type="bar" options={FAILURES_CHART} />
            </div>
          </div>
          <div>
            <h2 id="linked-title" className="site-band__title">
              Point at one, read them all
            </h2>
            <p className="site-band__lead">
              Give charts the same <code>syncGroup</code> and they share a cursor. Annotations mark
              the threshold, the incident and the deploy that caused it. New points go in with{' '}
              <code>append()</code>, and any chart saves itself as a PNG.
            </p>
            <Link to="/docs/features" className="site-more">
              Live data and annotations
            </Link>
          </div>
        </div>
      </section>

      <section className="site-band" aria-labelledby="themes-title">
        <div className="site-wrap">
          <div className="site-band__head">
            <h2 id="themes-title" className="site-band__title">
              {themed ? 'One attribute retints every chart' : 'Colours come from your tokens'}
            </h2>
            <p className="site-band__lead">
              Charts paint with the tokens of <a href={CSS_URL}>cybercore-css</a>, the framework
              this site is built with. Without it they keep the same neon palette.
            </p>
            {themed ? <ThemePicker /> : null}
          </div>
          <div className="site-trio">
            <div className="cyber-hud" style={{ height: 280 }}>
              <LazyChart
                type="bar"
                options={{
                  data: BAR_SINGLE,
                  showValues: true,
                  responsive: true,
                  ariaLabel: 'Requests per region, in thousands',
                }}
              />
            </div>
            <div className="cyber-hud" style={{ height: 280 }}>
              <LazyChart
                type="radar"
                options={{
                  data: RADAR_SERIES[0]?.data ?? [],
                  max: 100,
                  showLevelLabels: false,
                  responsive: true,
                  ariaLabel: 'Subsystem health, percent',
                }}
              />
            </div>
            <div className="cyber-hud" style={{ height: 280 }}>
              <LazyChart
                type="treemap"
                options={{
                  data: TREEMAP_FLAT,
                  padding: { top: 0, right: 0, bottom: 0, left: 0 },
                  responsive: true,
                  ariaLabel: 'Cloud spending by service',
                }}
              />
            </div>
          </div>
          <p className="site-band__foot">
            <Link to="/docs/theming" className="site-more">
              Read about theming
            </Link>
          </p>
        </div>
      </section>

      <section className="site-band" aria-labelledby="a11y-title">
        <div className="site-wrap site-split">
          <div>
            <h2 id="a11y-title" className="site-band__title">
              Readable without a mouse, or eyes
            </h2>
            <p className="site-band__lead">
              On by default, in every chart. Nothing to configure, and nothing to remember.
            </p>
            <Link to="/docs/accessibility" className="site-more">
              Try it with a keyboard
            </Link>
          </div>
          <dl className="site-specs">
            <div className="site-specs__row">
              <dt>Name, description and a label per mark</dt>
              <dd>Generated from the data</dd>
            </div>
            <div className="site-specs__row">
              <dt>Every value as a table</dt>
              <dd>For screen readers</dd>
            </div>
            <div className="site-specs__row">
              <dt>Keyboard</dt>
              <dd>Arrows, Home, End, Enter, Esc</dd>
            </div>
            <div className="site-specs__row">
              <dt>Reduced motion, higher contrast</dt>
              <dd>Followed</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="site-band site-close" aria-labelledby="close-title">
        <div className="site-wrap">
          <h2 id="close-title" className="site-close__title">
            Draw the first one
          </h2>
          <div className="cyber-flex cyber-flex-wrap cyber-gap-sm cyber-justify-center">
            <Link to="/docs" className="cyber-btn cyber-btn--filled cyber-btn--lg">
              Get started
            </Link>
            <Link to="/gallery" className="cyber-btn cyber-btn--lg">
              Browse the gallery
            </Link>
          </div>
          <p className="cyber-mt-md">
            <a href={OWNER_URL} className="site-more">
              More open source on sebyx07.com
            </a>
          </p>
        </div>
      </section>
    </>
  );
}

export default Home;
