import { useDeferredValue, useMemo, useState } from 'react';

import { Link } from 'react-router';

import DocSection from '../../components/DocSection';
import OptionsTable, { TypeText } from '../../components/OptionsTable';
import RichText from '../../components/RichText';
import {
  anchorOf,
  ownOptions,
  sharedOptions,
  supportingTypes,
  usesSharedOptions,
} from '../../lib/reference';
import { CHART_ROUTES } from '../../routes';
import { REPO_URL } from '../../site';

import type { OptionRow } from '../../lib/reference';

const TYPES = supportingTypes(CHART_ROUTES.map((route) => route.optionsType));

function matches(row: OptionRow, query: string): boolean {
  return `${row.name} ${row.type} ${row.doc}`.toLowerCase().includes(query);
}

function Options() {
  const [text, setText] = useState('');
  const query = useDeferredValue(text.trim().toLowerCase());

  const charts = useMemo(
    () =>
      CHART_ROUTES.map((route) => ({
        route,
        rows: ownOptions(route.optionsType, route.className).filter((row) => matches(row, query)),
      })).filter(({ rows }) => rows.length > 0),
    [query]
  );
  const shared = useMemo(() => sharedOptions().filter((row) => matches(row, query)), [query]);
  const types = useMemo(
    () =>
      TYPES.filter(
        ([name, doc]) =>
          `${name} ${doc.doc}`.toLowerCase().includes(query) ||
          doc.members.some((member) => matches({ ...member, owner: name }, query))
      ),
    [query]
  );
  const count = charts.reduce((sum, { rows }) => sum + rows.length, shared.length);

  return (
    <>
      <header className="site-page__header">
        <h1 className="site-page__title">Options reference</h1>
        <p className="site-page__lead">
          Generated from{' '}
          <a href={`${REPO_URL}/blob/main/src/types.ts`}>
            <code>src/types.ts</code>
          </a>{' '}
          and the defaults each chart class declares, every time this site is built.
        </p>
        <div className="cyber-field site-filter">
          <label className="cyber-field__label" htmlFor="option-filter">
            Filter
          </label>
          <input
            id="option-filter"
            type="search"
            className="cyber-input"
            placeholder="grid, format, opacity"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <p className="cyber-field__hint" role="status">
            {query
              ? `${count} ${count === 1 ? 'option matches' : 'options match'}`
              : `${count} options in ${charts.length} charts`}
          </p>
        </div>
      </header>

      {charts.map(({ route, rows }) => (
        <DocSection key={route.slug} id={route.optionsType} title={`${route.name} chart`}>
          <p>
            <code>{route.optionsType}</code>, taken by <code>{route.className}</code>.{' '}
            {usesSharedOptions(route.optionsType) ? (
              <>
                It also takes the <a href="#shared">shared options</a>.{' '}
              </>
            ) : null}
            <Link to={route.path}>Open the playground</Link>.
          </p>
          <OptionsTable label={`${route.name} chart options`} rows={rows} anchors />
        </DocSection>
      ))}

      {shared.length > 0 ? (
        <DocSection id="shared" title="Shared options">
          <p>
            <code>BaseChartOptions</code>: every chart takes these except the sparkline, which lists
            its own. A chart may ship a different default; its playground page shows it.
          </p>
          <OptionsTable label="Options every chart shares" rows={shared} anchors />
        </DocSection>
      ) : null}

      {types.length > 0 ? (
        <DocSection id="types" title="Types">
          <p>
            Data shapes, nested option objects and events. All of them are exported from{' '}
            <code>cybercore-charts</code>.
          </p>
          {types.map(([name, doc]) => (
            <section key={name} className="site-typedoc" id={anchorOf(name)} aria-label={name}>
              <h3 className="site-subtitle">
                <code>{name}</code>
              </h3>
              <p>
                <RichText text={doc.doc} />
                {doc.extends.length > 0 ? (
                  <>
                    {' '}
                    Extends <TypeText type={doc.extends.join(', ')} />.
                  </>
                ) : null}
              </p>
              {doc.type && doc.members.length === 0 ? (
                <pre className="site-typedoc__alias">
                  <TypeText type={doc.type} />
                </pre>
              ) : null}
              {doc.members.length > 0 ? (
                <OptionsTable
                  label={`${name} fields`}
                  noun="Field"
                  anchors
                  rows={doc.members.map((member) => ({ ...member, owner: name }))}
                />
              ) : null}
            </section>
          ))}
        </DocSection>
      ) : null}

      {count === 0 && types.length === 0 ? (
        <p>Nothing matches &ldquo;{text}&rdquo;. Try part of a name, such as &ldquo;grid&rdquo;.</p>
      ) : null}
    </>
  );
}

export default Options;
