import { useRef, useState } from 'react';

import { Link } from 'react-router';

import { CyberLineChart } from '@cybercore-charts/react';

import CodeBlock from '../../components/CodeBlock';
import DocSection from '../../components/DocSection';
import ScrollTable from '../../components/ScrollTable';
import { LINE_SERIES } from '../../data/samples';
import { A11Y_OPTIONS } from '../../data/snippets';

import type { CyberLineChartRef } from '@cybercore-charts/react';
import type { FocusEvent } from 'react';

const KEYS: { keys: string; action: string }[] = [
  { keys: 'Tab', action: 'Moves into the chart, and out of it again. One stop per chart.' },
  { keys: 'Right, Down', action: 'Next mark.' },
  { keys: 'Left, Up', action: 'Previous mark.' },
  { keys: 'Page Up, Page Down', action: 'Ten marks back or on.' },
  { keys: 'Home, End', action: 'First and last mark.' },
  { keys: 'Enter, Space', action: 'Activates the mark: the same event a click fires.' },
  { keys: 'Escape', action: 'Hides the tooltip; focus stays on the mark.' },
];

/** A chart with a readout of what assistive technology is told about it. */
function Listener() {
  const chartRef = useRef<CyberLineChartRef>(null);
  const [description, setDescription] = useState('');
  const [mark, setMark] = useState('');

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    setMark(event.target.getAttribute('aria-label') ?? '');
    const svg = chartRef.current?.getSVG();
    setDescription(
      `${svg?.querySelector('title')?.textContent ?? ''}. ${svg?.querySelector('desc')?.textContent ?? ''}`
    );
  };

  return (
    <div className="site-listen">
      <CyberLineChart
        ref={chartRef}
        className="site-listen__chart"
        data={LINE_SERIES}
        interpolation="smooth"
        responsive
        ariaLabel="Traffic over 24 hours"
        onFocus={onFocus}
        onBlur={() => setMark('')}
      />
      <dl className="site-listen__out">
        <div>
          <dt>Chart</dt>
          <dd>{description || 'Focus the chart to read its name and description.'}</dd>
        </div>
        <div>
          <dt>Focused mark</dt>
          <dd>{mark || 'None'}</dd>
        </div>
      </dl>
      <button
        type="button"
        className="cyber-btn cyber-btn--sm"
        onClick={() =>
          chartRef.current?.getSVG()?.querySelector<SVGElement>('[tabindex="0"]')?.focus()
        }
      >
        Move focus into the chart
      </button>
    </div>
  );
}

function Accessibility() {
  return (
    <>
      <header className="site-page__header">
        <h1 className="site-page__title">Accessibility</h1>
        <p className="site-page__lead">
          A chart is a picture of data, so each one also ships the data in forms that need neither
          eyes nor a mouse. None of it is an option you have to find: it is on by default.
        </p>
      </header>

      <DocSection id="try-it" title="Try it with a keyboard">
        <p>
          Tab into the chart and use the arrow keys. The readout shows what a screen reader is given
          for the same moves.
        </p>
        <Listener />
      </DocSection>

      <DocSection id="screen-readers" title="What a screen reader gets">
        <ul className="site-list">
          <li>
            <strong>A name.</strong> <code>ariaLabel</code> becomes the <code>title</code> of the
            SVG. Without one the chart is announced by its type, which says little: write one.
          </li>
          <li>
            <strong>A description.</strong> Generated from the data (how many points, the lowest and
            the highest value) unless you pass <code>description</code>. Annotations are read out
            with it.
          </li>
          <li>
            <strong>A label per mark.</strong> Series, position and value: &ldquo;Inbound, 18:00:
            82&rdquo;.
          </li>
          <li>
            <strong>A data table.</strong> Visually hidden, next to the SVG. Turn it off with{' '}
            <code>dataTable: false</code> when the page already shows the numbers.
          </li>
          <li>
            <strong>Gauges</strong> are <code>role=&quot;meter&quot;</code> with current, minimum
            and maximum values. <code>formatValue</code> decides what is read: &ldquo;72%&rdquo;,
            not &ldquo;72&rdquo;.
          </li>
          <li>
            <strong>Sparklines</strong> are images with a one-line trend summary, and take no tab
            stop.
          </li>
        </ul>
        <CodeBlock code={A11Y_OPTIONS} language="js" title="Accessibility options" />
      </DocSection>

      <DocSection id="keys" title="Keys">
        <ScrollTable label="Chart keyboard controls">
          <table className="cyber-table cyber-table--compact site-table">
            <thead>
              <tr>
                <th scope="col">Key</th>
                <th scope="col">What it does</th>
              </tr>
            </thead>
            <tbody>
              {KEYS.map((row) => (
                <tr key={row.keys}>
                  <th scope="row" className="site-table__key">
                    {row.keys}
                  </th>
                  <td>{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      </DocSection>

      <DocSection id="motion-contrast" title="Motion and contrast">
        <ul className="site-list">
          <li>
            Entrance animations do not play under <code>prefers-reduced-motion: reduce</code> or
            inside <code>[data-motion=&quot;reduce&quot;]</code>.
          </li>
          <li>
            Glow and scanlines are dropped under <code>prefers-contrast: more</code> or inside{' '}
            <code>[data-contrast=&quot;high&quot;]</code>, which leaves solid marks. The{' '}
            <Link to="/docs/theming#contrast">theming page</Link> shows both.
          </li>
          <li>
            The order of the series colours keeps neighbours apart under protanopia and
            deuteranopia.
          </li>
        </ul>
      </DocSection>

      <DocSection id="your-job" title="What stays your job">
        <ul className="site-list">
          <li>Write an accessible name that says what the data is, not that it is a chart.</li>
          <li>
            Do not let colour carry a status alone. Put the state in words next to a gauge or a
            coloured series.
          </li>
          <li>
            Give live data a pause control, as the <Link to="/dashboard">dashboard</Link> does, and
            do not announce every tick.
          </li>
          <li>
            Keep a chart to a handful of series. Past five or six, colours and legends stop working
            for everybody.
          </li>
        </ul>
      </DocSection>
    </>
  );
}

export default Accessibility;
