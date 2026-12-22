import { Link } from 'react-router';

import AnyChart from '../../components/AnyChart';
import CodeBlock from '../../components/CodeBlock';
import DocSection from '../../components/DocSection';
import ScrollTable from '../../components/ScrollTable';
import benchmarks from '../../data/benchmarks.json';
import { PERFORMANCE_APPEND, PERFORMANCE_IMPORT } from '../../data/snippets';
import { code } from '../../lib/snippets';
import { REPO_URL } from '../../site';

const count = new Intl.NumberFormat('en');
const kb = code('(value) => `${value} KB`', (value: number) => `${value} KB`);
const ms = code('(value) => `${value} ms`', (value: number) => `${value} ms`);

/** "LineChart" as a name in running text and on axes: "Line". */
const short = (name: string) => name.replace(/Chart$/, '');

const bySize = [...benchmarks.sizes].sort((a, b) => b.kb - a.kb);
const byTime = [...benchmarks.first].sort((a, b) => b.ms - a.ms);
/** One frame at 60 frames a second. */
const FRAME = 16.7;

interface MeasuredProps {
  ariaLabel: string;
  data: { x: string; y: number }[];
  format: (value: number) => string;
  annotations?: unknown[];
}

/** Horizontal bars, longest first: the shape of every measurement on this page. */
function Measured({ ariaLabel, data, format, annotations }: MeasuredProps) {
  return (
    <div className="site-sample" style={{ height: data.length * 30 + 64 }}>
      <AnyChart
        type="bar"
        options={{
          data,
          orientation: 'horizontal',
          showValues: true,
          annotations,
          padding: { top: 8, right: 48, bottom: 32, left: 104 },
          yAxis: { showGrid: false },
          xAxis: { formatLabel: format },
          responsive: true,
          ariaLabel,
        }}
      />
    </div>
  );
}

function Table({ label, head, rows }: { label: string; head: string[]; rows: string[][] }) {
  return (
    <ScrollTable label={label}>
      <table className="cyber-table cyber-table--compact site-table">
        <thead>
          <tr>
            {head.map((cell, index) => (
              <th
                key={cell}
                scope="col"
                className={index === head.length - 1 ? 'site-table__number' : undefined}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]}>
              <th scope="row" className="site-table__key">
                {row[0]}
              </th>
              {row.slice(1).map((cell, index) => (
                <td
                  key={head[index + 1]}
                  className={index === row.length - 2 ? 'site-table__number' : undefined}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}

function Performance() {
  const { points, append, update } = benchmarks;

  return (
    <>
      <header className="site-page__header">
        <h1 className="site-page__title">Performance</h1>
        <p className="site-page__lead">
          Measured, not estimated: version {benchmarks.version} on {benchmarks.date}, headless{' '}
          {benchmarks.browser}, {benchmarks.machine}. Your numbers will differ; the proportions
          should not.
        </p>
      </header>

      <DocSection id="size" title="What you download">
        <p>
          An app ships the charts it imports and nothing of the others. One chart class is between{' '}
          {bySize[bySize.length - 1]?.kb} and {bySize[0]?.kb} KB. Most of that is shared, so the
          second chart costs far less than the first: the file for the script tag, with all{' '}
          {bySize.length} charts in it, is {benchmarks.cdn} KB.
        </p>
        <p>
          Each figure is the code a bundler leaves of the published package for that one import:
          tree-shaken, minified and gzipped, in KB of 1,024 bytes. They are read from{' '}
          <a href={`${REPO_URL}/blob/main/scripts/check-size.ts`}>the check</a> that holds every
          change to a size budget.
        </p>
        <Measured
          ariaLabel="Size of one import, in kilobytes gzipped"
          data={bySize.map((row) => ({ x: short(row.name), y: row.kb }))}
          format={kb}
        />
        <p>
          The React component of the line chart is {benchmarks.react} KB with the chart in it, React
          not counted. There are no other dependencies.
        </p>
        <CodeBlock code={PERFORMANCE_IMPORT} language="js" title="Import what you draw" />
      </DocSection>

      <DocSection id="render" title="First render">
        <p>
          Building the chart and laying it out at 800 by 320 pixels, the median of five rounds of 60
          runs, painting not included. The line marks one frame at 60 frames a second.
        </p>
        <Measured
          ariaLabel="First render per chart type, in milliseconds"
          data={byTime.map((row) => ({ x: short(row.name), y: row.ms }))}
          format={ms}
          annotations={[{ type: 'line', y: FRAME, theme: 'magenta' }]}
        />
        <Table
          label="First render per chart type"
          head={['Chart', 'Data', 'Time']}
          rows={byTime.map((row) => [short(row.name), row.data, `${row.ms} ms`])}
        />
      </DocSection>

      <DocSection id="points" title="Large series">
        <p>
          A line chart draws at most <code>maxPoints</code> points per series (1,000 unless you say
          otherwise) and thins the rest without losing the shape. The thinning itself still reads
          every point, which is where the time goes in the last row.
        </p>
        <Table
          label="First render of a line by number of points"
          head={['Points', 'First render']}
          rows={points.map((row) => [count.format(row.points), `${row.ms} ms`])}
        />
      </DocSection>

      <DocSection id="updates" title="Live updates">
        <p>
          On a line of 1,000 points, adding one with <code>append()</code> costs {append} ms in the
          frame it lands in. Handing the chart the whole new array with <code>update()</code> costs{' '}
          {update} ms.
        </p>
        <CodeBlock code={PERFORMANCE_APPEND} language="js" title="Streaming" />
        <p>
          The <Link to="/dashboard">dashboard</Link> streams four series into three linked charts
          and four sparklines this way, and counts its own long tasks while it runs.
        </p>
      </DocSection>

      <DocSection id="advice" title="Keeping it fast">
        <ul className="site-list">
          <li>
            Turn <code>showPoints</code> off for long series. Every point is an element with its own
            label for keyboard and screen reader users; past a few hundred nobody can use them.
          </li>
          <li>
            Above some ten thousand points, reduce the data before it reaches the chart. A screen is
            a few thousand pixels wide.
          </li>
          <li>
            Set <code>animate: false</code> on charts that get new data often, and{' '}
            <code>glow: false</code> on pages with dozens of charts: filters are the expensive part
            of painting an SVG.
          </li>
          <li>
            Create charts far down the page when the browser is idle, as the{' '}
            <Link to="/gallery">gallery</Link> does.
          </li>
        </ul>
        <p>
          The numbers come from{' '}
          <a href={`${REPO_URL}/blob/main/demo/scripts/bench.mjs`}>
            <code>demo/scripts/bench.mjs</code>
          </a>
          . Run it on your machine to compare.
        </p>
      </DocSection>
    </>
  );
}

export default Performance;
