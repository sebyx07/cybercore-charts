/**
 * CyberCore Charts - Custom Element
 * `<cyber-chart>`: a chart as an HTML tag, for plain pages and for frameworks
 * without an adapter. Importing this module does nothing; call
 * `defineCyberChart()`, or load `cybercore-charts/element/auto`.
 */

import { CHART_EVENTS, ChartBinding } from '../adapters/chart-binding';
import { BarChart } from '../charts/BarChart';
import { CandlestickChart } from '../charts/CandlestickChart';
import { DonutChart } from '../charts/DonutChart';
import { GaugeChart } from '../charts/GaugeChart';
import { HeatmapChart } from '../charts/HeatmapChart';
import { LineChart } from '../charts/LineChart';
import { RadarChart } from '../charts/RadarChart';
import { ScatterChart } from '../charts/ScatterChart';
import { Sparkline } from '../charts/Sparkline';
import { TimelineChart } from '../charts/TimelineChart';
import { SankeyChart } from '../charts/SankeyChart';
import { TreemapChart } from '../charts/TreemapChart';

import type { ChartEventHandlers } from '../adapters/chart-binding';
import type { ChartInstanceMap, ChartOptionsMap, ChartType } from '../index';
import type { ChartEvent, SankeyData } from '../types';

export type { ChartInstanceMap, ChartOptionsMap, ChartType } from '../index';
export type * from '../types';

/**
 * What the `data` property of a `<cyber-chart>` holds: the chart's `data`
 * option, or the value of a gauge
 */
export type CyberChartData<T extends ChartType = ChartType> = T extends 'gauge'
  ? number
  : ChartOptionsMap[Exclude<T, 'gauge'>]['data'];

/**
 * DOM events of a `<cyber-chart>`. They bubble; `detail` is the chart's event.
 */
export interface CyberChartEventMap {
  'cyber-point-hover': CustomEvent<ChartEvent>;
  'cyber-point-click': CustomEvent<ChartEvent>;
  'cyber-segment-hover': CustomEvent<ChartEvent>;
  'cyber-segment-click': CustomEvent<ChartEvent>;
  'cyber-bar-hover': CustomEvent<ChartEvent>;
  'cyber-bar-click': CustomEvent<ChartEvent>;
  'cyber-zoom': CustomEvent<ChartEvent>;
  'cyber-legend-click': CustomEvent<ChartEvent>;
  'cyber-resize': CustomEvent<ChartEvent>;
}

/**
 * Properties of a `<cyber-chart>`. Assign new values to update the chart;
 * assignments made together are drawn once.
 */
export interface CyberChartProperties<T extends ChartType = ChartType> {
  /** Chart type, the `type` attribute (default: 'line') */
  type: T;
  /** Chart data, or the value of a gauge. The `data` attribute holds it as JSON. */
  data: CyberChartData<T> | undefined;
  /** Every other option of the chart type. The `options` attribute holds them as JSON. */
  options: Partial<ChartOptionsMap[T]>;
}

/**
 * A `<cyber-chart>` element
 */
export interface CyberChartElement<T extends ChartType = ChartType>
  extends HTMLElement, CyberChartProperties<T> {
  /** The live chart, e.g. for `append()` or `toSVG()`; null while the element is not on a page */
  readonly chart: ChartInstanceMap[T] | null;

  addEventListener<K extends keyof CyberChartEventMap>(
    type: K,
    listener: (this: CyberChartElement<T>, event: CyberChartEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions
  ): void;
  addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLElement, event: HTMLElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions
  ): void;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): void;
}

declare global {
  interface HTMLElementTagNameMap {
    'cyber-chart': CyberChartElement;
  }
}

// The chart type is only known at run time, so the binding is driven through
// the loosest shape every chart satisfies.
type AnyChart = ChartInstanceMap[ChartType];
type AnyOptions = Record<string, unknown>;
type AnyChartConstructor = new (element: HTMLElement, options: AnyOptions) => AnyChart;

const CHARTS: {
  [K in ChartType]: new (element: HTMLElement, options: ChartOptionsMap[K]) => ChartInstanceMap[K];
} = {
  line: LineChart,
  bar: BarChart,
  gauge: GaugeChart,
  donut: DonutChart,
  sparkline: Sparkline,
  timeline: TimelineChart,
  sankey: SankeyChart,
  heatmap: HeatmapChart,
  candlestick: CandlestickChart,
  treemap: TreemapChart,
  radar: RadarChart,
  scatter: ScatterChart,
};

const PROPERTIES = ['type', 'data', 'options'] as const;

