/**
 * CyberCore Charts - Base Chart
 * Abstract base class that provides common functionality for all chart types.
 * Eliminates code duplication and follows SRP/SOLID principles.
 */

import { ANIMATION, DEFAULT_PADDING, LEGEND } from '../constants';
import { createDataTable, hideTable, isShortcut } from '../utils/a11y';
import { standaloneSVG } from '../utils/export';
import { clamp } from '../utils/math';
import { ResponsiveManager } from '../utils/ResponsiveManager';
import {
  createGlowFilter,
  createLine,
  createRect,
  createSVGElement,
  createScanlinesPattern,
  setAttributes,
} from '../utils/svg';
import {
  applySystemColors,
  prefersHighContrast,
  prefersReducedMotion,
  uiColors,
} from '../utils/theme';
import { Tooltip } from '../utils/Tooltip';

import { drawLegend, layoutSeriesLegend } from './legend';
import { definedOptions } from './options';

import type {
  BaseChartOptions,
  ChartEvent,
  ChartEventHandler,
  ChartEventType,
  ChartPadding,
  DataPoint,
  GlowConfig,
  LegendConfig,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { TooltipManager } from '../utils/TooltipManager';

// ============================================================================
// Types
// ============================================================================

/**
 * Default chart dimensions used when invalid dimensions are provided
 */
export interface DefaultDimensions {
  width: number;
  height: number;
}

/**
 * An interactive data mark (point, bar, segment). The base class wires
 * mouse, focus and keyboard input to these callbacks through delegated
 * listeners on the SVG root, so marks carry no listeners of their own.
 */
export interface ChartItem {
  /** The SVG element representing the mark */
  element: SVGElement;
  /** Accessible label, e.g. "Revenue, Jan: 1,200" */
  label: string;
  /** What the mark stands for: the focus finds it by this after an update (default: `label`) */
  key?: string;
  /** The mark's `x` value, shown on the other charts of a `syncGroup` */
  x?: DataPoint['x'];
  /** Pointer entered or keyboard focus arrived (no event for focus) */
  enter(event?: MouseEvent): void;
  /** Pointer or focus left */
  leave(): void;
  /** Click, Enter or Space (no event for keyboard) */
  activate(event?: MouseEvent): void;
}

/** Legend entry for horizontal legends */
export interface LegendEntry {
  name: string;
  color: string;
}

let instanceCount = 0;

/** An id that no chart on the page has, also none of another copy of the library */
function chartId(): string {
  let id: string;
  do {
    id = `cyber-chart-${++instanceCount}`;
  } while (document.getElementById(`${id}-title`));
  return id;
}

/** The chart in each container: the next one takes its place */
const charts = new WeakMap<Element, { destroy(): void }>();

const keyOf = (item?: ChartItem | null) => item?.key ?? item?.label;

const ITEM_ATTRIBUTE = 'data-item';

/** How far a key moves the focus between marks; it stops at the first and the last one */
const MOVES: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
  PageUp: -10,
  PageDown: 10,
  Home: -Infinity,
  End: Infinity,
};

/** Milliseconds between updates of the accessible text while data streams in */
const LIVE_TEXT_INTERVAL = 5000;

// ============================================================================
// BaseChart Abstract Class
// ============================================================================

/**
 * Abstract base class for all CyberCore chart types.
 * Provides common functionality including:
 * - Container resolution (string selector or HTMLElement)
 * - Dimension validation
 * - Event handling (on/off/emit)
 * - SVG root with per-instance ids, <title>/<desc> and a data table fallback
 * - Mouse, focus and keyboard interaction for data marks
 * - Animation preference checking (reduced motion, frame batching)
 * - Responsive behavior and tooltips
 * - Resource cleanup (destroy)
 *
 * @template TOptions - The specific chart options type extending BaseChartOptions
 * @template TData - The data type used by the specific chart
 */
export abstract class BaseChart<
  TOptions extends BaseChartOptions = BaseChartOptions,
  TData = unknown,
