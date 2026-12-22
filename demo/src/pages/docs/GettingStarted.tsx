import { Fragment } from 'react';

import { Link } from 'react-router';

import CodeBlock from '../../components/CodeBlock';
import DocSection from '../../components/DocSection';
import InstallTabs from '../../components/InstallTabs';
import {
  ELEMENT_DEFINE,
  ELEMENT_USAGE,
  EMBER_CLASSIC,
  EMBER_CLASSIC_TEMPLATE,
  EMBER_USAGE,
  NEXT_USAGE,
  REACT_HOOK,
  REACT_REF,
  REACT_USAGE,
  VANILLA_USAGE,
} from '../../data/snippets';
import { CHART_ROUTES, DOC_ROUTES } from '../../routes';

function GettingStarted() {
  return (
    <>
      <header className="site-page__header">
        <h1 className="site-page__title">Getting started</h1>
        <p className="site-page__lead">
          Install the package, draw a chart, then wire it into React, Ember or your own HTML. Every
          option is in the <Link to="/docs/options">options reference</Link>.
        </p>
      </header>

      <DocSection id="install" title="Install">
        <p>
          One package holds the core, the React components, the Ember modifier and the custom
          element. It has no runtime dependencies; React and Ember are optional peers.
        </p>
        <InstallTabs />
      </DocSection>

      <DocSection id="first-chart" title="First chart">
        <p>
          Every chart is a class that takes a container (an element or a selector) and options. It
          draws an inline SVG into the container and returns an instance you can update, resize and
          destroy.
        </p>
        <CodeBlock code={VANILLA_USAGE} language="js" title="Vanilla JS" />
        <p>
          The other classes are{' '}
          {CHART_ROUTES.filter((route) => route.slug !== 'line').map((route, index, all) => (
            <Fragment key={route.slug}>
              {index === 0 ? '' : index === all.length - 1 ? ' and ' : ', '}
              <code>{route.className}</code>
            </Fragment>
          ))}
          . Each has a <Link to="/charts">playground</Link> that writes this code for you.
        </p>
      </DocSection>

      <DocSection id="sizing" title="Sizing">
        <p>
          Pass <code>width</code> and <code>height</code> for a fixed size. Pass{' '}
          <code>responsive: true</code> and the chart fills its container and follows it when it
          resizes, so give the container a height in CSS. A container without a height collapses to
          nothing, and so does the chart.
        </p>
      </DocSection>

      <DocSection id="react" title="React">
        <p>
          <code>cybercore-charts/react</code> exports a component per chart class, named after it:{' '}
          <code>CyberLineChart</code>, <code>CyberBarChart</code> and so on. They work with React 18
          and 19. Props are the chart options, plus any attribute of the container element.
        </p>
        <CodeBlock code={REACT_USAGE} language="tsx" title="React" />
        <ul className="site-list">
          <li>
            A changed prop updates the chart in place. Inline literals such as{' '}
            <code>{'xAxis={{ showGrid: false }}'}</code> are compared by content, so they do not
            redraw the chart on every render.
          </li>
          <li>
            The chart is destroyed on unmount, with its observers and tooltip. StrictMode’s double
            mount leaves one chart, not two.
          </li>
          <li>
            Event props (<code>onPointClick</code>, <code>onBarHover</code>,{' '}
            <code>onSegmentClick</code>, <code>onResize</code>) always call the handler of the
            latest render.
          </li>
        </ul>

        <h3 className="site-subtitle">Refs</h3>
        <p>
          A ref gives you the instance methods: <code>update</code>, <code>setOptions</code>,{' '}
          <code>resize</code>, <code>getSVG</code> and <code>toSVG</code>. <code>getChart()</code>{' '}
          is the chart itself, for <code>append()</code> and the rest.
        </p>
        <CodeBlock code={REACT_REF} language="tsx" title="Export as SVG" />

        <h3 className="site-subtitle">Server rendering</h3>
        <p>
          Nothing touches the DOM during render. On the server a component emits its empty
          container; the chart is drawn after hydration. In the Next.js App Router, import the
          components from a client component.
        </p>
        <CodeBlock code={NEXT_USAGE} language="tsx" title="charts.tsx" />

        <h3 className="site-subtitle">Your own chart class</h3>
        <CodeBlock code={REACT_HOOK} language="tsx" title="useChart" />
      </DocSection>

      <DocSection id="ember" title="Ember">
        <p>
          <code>cybercore-charts/ember</code> exports one modifier, <code>cyberChart</code>, for
          Ember 5 and later. It needs <code>ember-modifier</code> 4 or later in your app. The first
          argument names the chart; named arguments are its options and event handlers.
        </p>
        <CodeBlock code={EMBER_USAGE} language="gts" title="Template tag" />
        <ul className="site-list">
          <li>
            The chart is created when the element is inserted, updated in place when a tracked
            argument changes, and destroyed with the element.
          </li>
          <li>
            <code>onCreated</code> receives the chart instance, for <code>toSVG()</code> and other
            calls. <code>onWillDestroy</code> runs just before it goes.
          </li>
          <li>
            Replace tracked arrays instead of mutating them:{' '}
            <code>this.data = [...this.data, point]</code>.
          </li>
        </ul>
        <h3 className="site-subtitle">Classic templates</h3>
        <p>Re-export the modifier once, then use it by its dashed name.</p>
        <CodeBlock code={EMBER_CLASSIC} language="js" title="app/modifiers/cyber-chart.js" />
        <CodeBlock code={EMBER_CLASSIC_TEMPLATE} language="html" title="Template" />
      </DocSection>

      <DocSection id="element" title="Custom element">
        <p>
          <code>&lt;cyber-chart&gt;</code> is a chart as an HTML tag, for plain pages, templates and
          frameworks without an adapter. Set <code>type</code>, <code>data</code> and{' '}
          <code>options</code>; the tag draws, updates and cleans up. As everywhere, add{' '}
          <code>responsive: true</code> and a height to let it fill its parent.
        </p>
        <CodeBlock code={ELEMENT_USAGE} language="html" title="HTML" />
        <ul className="site-list">
          <li>
            Values assigned together are drawn once. Assign a new array to update; mutating the old
            one changes nothing.
          </li>
          <li>
            Chart events arrive as DOM events that bubble: <code>cyber-point-click</code>,{' '}
            <code>cyber-bar-hover</code> and so on, with the chart&rsquo;s event in{' '}
            <code>detail</code>.
          </li>
          <li>
            Broken JSON draws an empty chart and an unknown type draws nothing. Both say why in the
            console, and neither throws into your page.
          </li>
        </ul>
        <CodeBlock code={ELEMENT_DEFINE} language="js" title="Your own tag name" />
      </DocSection>

      <DocSection id="next" title="Next">
        <ul className="site-next">
          {DOC_ROUTES.filter((route) => route.path !== '/docs').map((route) => (
            // The ids keep links to the sections this page used to have working.
            <li key={route.path} id={route.path.split('/').pop()} className="site-next__item">
              <Link to={route.path} className="site-next__link">
                {route.name}
              </Link>
              <p>{route.description}</p>
            </li>
          ))}
        </ul>
      </DocSection>
    </>
  );
}

export default GettingStarted;