/** `pointClick` is dispatched as `cyber-point-click`: templates and HTML lose upper case */
function domEventName(event: string): string {
  return `cyber-${event.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

/** Built on demand: `HTMLElement` does not exist where a server imports this module */
function createElementClass(): CustomElementConstructor {
  return class extends HTMLElement implements CyberChartProperties {
    static readonly observedAttributes = PROPERTIES;

    #binding: ChartBinding<AnyOptions, AnyChart> | null = null;
    #boundType = '';
    #data: CyberChartData | undefined;
    #options: Partial<ChartOptionsMap[ChartType]> = {};
    /** The properties changed since the last draw */
    #stale = true;
    readonly #handlers: ChartEventHandlers = Object.fromEntries(
      CHART_EVENTS.map((name) => [
        name,
        (detail: ChartEvent) =>
          this.dispatchEvent(new CustomEvent(domEventName(name), { detail, bubbles: true })),
      ])
    );

    get type(): ChartType {
      return (this.getAttribute('type') ?? 'line') as ChartType;
    }

    set type(type: ChartType) {
      this.setAttribute('type', type);
    }

    get data(): CyberChartData | undefined {
      return this.#data;
    }

    set data(data: CyberChartData | undefined) {
      this.#data = data;
      this.#queueSync();
    }

    get options(): Partial<ChartOptionsMap[ChartType]> {
      return this.#options;
    }

    set options(options: Partial<ChartOptionsMap[ChartType]>) {
      this.#options = options;
      this.#queueSync();
    }

    get chart(): AnyChart | null {
      // Properties set just before are drawn first, so that append() adds to them
      this.#sync();
      return this.#binding?.chart ?? null;
    }

    attributeChangedCallback(name: string, _previous: string | null, value: string | null): void {
      if (name === 'data') {
        this.data = this.#parse(name, value) as CyberChartData;
      } else if (name === 'options') {
        this.options = this.#parse(name, value) ?? {};
      } else {
        this.#queueSync();
      }
    }

    connectedCallback(): void {
      // Properties set before the tag was defined hide the accessors
      for (const name of PROPERTIES) {
        if (Object.hasOwn(this, name)) {
          const value: unknown = this[name];
          Reflect.deleteProperty(this, name);
          Reflect.set(this, name, value);
        }
      }
      // An unknown tag is inline, which has no size to follow; page styles win
      if (getComputedStyle(this).display === 'inline') {
        this.style.display = this.type === 'sparkline' ? 'inline-block' : 'block';
      }
      this.#sync();
    }

    disconnectedCallback(): void {
      // Moving an element disconnects and reconnects it: keep the chart then
      queueMicrotask(() => {
        if (!this.isConnected) {
          this.#destroy();
          this.#stale = true;
        }
      });
    }

    #parse(name: string, json: string | null): unknown {
      if (json === null) {
        return undefined;
      }
      try {
        return JSON.parse(json) as unknown;
      } catch (error) {
        this.#report(
          `the "${name}" attribute is not valid JSON and is ignored (${String(error)}). ` +
            `Set objects through the property: element.${name} = …`
        );
        return undefined;
      }
    }

    #report(message: string): void {
      console.error(`<${this.localName} type="${this.type}">: ${message}`, this);
    }

    /** Draws once for all the properties set in the same task */
    #queueSync(): void {
      if (!this.#stale) {
        this.#stale = true;
        queueMicrotask(() => this.#sync());
      }
    }

    #sync(): void {
      if (!this.#stale || !this.isConnected) {
        return;
      }
      this.#stale = false;
      const { type } = this;
      if (type !== this.#boundType) {
        this.#destroy();
        this.#boundType = type;
      }
      if (!Object.hasOwn(CHARTS, type)) {
        this.#report(`unknown chart type. Use one of: ${Object.keys(CHARTS).join(', ')}.`);
        return;
      }
      const gauge = type === 'gauge';
      const [key, empty] = gauge ? ['value', 0] : ['data', []];
      const options: AnyOptions = { [key]: empty, ...this.#options };
      if (this.#data !== undefined && this.#data !== null) {
        options[key] = this.#data;
      }
      const given = options[key];
      const sankey = type === 'sankey';
      const fits = gauge
        ? typeof given === 'number'
        : Array.isArray(given) || (sankey && Array.isArray((given as Partial<SankeyData>)?.links));
      if (!fits) {
        const wanted = gauge ? 'a number' : `an array${sankey ? ' or { nodes, links }' : ''}`;
        this.#report(`data must be ${wanted}, so nothing is drawn.`);
        options[key] = empty;
      }
      try {
        this.#draw(type, options);
      } catch (error) {
        this.#report(`could not draw this data with these options. ${String(error)}`);
        this.#destroy();
        this.#draw(type, { [key]: empty });
      }
    }

    #draw(type: ChartType, options: AnyOptions): void {
      if (this.#binding) {
        this.#binding.update(options, this.#handlers);
      } else {
        const ChartClass = CHARTS[type] as unknown as AnyChartConstructor;
        this.#binding = new ChartBinding(ChartClass, this, options, this.#handlers);
      }
    }

    #destroy(): void {
      this.#binding?.destroy();
      this.#binding = null;
    }
  };
}

/**
 * Registers the `<cyber-chart>` tag. Does nothing when the tag is taken
 * already, or where there are no custom elements (server rendering).
 *
 * @example
 * ```html
 * <cyber-chart type="line" data='[{"x":"Jan","y":4},{"x":"Feb","y":9}]'></cyber-chart>
 * ```
 * @param tagName - Another name for the tag; it needs a hyphen
 */
export function defineCyberChart(tagName = 'cyber-chart'): void {
  if (typeof customElements !== 'undefined' && !customElements.get(tagName)) {
    customElements.define(tagName, createElementClass());
  }
}
