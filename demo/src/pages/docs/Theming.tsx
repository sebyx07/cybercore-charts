import { SERIES_PALETTE, themeColor, uiColors } from '@cybercore-charts/index';

import CodeBlock from '../../components/CodeBlock';
import LazyChart from '../../components/LazyChart';
import DocSection from '../../components/DocSection';
import ScrollTable from '../../components/ScrollTable';
import ThemePicker from '../../components/ThemePicker';
import { BAR_SINGLE, DONUT_PROTOCOLS, LINE_SERIES, LINE_SINGLE } from '../../data/samples';
import {
  THEME_ATTRIBUTE,
  THEME_CONTRAST,
  THEME_OPTIONS,
  THEME_PALETTE,
  THEME_TOKENS,
} from '../../data/snippets';
import { THEMES, titleCase } from '../../lib/theme';
import { CSS_URL } from '../../site';

/** `var(--token, fallback)` as the library writes it, taken apart. */
function parseVar(value: string): { token: string; fallback: string } {
  const [, token = '', fallback = ''] = /^var\((--[\w-]+),\s*(.+)\)$/.exec(value) ?? [];
  return { token, fallback };
}

// Read from the library itself, so the table lists what the charts really use.
const TOKENS: { use: string; token: string; fallback: string }[] = [
  { use: 'Single series, gauge, sparkline', ...parseVar(themeColor('accent')) },
  { use: 'Light end of accent gradients', ...parseVar(themeColor('accent', 'light')) },
  { use: 'Dark end of accent gradients', ...parseVar(themeColor('accent', 'dark')) },
  { use: 'Tick labels and legends', ...parseVar(uiColors.text) },
  { use: 'Secondary labels', ...parseVar(uiColors.textMuted) },
  { use: 'Axis lines', ...parseVar(uiColors.axis) },
  { use: 'Grid lines', ...parseVar(uiColors.grid) },
  { use: 'Surface behind marks', ...parseVar(uiColors.background) },
  { use: 'Keyboard focus ring', ...parseVar(uiColors.focus) },
  { use: 'Tooltip surface', ...parseVar(uiColors.tooltipBg) },
  { use: 'Tooltip border', ...parseVar(uiColors.tooltipBorder) },
  { use: 'Tooltip text', ...parseVar(uiColors.tooltipText) },
  { use: 'Typeface', ...parseVar(uiColors.font) },
];

