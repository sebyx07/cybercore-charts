import { useMemo, useRef, useState } from 'react';

import { Link, useParams } from 'react-router';

import { downloadChart } from '@cybercore-charts/index';

import AnyChart from '../components/AnyChart';
import CodeTabs from '../components/CodeTabs';
import Controls from '../components/Controls';
import DataEditor from '../components/DataEditor';
import OptionsTable from '../components/OptionsTable';
import RichText from '../components/RichText';
import { chartCodeTabs } from '../lib/chart-code';
import { ownOptions, sharedOptions, usesSharedOptions } from '../lib/reference';
import { PLAYGROUNDS } from '../playgrounds';
import { CHART_ROUTES } from '../routes';

import NotFound from './NotFound';

import type { Control, ControlValue, PlaygroundDef } from '../playgrounds/types';
import type { ChartRoute } from '../routes';
import type { ExportableChart } from '@cybercore-charts/index';

function initialValues(controls: Control[]): Record<string, ControlValue> {
  return Object.fromEntries(
    controls.map((control) => [control.key, control.initial ?? control.default])
  );
}

/** Sets `options.xAxis.showGrid` from the path "xAxis.showGrid". */
function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let node = target;
  for (const key of keys.slice(0, -1)) {
    node[key] ??= {};
    node = node[key] as Record<string, unknown>;
  }
  node[keys[keys.length - 1] ?? path] = value;
}

/** The options the controls describe, leaving out values at the library default. */
function buildOptions(
  def: PlaygroundDef,
  values: Record<string, ControlValue>
): Record<string, unknown> {
  const options: Record<string, unknown> = {};
  for (const control of def.controls) {
    const value = values[control.key] ?? control.default;
    if (value !== control.default) {
      const custom = control.kind === 'switch' && value === true ? control.value : undefined;
      setPath(options, control.key, custom ?? value);
    }
  }
  return { ...options, ...def.fixed };
}

function Playground({ def, route }: { def: PlaygroundDef; route: ChartRoute }) {
  const [values, setValues] = useState(() => initialValues(def.controls));
  const [json, setJson] = useState<unknown>(def.presets[0]?.value);
  const chartRef = useRef<ExportableChart>(null);
  // Remounting the chart replays its entrance animation.
  const [run, setRun] = useState(0);
  // Remounting the editor puts its text back to the first preset.
  const [resets, setResets] = useState(0);

  const options = useMemo(() => buildOptions(def, values), [def, values]);
  const data = useMemo(() => def.revive?.(json) ?? json, [def, json]);

  const tabs = useMemo(
    () =>
      chartCodeTabs({
        type: route.slug,
        className: route.className,
        options,
        dataKey: def.dataKey,
        data,
        height: def.height,
      }),
    [def, route, options, data]
  );

  const reset = () => {
    setValues(initialValues(def.controls));
    setJson(def.presets[0]?.value);
    setResets((count) => count + 1);
  };

  return (
    <div className="site-play">
      <section className="site-play__stage" aria-labelledby="preview-title">
        <div className="cyber-hud site-play__frame">
          <h2 className="cyber-hud__label" id="preview-title">
            Live preview
          </h2>
          <div
            key={run}
            className={def.height === null ? 'site-chart site-chart--inline' : 'site-chart'}
            style={def.height === null ? undefined : { height: def.height }}
          >
            <AnyChart
              ref={chartRef}
              type={route.slug}
              options={{ ...options, [def.dataKey]: data }}
            />
          </div>
        </div>
        <div className="site-play__actions">
          <button
            type="button"
            className="cyber-btn cyber-btn--sm"
            onClick={() => setRun((count) => count + 1)}
          >
            Replay animation
          </button>
          <button
            type="button"
            className="cyber-btn cyber-btn--sm"
            onClick={() =>
              chartRef.current && void downloadChart(chartRef.current, `${route.slug}-chart.png`)
            }
          >
            Save PNG
          </button>
          <button
            type="button"
            className="cyber-btn cyber-btn--sm cyber-btn--ghost"
            onClick={reset}
          >
            Reset
          </button>
        </div>
      </section>

      <section className="site-play__panel" aria-labelledby="options-title">
        <h2 className="site-panel__title" id="options-title">
          Options
        </h2>
        <Controls
          controls={def.controls}
          values={values}
          onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))}
        />
        <DataEditor
          key={resets}
          label={def.dataLabel}
          shape={def.dataShape}
          presets={def.presets}
          validate={def.validate}
          onChange={setJson}
          onPreset={(preset) => setValues((current) => ({ ...current, ...preset.controls }))}
        />
      </section>

      <section className="site-play__code" aria-labelledby="code-title">
        <h2 className="site-section__title" id="code-title">
          Code for this chart
        </h2>
        <p className="site-play__hint">
          It follows the controls: only options you moved off their default are printed.
        </p>
        <CodeTabs label={`${route.name} chart code`} tabs={tabs} />
      </section>
    </div>
  );
}

function ChartPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const index = CHART_ROUTES.findIndex((candidate) => candidate.slug === slug);
  const route = CHART_ROUTES[index];
  if (!route) {
    return <NotFound />;
  }
  const def = PLAYGROUNDS[route.slug];
  const previous = CHART_ROUTES[index - 1];
  const next = CHART_ROUTES[index + 1];

  return (
    <article className="site-wrap site-page">
      <header className="site-page__header">
        <p className="site-page__crumb">
          <Link to="/charts">Charts</Link>
        </p>
        <h1 className="site-page__title">{route.name} chart</h1>
        <p className="site-page__lead">{def.lead}</p>
      </header>

      {/* Keyed by chart, so moving to another chart starts from its own defaults. */}
      <Playground key={route.slug} def={def} route={route} />

      <div className="site-columns">
        <section className="site-section" aria-labelledby="when-title">
          <h2 className="site-section__title" id="when-title">
            When to use it
          </h2>
          <ul className="site-list">
            {def.useWhen.map((item) => (
              <li key={item}>
                <RichText text={item} />
              </li>
            ))}
          </ul>
        </section>

        <section className="site-section" aria-labelledby="a11y-title">
          <h2 className="site-section__title" id="a11y-title">
            Keyboard and screen readers
          </h2>
          <ul className="site-list">
            {def.accessibility.map((item) => (
              <li key={item}>
                <RichText text={item} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="site-section" aria-labelledby="reference-title">
        <h2 className="site-section__title" id="reference-title">
          Every option
        </h2>
        <p>
          Read from the TypeScript sources of the library, defaults included. The{' '}
          <Link to="/docs/options">options reference</Link> has all charts on one page.
        </p>
        <OptionsTable
          label={`${route.name} chart options`}
          rows={ownOptions(route.optionsType, route.className)}
        />
        {usesSharedOptions(route.optionsType) ? (
          <details className="site-details">
            <summary>Options shared by every chart, with this chart&rsquo;s defaults</summary>
            <OptionsTable
              label={`Shared options of the ${route.name.toLowerCase()} chart`}
              rows={sharedOptions(route.className)}
            />
          </details>
        ) : null}
      </section>

      <nav className="site-pager" aria-label="Chart types">
        {previous ? (
          <Link to={previous.path} className="site-pager__link">
            <span className="site-pager__hint">Previous</span>
            {previous.name}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link to={next.path} className="site-pager__link site-pager__link--next">
            <span className="site-pager__hint">Next</span>
            {next.name}
          </Link>
        ) : (
          <Link to="/gallery" className="site-pager__link site-pager__link--next">
            <span className="site-pager__hint">Next</span>
            Gallery
          </Link>
        )}
      </nav>
    </article>
  );
}

export default ChartPage;