> {
  // ==========================================================================
  // Protected Properties
  // ==========================================================================

  /** The container element for the chart */
  protected container: HTMLElement;

  /** The root SVG element */
  protected svg: SVGSVGElement | null = null;

  /** The SVG defs element for filters, gradients, etc. */
  protected defs: SVGDefsElement | null = null;

  /** The main chart area group element */
  protected chartArea: SVGGElement | null = null;

  /** Event handlers map */
  protected eventHandlers: Map<ChartEventType, Set<ChartEventHandler>> = new Map();

  /** Animation frame ID of a chart-driven animation loop, cancelled on destroy */
  protected animationFrame: number | null = null;

  /** Merged options with defaults */
  protected options: TOptions;

  /** Unique per instance; prefixes every SVG id so charts can share a page */
  protected readonly uid: string;

  /** Interactive marks of the current render */
  protected items: ChartItem[] = [];

  /** @internal Mark under the pointer or keyboard focus */
  protected activeItem: ChartItem | null = null;

  /** Tooltip, created on first use */
  protected tooltipManager: TooltipManager | null = null;

  /** Container resize tracking when `responsive` is on */
  protected responsiveManager: ResponsiveManager | null = null;

  // ==========================================================================
  // Private State
  // ==========================================================================

  private frameQueue: Array<() => void> = [];
  private queuedFrame: number | null = null;
  private startsTransition = false;
  private animateOnRender = true;
  private itemOf = new WeakMap<Element, ChartItem>();
  private liveTextTimer: ReturnType<typeof setTimeout> | null = null;
  /** Writes the text that waits for the timer */
  private writeLiveText: (() => void) | null = null;
  /** Hidden box holding the data table */
  private dataTable: HTMLElement | null = null;
  /** Classes of the root, and the prefix they were made with */
  private rootClass = ['', ''];
  /** What the tooltip shows, to show it again where the pointer goes */
  private shownContent: string | HTMLElement = '';
  /** Pointer on the active mark; undefined for keyboard focus */
  private activeEvent: MouseEvent | undefined;
  /** Marks to bring back after a render: the focused and the active one, none at -1 */
  private resume: Array<{ index: number; key?: string; label?: string }> = [];
  /** Marks are entered again after a render: the page heard about them before */
  private resuming = false;
  /** Stroke that the focus ring replaces on the focused mark */
  private strokeBefore = ['', ''];

  // ==========================================================================
  // Constructor
  // ==========================================================================

  /**
   * @param container - The element, or a CSS selector for it
   * @param defaults - Size of a chart whose own size cannot be drawn
   */
  constructor(
    container: HTMLElement | string,
    options: TOptions,
    protected readonly defaults: DefaultDimensions
  ) {
    this.container = this.resolveContainer(container);
    this.uid = chartId();
    this.options = options;
  }

  // ==========================================================================
  // Container Resolution
  // ==========================================================================

  /**
   * Finds the container of an element or a CSS selector
   * @throws Error if there is no DOM or the selector doesn't match any element
   */
  protected resolveContainer(container: HTMLElement | string): HTMLElement {
    if (typeof document === 'undefined') {
      throw new Error(
        'CyberCharts requires a DOM; create charts after mount, not during server rendering'
      );
    }
    if (typeof container === 'string') {
      const el = document.querySelector(container);
      if (!el) {
        throw new Error(`Container not found: ${container}`);
      }
      return el as HTMLElement;
    }
    return container;
  }

  // ==========================================================================
  // Dimension Validation
  // ==========================================================================

  /**
   * The size, or the default one with a warning when it cannot be drawn
   */
  protected validateDimensions(
    width: number,
    height: number,
    chartName: string
  ): { width: number; height: number } {
    if (!(width > 0 && height > 0 && isFinite(width + height))) {
      ({ width, height } = this.defaults);
      console.warn(
        `${chartName}: Invalid dimensions provided, using defaults (${width}x${height})`
      );
    }
    return { width, height };
  }

  // ==========================================================================
  // SVG Root, Ids and Definitions
  // ==========================================================================

  /** Instance-scoped SVG id */
  protected ref(name: string): string {
    return `${this.uid}-${name}`;
  }

  /** `url(#id)` reference to an instance-scoped id */
  protected url(name: string): string {
    return `url(#${this.ref(name)})`;
  }

  /**
   * Replaces the container content, a chart included, with a fresh SVG root holding
   * <title>, <desc> and <defs>, and wires delegated interaction listeners.
   */
  protected createRoot(className: string, width: number, height: number): SVGSVGElement {
    charts.get(this.container)?.destroy();
    charts.set(this.container, this);
    this.container.replaceChildren();
    this.dataTable = null;
    this.rootClass = [className, this.classPrefix()];

    const [titleId, descId] = [this.ref('title'), this.ref('desc')];
    const svg = (this.svg = createSVGElement('svg', {
      class: className,
      role: 'img',
      // Geometry is computed left-to-right; keep text anchors stable in RTL pages
      direction: 'ltr',
      xmlns: 'http://www.w3.org/2000/svg',
      // Not by updateSVGDimensions(): a subclass that overrides it is not ready yet
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      // Chrome treats the overflow-clipped SVG root as a tab stop; the marks
      // inside carry keyboard focus instead
      tabindex: -1,
      'aria-labelledby': titleId,
      'aria-describedby': descId,
    }));
    svg.style.display = 'block';
    svg.style.fontFamily = uiColors.font;
    applySystemColors(svg);

    svg.append(
      createSVGElement('title', { id: titleId }),
      createSVGElement('desc', { id: descId }),
      (this.defs = createSVGElement('defs'))
    );

    this.bindInteractions(svg);
    this.container.appendChild(svg);
    return svg;
  }

  /**
   * Re-applies size, definitions, responsiveness and content after an
   * options change.
   */
  protected refresh(): void {
    const [className, prefix] = this.rootClass;
    this.svg?.setAttribute('class', className.split(prefix).join(this.classPrefix()));
    this.updateSVGDimensions(this.options.width ?? 0, this.options.height ?? 0);
    this.rebuildDefinitions();
    this.syncResponsive(false);
    this.render();
  }

  /** Empties <defs> and lets the chart refill it (after option changes) */
  protected rebuildDefinitions(): void {
    if (this.defs) {
      this.defs.replaceChildren();
      this.createDefinitions();
    }
  }

  /** Adds the shared glow filter (and scanlines pattern) to <defs> */
  protected addEffectDefinitions(glow: boolean | GlowConfig | undefined, scanlines = false): void {
    if (this.glowEnabled()) {
      const config = typeof glow === 'object' ? glow : {};
      this.defs?.appendChild(
        createGlowFilter(this.ref('glow'), this.options.theme ?? 'accent', config)
      );
    }
    if (scanlines) {
      this.defs?.appendChild(createScanlinesPattern(this.ref('scanlines')));
    }
  }

  /** Applies the glow filter to a mark, or better a group of them, when glow is on */
  protected applyGlow(element: SVGElement): void {
    if (this.glowEnabled()) {
      element.setAttribute('filter', this.url('glow'));
    }
  }

  /**
   * Glow is decorative and blurs edges, so it is dropped in high-contrast
   * mode (OS setting or cybercore-css `[data-contrast="high"]`).
   */
  protected glowEnabled(): boolean {
    const glow = this.options.glow;
    const on = typeof glow === 'object' ? glow.enabled !== false : Boolean(glow);
    return on && !prefersHighContrast(this.container);
  }

  /** Whether the decorative scanlines overlay should render */
  protected scanlinesEnabled(): boolean {
    return Boolean(this.options.scanlines) && !prefersHighContrast(this.container);
  }

  /** Full-size scanlines overlay rect */
  protected createScanlinesOverlay(): SVGRectElement {
    const rect = createRect(0, 0, this.options.width ?? 0, this.options.height ?? 0, {
      fill: this.url('scanlines'),
    });
    rect.setAttribute('pointer-events', 'none');
    return rect;
  }

  // ==========================================================================
  // Animation
  // ==========================================================================

  /**
   * Checks if animations should be enabled. Respects the chart's animate
   * option, the OS reduced-motion preference and cybercore-css
   * `[data-motion="reduce"]` on any ancestor.
   */
  protected shouldAnimate(): boolean {
    const { animate, animation }: BaseChartOptions = this.options;
    return !!animate && animation?.enabled !== false && !prefersReducedMotion(this.container);
  }

  /** Asks the next render to play entry animations (first render, data updates) */
  protected requestEntryAnimation(): void {
    this.animateOnRender = true;
  }

  /**
   * Whether the current render plays entry animations. Consumes the request,
   * so re-renders for resizes do not replay them.
   */
  protected takeEntryAnimation(): boolean {
    const play = this.animateOnRender && this.shouldAnimate();
    this.animateOnRender = false;
    return play;
  }

  /**
   * Delay before the mark at `index` of `count` starts animating. The total
   * stagger never exceeds the animation duration, however many marks.
   */
  protected staggerDelay(index: number, count: number): number {
    const animation = this.options.animation ?? {};
    const duration = animation.duration ?? ANIMATION.DEFAULT_DURATION;
    const stagger = animation.stagger ?? ANIMATION.DEFAULT_STAGGER;
    const step = Math.min(stagger, duration / Math.max(1, count));
    return (animation.delay ?? 0) + index * step;
  }

  /**
   * Runs a callback on the next animation frame. Callbacks are batched into a
   * single frame and dropped on destroy.
   * @param startsTransition - The callback sets the end state of a transition
   */
  protected nextFrame(callback: () => void, startsTransition = true): void {
    this.frameQueue.push(callback);
    this.startsTransition ||= startsTransition;
    if (this.queuedFrame !== null || typeof requestAnimationFrame !== 'function') {
      return;
    }
    this.queuedFrame = requestAnimationFrame(() => {
      this.queuedFrame = null;
      if (this.startsTransition && this.chartArea) {
        // The browser must have computed the start state, or there is nothing to transition from
        void getComputedStyle(this.chartArea).opacity;
      }
      this.runFrameQueue();
    });
  }

  private runFrameQueue(): void {
    const queue = this.frameQueue;
    this.frameQueue = [];
    this.startsTransition = false;
    queue.forEach((run) => run());
  }

  /** @internal Runs `draw` on the next frame, once however often it is asked before that */
  protected queueRedraw(draw: () => void): void {
    if (!this.frameQueue.includes(draw)) {
      this.nextFrame(draw, false);
    }
  }

  /**
   * Brings the drawing to its final state before an export. A chart that runs
   * its own `animationFrame` loop overrides this to jump to the loop's end.
   * @internal
   */
  protected settle(): void {
    this.runFrameQueue();
  }

  // ==========================================================================
  // Event Handling
  // ==========================================================================

  /**
   * Registers an event handler for a specific chart event type
   */
  on<T = unknown>(event: ChartEventType, handler: ChartEventHandler<T>): void {
    this.eventHandlers.set(event, (this.eventHandlers.get(event) ?? new Set()).add(handler));
  }

  /**
   * Removes an event handler for a specific chart event type
   * @param handler - The one to remove; without it, all handlers for the event are removed
   */
  off(event: ChartEventType, handler?: ChartEventHandler): void {
    if (!handler) {
      this.eventHandlers.delete(event);
    } else {
      this.eventHandlers.get(event)?.delete(handler);
    }
  }

  /**
   * Emits an event to all registered handlers
   */
  protected emit<T = unknown>(event: ChartEventType, data: ChartEvent<T>): void {
    if (!this.resuming) {
      this.eventHandlers.get(event)?.forEach((handler) => handler(data));
    }
  }

  // ==========================================================================
  // Interactive Marks (mouse, focus, keyboard)
  // ==========================================================================

  /** Forgets the marks of the previous render; call at the start of render() */
  protected resetItems(): void {
    const { items } = this;
    const focus = this.container.querySelector(':focus');
    this.resume = [this.itemFor(focus), this.activeItem].map((item) => ({
      index: items.indexOf(item as ChartItem),
      key: keyOf(item),
      label: item?.label,
    }));
    // Without marks for the keyboard, the chart holds the focus for the first one that comes
    if (focus === this.svg && !items[0]?.element.hasAttribute('tabindex')) {
      this.resume[0].index = 0;
    }
    this.items = [];
    this.activeItem = null;
  }

  /**
   * Gives focus, the tooltip and the highlight back to the marks that had them before the render.
   * No event is emitted: a handler that changes the chart would run without end.
   */
  private resumeItems(): void {
    const { activeEvent } = this;
    const { items } = this;
    const [focused = -1, active = -1] = this.resume.map(({ index, key, label }) => {
      // When the mark is gone, the one that has its place now
      let found = index;
      let least = Infinity;
      items.forEach((item, i) => {
        // Of several with one key the one that reads the same, else the nearest
        const away = Math.abs(i - index) + (item.label === label ? 0 : items.length);
        if (index >= 0 && keyOf(item) === key && away < least) {
          [found, least] = [i, away];
        }
      });
      return found;
    });
    this.resume = [];
    if (focused < 0 && active < 0) {
      return;
    }
    this.resuming = true;
    this.hideTooltip();
    if (focused >= 0) {
      this.focusItem(focused, { preventScroll: true });
    }
    const item = this.items[active];
    if (item && active !== focused) {
      this.enterItem(item, activeEvent);
    } else if (!item || !this.activeItem) {
      this.leaveActiveItem();
    }
    this.resuming = false;
  }

  /**
   * Called when the pointer or focus reaches a mark (`null` when it leaves or
   * Escape dismisses it). Does nothing here.
   * @internal
   */
  protected activeItemChanged(_item: ChartItem | null): void {}

  /** @internal Whether the chart has something to focus: then it is a group, not an image */
  protected takesKeys(): boolean {
    return this.keyboardEnabled() && this.items.length > 0;
  }

  /** Whether marks are focusable */
  protected keyboardEnabled(): boolean {
    return (this.options as BaseChartOptions).keyboard !== false;
  }

  /**
   * Registers a data mark. With keyboard support on, the first mark is the
   * chart's single tab stop (roving tabindex) and each mark gets a label.
   */
  protected addItem(item: ChartItem): void {
    const index = this.items.length;
    this.items.push(item);
    this.itemOf.set(item.element, item);
    item.element.setAttribute(ITEM_ATTRIBUTE, String(index));
    if (this.keyboardEnabled()) {
      setAttributes(item.element, {
        tabindex: index === 0 ? 0 : -1,
        role: 'img',
        'aria-label': item.label,
      });
    }
  }

  /** @internal */
  protected itemFor(target: EventTarget | null): ChartItem | null {
    // The page and the document can be a target too, and have no closest()
    const el = (target as Partial<Element> | null)?.closest?.(`[${ITEM_ATTRIBUTE}]`);
    return (el && this.svg?.contains(el) && this.itemOf.get(el)) || null;
  }

  private enterItem(item: ChartItem, event?: MouseEvent): void {
    if (this.activeItem === item) {
      return;
    }
    this.activeItem?.leave();
    this.activeItem = item;
    this.activeEvent = event;
    // A tap beside the chart: iOS sends no mouse event for it, and the mark keeps the focus.
    // The document holds the chart only while a mark is active
    document.addEventListener('pointerdown', this.leaveMark);
    item.enter(event);
    this.activeItemChanged(item);
  }

  /** The pointer is on no mark, wherever on the page; `target` would be the host of a shadow tree */
  private readonly leaveMark = (event: Event): void => {
    if (this.activeEvent && !this.itemFor(event.composedPath()[0])) {
      this.leaveActiveItem();
    }
  };

  /** @internal */
  protected leaveActiveItem(): void {
    document.removeEventListener('pointerdown', this.leaveMark);
    const item = this.activeItem;
    this.activeItem = null;
    this.activeEvent = undefined;
    item?.leave();
    this.activeItemChanged(null);
  }

  /** Focuses the mark at `index` or the nearest one; without marks for the keyboard, the chart */
  private focusItem(index: number, options?: FocusOptions): void {
    const target = this.keyboardEnabled() && this.items[clamp(index, 0, this.items.length - 1)];
    (target ? target.element : this.svg)?.focus(options);
  }

  /** One mark has the focus at a time, and it loses it before the next one gets it */
  private setFocusRing({ style }: SVGElement, on: boolean): void {
    if (on) {
      this.strokeBefore = [style.stroke, style.strokeWidth];
    }
    [style.stroke, style.strokeWidth] = on ? [uiColors.focus, '2'] : this.strokeBefore;
  }

  private handleKey(event: KeyboardEvent): void {
    const item = this.itemFor(event.target);
    if (!item || isShortcut(event)) {
      return;
    }
    if (event.key in MOVES) {
      event.preventDefault();
      this.focusItem(this.items.indexOf(item) + MOVES[event.key]);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      item.activate();
    } else if (event.key === 'Escape') {
      if (this.activeItem && this.tooltipEnabled()) {
        // A dialog around the chart closes with the next one
        event.preventDefault();
      }
      this.leaveActiveItem();
    }
  }

  private bindInteractions(svg: SVGSVGElement): void {
    svg.addEventListener('mouseover', (event) => {
      const item = this.itemFor(event.target);
      if (item) {
        this.enterItem(item, event);
      } else {
        // A mark that went away under the pointer never told that the pointer left
        this.leaveMark(event);
      }
    });
    svg.addEventListener('mousemove', (event) => {
      if (this.activeEvent && this.options.tooltip?.followCursor) {
        this.activeEvent = event;
        this.showTooltip(this.shownContent, svg, event);
      }
    });
    svg.addEventListener('mouseleave', this.leaveMark);
    svg.addEventListener('click', (event) => {
      const item = this.itemFor(event.target);
      if (item) {
        const active = this.activeItem;
        // Before anything a hover handler does to the marks
        item.activate(event);
        // After a tap beside it, iOS does not say again that the pointer is over the mark
        if (this.activeItem === active && this.itemFor(item.element) === item) {
          this.enterItem(item, event);
        }
      }
    });
    svg.addEventListener('focusin', (event) => {
      const item = this.itemFor(event.target);
      if (item) {
        // Where the keyboard is, it comes back to
        svg.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
        item.element.setAttribute('tabindex', '0');
        // Streaming moves marks to newer points without rewriting every label
        item.element.setAttribute('aria-label', item.label);
        this.setFocusRing(item.element, true);
        this.enterItem(item);
      }
    });
    svg.addEventListener('focusout', (event) => {
      const item = this.itemFor(event.target);
      if (item) {
        this.setFocusRing(item.element, false);
        // The mark under the pointer keeps its tooltip; one that a script clicked does not
        if (this.activeItem === item || this.activeItem?.element.matches(':hover') === false) {
          this.leaveActiveItem();
        }
      }
    });
    svg.addEventListener('keydown', (event) => this.handleKey(event));
    // Chrome frames the chart for a click on its empty parts too, where :focus-visible is false
    const frame = ({ target }: Event) => {
      if (target === svg) {
        svg.style.outline = svg.matches(':focus-visible') ? '' : 'none';
      }
    };
    svg.addEventListener('focusin', frame);
    // Ahead of handlers that keep the key to themselves
    svg.addEventListener('keydown', frame, { capture: true });
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  /**
   * Tabular view of the data for the screen-reader table, or null for charts
   * that have none.
   */
  protected getTableData(): ChartDataTable | null {
    return null;
  }

  /**
   * Updates <title>, <desc>, the root role and the data table. Call at the
   * end of render() with a generated summary of the data.
   * @param extra - Added to the description even when the `description` option replaces the summary
   */
  protected updateAccessibility(name: string, summary: string, extra = ''): void {
    if (!this.svg) {
      return;
    }
    const opts = this.options as BaseChartOptions;
    // By id: the page may add elements of its own
    const write = (part: string, text: string): void => {
      const element = this.svg?.getElementById(this.ref(part));
      if (element) {
        element.textContent = text;
      }
    };
    write('title', opts.ariaLabel || name);
    write('desc', (opts.description || summary) + extra);
    // Focusable marks inside role="img" would be hidden from assistive tech
    this.svg.setAttribute('role', this.takesKeys() ? 'group' : 'img');
    this.renderDataTable();
    this.resumeItems();
  }

  /**
   * Runs `describe` once in a while during streaming: rewriting the labels and
   * the data table on every frame would flood a screen reader.
   * @internal
   */
  protected describeLive(describe: () => void): void {
    this.writeLiveText = () => {
      this.dropLiveText();
      if (this.keyboardEnabled()) {
        this.items.forEach((item) => item.element.setAttribute('aria-label', item.label));
      }
      describe();
    };
    this.liveTextTimer ??= setTimeout(() => this.describeNow(), LIVE_TEXT_INTERVAL);
  }

  /** @internal Writes at once what describeLive() keeps waiting */
  protected describeNow(): void {
    this.writeLiveText?.();
  }

  private dropLiveText(): void {
    clearTimeout(this.liveTextTimer ?? undefined);
    this.liveTextTimer = this.writeLiveText = null;
  }

  private renderDataTable(): void {
    const data =
      (this.options as BaseChartOptions).dataTable === false ? null : this.getTableData();
    this.dataTable?.remove();
    this.dataTable = data
      ? this.container.appendChild(hideTable(createDataTable(data, `${this.classPrefix()}__table`)))
      : null;
  }

  // ==========================================================================
  // Tooltip
  // ==========================================================================

  private tooltipEnabled(): boolean {
    return (this.options as BaseChartOptions).tooltip?.enabled !== false;
  }

  /**
   * Shows the tooltip next to the pointer when there is an `event` or `tooltip.followCursor` is on,
   * otherwise above the mark
   * @param content - Element or plain text (strings are never parsed as HTML)
   */
  protected showTooltip(content: string | HTMLElement, anchor: Element, event?: MouseEvent): void {
    // An event handler may have drawn again, or destroyed the chart, before the mark gets here
    if (!this.tooltipEnabled() || !anchor.isConnected) {
      return;
    }
    this.tooltipManager ??= new Tooltip(this.container);
    this.shownContent = content;
    const pointer = event ?? (this.options.tooltip?.followCursor ? this.activeEvent : undefined);
    const rect = anchor.getBoundingClientRect();
    this.tooltipManager.show(
      content,
      pointer ? pointer.clientX : rect.left + rect.width / 2,
      pointer ? pointer.clientY : rect.top
    );
  }

  /** Hides the tooltip */
  protected hideTooltip(): void {
    this.tooltipManager?.hide();
  }

  // ==========================================================================
  // Legend
  // ==========================================================================

  /**
   * Legend drawn into the chart area: one right-aligned row along the top edge,
   * or where `legend.position` and `legend.align` put it. It wraps when the row
   * is too narrow. Cut names stay available as a <title>.
   */
  protected renderLegend(entries: LegendEntry[], icon: 'line' | 'square'): void {
    const { legend } = this.options as { legend?: LegendConfig };
    const size = LEGEND.ICON_SIZE;
    const layout = layoutSeriesLegend(
      entries.map((entry) => entry.name),
      legend,
      this.options
    );
    this.chartArea?.appendChild(
      drawLegend(layout, entries, this.classPrefix(), ({ color }, x, y) =>
        icon === 'line'
          ? createLine(x, y, x + size, y, { stroke: color, strokeWidth: 2 })
          : createRect(x, y - size / 2, size, size, { fill: color, rx: 2 })
      )
    );
  }

  // ==========================================================================
  // SVG Management
  // ==========================================================================

  /**
   * Gets the underlying SVG element
   * @throws Error if the chart has not been initialized
   */
  getSVG(): SVGSVGElement {
    if (!this.svg) {
      throw new Error('Chart not initialized');
    }
    return this.svg;
  }

  /**
   * Exports the chart as an SVG string that stands alone: theme colours and
   * stylesheet rules are written into the markup as they look on the page, and
   * animations are at their end.
   * @throws Error if the chart has not been initialized
   */
  toSVG(): string {
    this.settle();
    this.describeNow();
    return standaloneSVG(this.getSVG());
  }

  // ==========================================================================
  // Responsive
  // ==========================================================================

  /**
   * Starts or stops following the container size to match `responsive`.
   * @param entry - The chart is new: its first size arrives right after the first render and
   * would cut the entry animation short, so the render at that size plays it
   */
  protected syncResponsive(entry = true): void {
    const wanted = Boolean(this.options.responsive);
    // The fixed width of the SVG would keep a grid or flex cell from shrinking
    this.svg?.style.setProperty('max-width', wanted ? '100%' : '');
    if (!wanted) {
      this.responsiveManager?.destroy();
      this.responsiveManager = null;
    } else if (!this.responsiveManager) {
      this.responsiveManager = new ResponsiveManager(
        this.container,
        (width, height) => {
          this.animateOnRender = entry;
          entry = false;
          this.handleContainerResize(width, height);
          this.animateOnRender = false;
        },
        true
      );
      this.responsiveManager.setup();
    }
  }

  /** Reacts to a container size change; charts with a fixed aspect override this */
  protected handleContainerResize(width: number, height: number): void {
    this.resize(Math.round(width), Math.round(height));
  }

  /**
   * Resizes the chart. Sizes that are omitted or cannot be drawn keep the current value;
   * an unchanged size does nothing.
   */
  resize(width = 0, height = 0): void {
    const { options } = this;
    const drawable = (size: number) => size > 0 && size < Infinity;
    const size = {
      width: drawable(width) ? width : (options.width ?? this.defaults.width),
      height: drawable(height) ? height : (options.height ?? this.defaults.height),
    };
    if (!this.svg || (size.width === options.width && size.height === options.height)) {
      return;
    }
    Object.assign(options, size);
    this.updateSVGDimensions(size.width, size.height);
    this.render();
    this.emit('resize', { type: 'resize', target: null, data: size });
  }

  // ==========================================================================
  // Resource Cleanup
  // ==========================================================================

  /**
   * Destroys the chart and cleans up all resources: animation frames, observers,
   * tooltip, its own DOM nodes and event handlers. Safe to call twice.
   */
  destroy(): void {
    for (const frame of [this.animationFrame, this.queuedFrame]) {
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    }
    this.animationFrame = this.queuedFrame = null;
    this.frameQueue = [];
    this.dropLiveText();
    this.leaveActiveItem();

    this.responsiveManager?.destroy();
    this.responsiveManager = null;
    this.tooltipManager?.destroy();
    this.tooltipManager = null;

    this.svg?.remove();
    this.dataTable?.remove();
    if (charts.get(this.container) === this) {
      charts.delete(this.container);
    }

    this.svg = this.defs = this.chartArea = this.dataTable = null;
    this.resetItems();
    this.eventHandlers.clear();
  }

  // ==========================================================================
  // Utility Methods
  // ==========================================================================

  /** CSS class prefix (BEM block) */
  protected classPrefix(): string {
    return this.options.classPrefix ?? 'cyber-chart';
  }

  /**
   * Gets the chart padding from options, with defaults
   */
  protected getPadding(): ChartPadding {
    return { ...DEFAULT_PADDING, ...definedOptions(this.options.padding ?? {}) };
  }

  /**
   * Updates the SVG size and viewBox
   */
  protected updateSVGDimensions(width: number, height: number): void {
    if (this.svg) {
      setAttributes(this.svg, { width, height, viewBox: `0 0 ${width} ${height}` });
    }
  }

  // ==========================================================================
  // Abstract Methods
  // ==========================================================================

  /**
   * Renders the chart.
   * Must be implemented by each chart type to draw their specific visualization.
   */
  abstract render(): void;

  /**
   * Updates the chart with new data.
   * Must be implemented by each chart type to handle their specific data format.
   */
  abstract update(data: TData): void;

  /**
   * Fills `this.defs` with the chart's filters, gradients and patterns.
   * Called on init and whenever options change.
   */
  protected abstract createDefinitions(): void;
}

export default BaseChart;