function Theming() {
  return (
    <>
      <header className="site-page__header">
        <h1 className="site-page__title">Theming</h1>
        <p className="site-page__lead">
          Every colour a chart paints is a CSS custom property with a built-in fallback. Change the
          property and the chart follows, without a redraw and without a chart option.
        </p>
      </header>

      <DocSection id="accent" title="Follow the accent">
        <p>
          On a page that loads <a href={CSS_URL}>cybercore-css</a>, a single series uses the accent
          of the theme. The buttons set the theme of this whole site, the chart below included.
        </p>
        <div className="site-docs__try">
          <ThemePicker />
        </div>
        <div className="site-sample" style={{ height: 240 }}>
          <LazyChart
            type="line"
            options={{
              data: LINE_SINGLE,
              interpolation: 'smooth',
              showArea: true,
              responsive: true,
              ariaLabel: 'Inbound traffic over 24 hours, in the accent of the page',
            }}
          />
        </div>
        <CodeBlock code={THEME_ATTRIBUTE} language="html" title="Theme attribute" />
      </DocSection>

      <DocSection id="scope" title="Theme one region">
        <p>
          <code>data-theme</code> works on any element. These four charts take the same options; the
          only difference is the attribute on the box around them.
        </p>
        <div className="site-samples">
          {THEMES.map((name) => (
            <figure key={name} className="site-sample" data-theme={name}>
              <div style={{ height: 150 }}>
                <LazyChart
                  type="bar"
                  options={{
                    data: BAR_SINGLE,
                    responsive: true,
                    padding: { top: 8, right: 8, bottom: 24, left: 32 },
                    ariaLabel: `Requests per region, ${name} accent`,
                  }}
                />
              </div>
              <figcaption>{`data-theme="${name}"`}</figcaption>
            </figure>
          ))}
        </div>
      </DocSection>

      <DocSection id="pin" title="Pin a colour">
        <p>
          When a colour carries meaning, do not let the theme move it. <code>theme</code> takes{' '}
          <code>cyan</code>, <code>magenta</code>, <code>green</code> or <code>yellow</code>, and a
          series, a segment or a point takes any CSS colour.
        </p>
        <CodeBlock code={THEME_OPTIONS} language="js" title="Pinned colours" />
      </DocSection>

      <DocSection id="palette" title="Series palette">
        <p>
          Several series use a fixed order of {SERIES_PALETTE.length} hues, chosen so that
          neighbours stay apart under the common kinds of colour blindness. The first series takes{' '}
          <code>theme</code>, the rest follow. After the last hue the order starts again: at that
          point, split the chart.
        </p>
        <ol className="site-swatches">
          {SERIES_PALETTE.map((entry, index) => (
            <li key={entry.token} className="site-swatches__item">
              <span
                className="site-swatches__chip"
                style={{ background: `var(${entry.token}, ${entry.fallback})` }}
              />
              <span>
                {index + 1}. <code>{entry.token}</code>
              </span>
            </li>
          ))}
        </ol>
        <div className="site-samples">
          <div className="site-sample" style={{ height: 220 }}>
            <LazyChart
              type="line"
              options={{
                data: LINE_SERIES,
                responsive: true,
                ariaLabel: 'Inbound and outbound traffic over 24 hours',
              }}
            />
          </div>
          <div className="site-sample" style={{ height: 220 }}>
            <LazyChart
              type="donut"
              options={{
                data: DONUT_PROTOCOLS,
                showLabels: false,
                legend: { show: true, position: 'right' },
                responsive: true,
                ariaLabel: 'Traffic by protocol',
              }}
            />
          </div>
        </div>
        <CodeBlock code={THEME_PALETTE} language="css" title="Your own series colours" />
      </DocSection>

      <DocSection id="tokens" title="Every token">
        <p>
          Without cybercore-css, define the ones you want to change; the others keep the fallback.
        </p>
        <CodeBlock code={THEME_TOKENS} language="css" title="Tokens" />
        <ScrollTable label="Custom properties the charts read">
          <table className="cyber-table cyber-table--compact site-table">
            <thead>
              <tr>
                <th scope="col">Used for</th>
                <th scope="col">Custom property</th>
                <th scope="col">Fallback</th>
              </tr>
            </thead>
            <tbody>
              {TOKENS.map((row) => (
                <tr key={row.use}>
                  <th scope="row" className="site-table__key">
                    {row.use}
                  </th>
                  <td className="site-table__value">{row.token}</td>
                  <td className="site-table__value">{row.fallback}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      </DocSection>

      <DocSection id="contrast" title="High contrast">
        <p>
          Under <code>prefers-contrast: more</code>, or inside{' '}
          <code>data-contrast=&quot;high&quot;</code>, a chart drops its glow and its scanlines and
          takes the brighter text and border tokens.
        </p>
        <div className="site-samples">
          {(['default', 'high'] as const).map((contrast) => (
            <figure
              key={contrast}
              className="site-sample"
              data-contrast={contrast === 'high' ? 'high' : undefined}
            >
              <div style={{ height: 200 }}>
                <LazyChart
                  type="line"
                  options={{
                    data: LINE_SERIES,
                    scanlines: true,
                    responsive: true,
                    ariaLabel: `Traffic over 24 hours, ${contrast} contrast`,
                  }}
                />
              </div>
              <figcaption>{titleCase(contrast)}</figcaption>
            </figure>
          ))}
        </div>
        <CodeBlock code={THEME_CONTRAST} language="html" title="Contrast and motion" />
      </DocSection>
    </>
  );
}

export default Theming;
