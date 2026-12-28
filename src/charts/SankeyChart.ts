/**
 * CyberCore Charts - Sankey Chart
 * Flows between nodes, as ribbons whose thickness is their value
 */

import { counted } from '../utils/a11y';
import { fitLabel, formatNumber, textWidth } from '../utils/format';
import { clamp, getEasing, lerp, round } from '../utils/math';
import {
  createGroup,
  createLinearGradient,
  createOverlay,
  createPath,
  createSVGElement,
  createText,
  setAttributes,
} from '../utils/svg';
import { prefersHighContrast, safeColor, seriesColor, themeColor, uiColors } from '../utils/theme';
import { coloredContent } from '../utils/Tooltip';

import { BaseChart } from './BaseChart';
import { HIDDEN, playEntry, SHOWN } from './motion';
import { mergeOptions } from './options';
import { LABEL_GAP, labelHeight, NAME_SIZE, placeLabels, VALUE_SIZE } from './sankey-labels';
import { linePath, nodePath, placeFlow, planFlow, ribbonPath } from './sankey-layout';
import { isPresent } from './series';

import type { ChartItem } from './BaseChart';
import type {
  SankeyChartOptions,
  SankeyData,
  SankeyLink,
  SankeyLinkEvent,
  SankeyNode,
  SankeyNodeEvent,
} from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { LabelWidths } from './sankey-labels';
import type { Area, PlacedFlow } from './sankey-layout';
import type { UndefaultedOptionKeys } from './series';

// ============================================================================
// Types and Defaults
// ============================================================================

/** Styles by the names CSS gives them */
type Look = Record<string, string>;

type SankeyDefaults = Required<
  Omit<SankeyChartOptions, 'data' | 'formatValue' | UndefaultedOptionKeys>
>;
type ResolvedSankeyOptions = SankeyDefaults & SankeyChartOptions;

interface FlowNode {
  id: string;
  /** Of the data, or made for an id that only links name */
  node: SankeyNode;
  label: string;
  color: string;
  incoming: number;
  outgoing: number;
  /** Its links, by index */
  into: number[];
  from: number[];
}

interface FlowLink {
  key: string;
  /** The nodes it joins, as text */
  pair: string;
  link: SankeyLink;
  source: number;
  target: number;
  value: number;
  /** Colour in the tooltip */
  color: string;
  /** Fill: that colour, or a gradient */
  paint: string;
}

/** When something moves, in milliseconds of `performance.now()` */
type Span = readonly [start: number, end: number];

/** A drawn node, link or name, or the layer of lights: what the next render goes on from */
interface Mark {
  /** The same for the same node or link after an update */
  key: string;
  element: SVGElement;
  /** Where it is now, also on the way to another place */
  place: number[];
  draw: (place: number[]) => void;
  /** Opacity of its fill and of its edges at rest */
  rest: Shade;
  /** Name and value of a node, lights of a link */
  extra?: SVGGElement;
  /** Column that a name comes in with */
  column?: number;
  /** Its entry animation: the look it ends with, and when */
  entry?: { to: Look; span: Span };
}

/** A mark of the previous render, and how it looked if its entry had not ended */
type Left = Mark & { look?: Look };

/** What a node or a link says about itself */
interface MarkText<TData> {
  name: string;
  /** For screen readers */
  label: string;
  content: () => HTMLElement;
  value: number;
  meta?: Record<string, unknown>;
  /** Payload of its events */
  data: TData;
  highlight: () => void;
}

/** Name and value of a node, on the page but without a place */
interface NodeLabel {
  group: SVGGElement;
  name: SVGTextElement;
  value?: SVGTextElement;
  widths: LabelWidths;
}

const DEFAULT_OPTIONS: SankeyDefaults = {
  width: 400,
  height: 300,
  padding: { top: 12, right: 12, bottom: 12, left: 12 },
  theme: 'accent',
  animate: true,
  animation: { enabled: true, duration: 700, easing: 'easeOutCubic', delay: 0, stagger: 120 },
  tooltip: { enabled: true, followCursor: false },
  glow: true,
  scanlines: false,
  classPrefix: 'cyber-chart',
  responsive: false,
  dataTable: true,
  keyboard: true,
  orientation: 'horizontal',
  align: 'justify',
  nodeWidth: 12,
  nodePadding: 16,
  iterations: 24,
  linkColor: 'gradient',
  showLabels: true,
  showValues: true,
  labelPosition: 'auto',
  animateFlow: false,
};

/** Opacity of a mark's fill and of its edges */
type Shade = readonly [fill: number, edges: number];

const NODE_REST: Shade = [1, 1];
const NODE_DIMMED: Shade = [0.25, 1];
const LINK_REST: Shade = [0.38, 0.7];
const LINK_HIGH_CONTRAST: Shade = [0.38, 1];
const LINK_ACTIVE: Shade = [0.72, 1];
const LINK_DIMMED: Shade = [0.08, 0.12];
/** Thinner links are drawn without edges, but brighter, and get an invisible one for the pointer */
const THIN = 6;
const THIN_REST: Shade = [0.55, 1];

/** Light on the links: dashes that grow into the head of a comet, and its pixels per second */
const LIGHT_DASHES = [1, 6, 2, 5, 4, 4, 14, 84];
const LIGHT_PERIOD = 120;
const LIGHT_SPEED = 64;
/** A row of lights for this many pixels of thickness, so a larger flow carries more of them */
const LIGHT_ROW = 26;
const MAX_ROWS = 5;
/** The browser paints every one again on each frame: only the largest links have any */
const MAX_LIGHTS = 150;

/** Whether a link is drawn; sums of values beyond these limits are no numbers any more */
function hasSize(link: SankeyLink | null | undefined): link is SankeyLink {
  return (
    isPresent(link) &&
    isPresent(link.source) &&
    isPresent(link.target) &&
    typeof link.value === 'number' &&
    link.value > 1e-300 &&
    link.value < 1e300
  );
}

/** What passes through a node: as much as enters it or leaves it, whichever is more */
function throughput({ incoming, outgoing }: FlowNode): number {
  return Math.max(incoming, outgoing);
}

/** Width of a text on the page, or an estimate where there is no layout */
function measure(text: SVGTextElement, fontSize: number): number {
  const measured =
    typeof text.getComputedTextLength === 'function' ? text.getComputedTextLength() : 0;
  return measured || textWidth(text.textContent ?? '', fontSize);
}

// ============================================================================
// SankeyChart Class
// ============================================================================

export class SankeyChart extends BaseChart<ResolvedSankeyOptions, SankeyLink[] | SankeyData> {
  private nodes: FlowNode[] = [];
  private links: FlowLink[] = [];
  /** Columns and order of the nodes, for the current data */
  private plan = planFlow(0, [], 'justify', 0);
  /** What is drawn for each node and link, by index, and all of it with the names and lights */
  private nodeMarks: Mark[] = [];
  private linkMarks: Mark[] = [];
  private marks: Mark[] = [];
  /** The link that each wider shape under the thin ones stands for */
  private linkOf = new WeakMap<EventTarget, SVGElement>();
  /** Every row of lights, with its place in the pattern */
  private rows: Array<{ element: SVGElement; phase: number }> = [];
  /** Milliseconds that the lights have been moving */
  private lightTime = 0;
  /** Whether the flow has run in where somebody could see it: from then on new data moves it */
  private shown = false;
  private hasNewData = false;
  /** Draws the marks on their way to a new place, 1 being the end, and when they move */
  private transition: ((progress: number) => void) | null = null;
  private moving: Span = [0, 0];
  /** End of the last animation that has one */
  private motionEnd = 0;

  constructor(container: HTMLElement | string, options: SankeyChartOptions) {
    super(container, mergeOptions(DEFAULT_OPTIONS, options), { width: 400, height: 300 });
    this.applyDimensions();
    this.readData();
    const prefix = this.options.classPrefix;
    this.createRoot(`${prefix} ${prefix}--sankey`, this.options.width, this.options.height);
    this.createDefinitions();
    this.render();
    this.syncResponsive();
  }

  // ==========================================================================
  // Options and Data
  // ==========================================================================

  private applyDimensions(): void {
    const { width, height } = this.options;
    Object.assign(this.options, this.validateDimensions(width, height, 'SankeyChart'));
  }

  /** Keeps the links that have a size and the nodes they join. Colours go by position in the data */
  private readData(): void {
    const { data, theme, linkColor, align, iterations } = this.options;
    const { nodes, links }: Partial<SankeyData> = Array.isArray(data)
      ? { links: data }
      : (data ?? {});
    const byId = new Map<string, FlowNode>();
    const read = (node: SankeyNode): FlowNode => {
      const id = String(node.id);
      let known = byId.get(id);
      if (!known) {
        const paint = node.theme ? themeColor(node.theme) : seriesColor(byId.size, theme);
        known = {
          id,
          node,
          label: String(node.label ?? id),
          color: node.color ? safeColor(node.color, paint) : paint,
          incoming: 0,
          outgoing: 0,
          into: [],
          from: [],
        };
        byId.set(id, known);
      }
      return known;
    };
    (nodes ?? []).filter((node) => isPresent(node?.id)).forEach(read);
    const drawn = (links ?? []).filter(hasSize).map((link, index) => {
      const [source, target] = [read({ id: link.source }), read({ id: link.target })];
      source.outgoing += link.value;
      source.from.push(index);
      target.incoming += link.value;
      target.into.push(index);
      return { link, source, target };
    });
    this.nodes = [...byId.values()].filter((node) => throughput(node) > 0);

    const indexOf = new Map(this.nodes.map((node, index) => [node, index]));
    // Of several links between two nodes, one with the value it had keeps its key in another order
    const before = new Map(
      [...this.links].reverse().map(({ pair, value, key }) => [pair + value, key])
    );
    const pairs = drawn.map(({ source, target }) => JSON.stringify([source.id, target.id]));
    const kept = drawn.map(({ link }, index) => {
      const key = before.get(pairs[index] + link.value);
      before.delete(pairs[index] + link.value);
      return key;
    });
    const taken = new Set(kept);
    const copies = new Map<string, number>();
    this.links = drawn.map(({ link, source, target }, index) => {
      const pair = pairs[index];
      let key = kept[index];
      for (let copy = copies.get(pair) ?? 0; !key; copy++) {
        copies.set(pair, copy + 1);
        key = taken.has(`${pair}${copy}`) ? undefined : `${pair}${copy}`;
      }
      const inherited = linkColor === 'target' ? target.color : source.color;
      const paint = link.theme ? themeColor(link.theme) : inherited;
      const color = link.color ? safeColor(link.color, paint) : paint;
      return {
        key,
        pair,
        link,
        source: indexOf.get(source) ?? 0,
        target: indexOf.get(target) ?? 0,
        value: link.value,
        color,
        paint: color,
      };
    });
    this.plan = planFlow(this.nodes.length, this.links, align, iterations);
  }

  private formatValue(value: number): string {
    return this.options.formatValue?.(value) ?? formatNumber(value, this.options.locale);
  }

  // ==========================================================================
  // Rendering
  // ==========================================================================

  /** One gradient per pair of colours: it spans the box of each ribbon that uses it */
  protected createDefinitions(): void {
    this.addEffectDefinitions(this.options.glow, this.scanlinesEnabled());
    if (this.options.linkColor !== 'gradient') {
      return;
    }
    const direction = this.options.orientation === 'vertical' ? {} : { x2: '100%', y2: '0%' };
    const names = new Map<string, string>();
    this.links.forEach((flow, index) => {
      const ends = [this.nodes[flow.source].color, this.nodes[flow.target].color];
      if (flow.link.color || flow.link.theme || ends[0] === ends[1]) {
        return;
      }
      if (this.plan.laneOf.has(index)) {
        ends.reverse();
      }
      const pair = ends.join('|');
      let name = names.get(pair);
      if (!name) {
        name = `link-${names.size}`;
        names.set(pair, name);
        const [from, to] = ends;
        // Two neon hues mix to grey, so each keeps its end of the ribbon
        const stops = [
          { offset: '15%', color: from },
          { offset: '85%', color: to },
        ];
        this.defs?.appendChild(createLinearGradient(this.ref(name), stops, direction));
      }
      flow.paint = this.url(name);
    });
  }

  render(): void {
    if (!this.svg) {
      return;
    }
    const now = performance.now();
    const enters = this.takeEntryAnimation();
    // Other options may change on the way, as a formatter does in every render of React
    const goesOn = now < this.motionEnd && this.shouldAnimate();
    const moves = this.shown && (this.hasNewData || !enters);
    this.hasNewData = false;
    const before = enters || goesOn ? (moves ? this.remember(now) : []) : null;
    if (enters) {
      this.moving = this.spanFrom(now);
    }
    this.stopLoop();
    this.resetItems();
    this.chartArea?.remove();
    this.chartArea = createGroup(`${this.options.classPrefix}__area`);
    this.svg.appendChild(this.chartArea);

    this.nodeMarks = [];
    this.linkMarks = [];
    this.marks = [];
    this.rows = [];
    if (this.links.length > 0) {
      this.drawFlow(before, now);
    }
    if (this.scanlinesEnabled()) {
      this.chartArea.appendChild(this.createScanlinesOverlay());
    }
    this.updateAccessibility('Sankey chart', this.summary());
  }

  /** @param before - Marks to move from, or none to let the flow in; null draws the end state */
  private drawFlow(before: Left[] | null, now: number): void {
    const { width, height, classPrefix: prefix, orientation } = this.options;
    const vertical = orientation === 'vertical';
    const hits = createGroup(`${prefix}__hits`);
    // As a press on the link itself does
    hits.addEventListener('mousedown', (event) => {
      event.preventDefault();
      this.linkOf.get(event.target as Element)?.focus({ preventScroll: true });
    });
    const links = createGroup(`${prefix}__links`);
    const lights = createOverlay(`${prefix}__lights`);
    const nodes = createGroup(`${prefix}__nodes`);
    const labels = createOverlay(`${prefix}__labels`);
    this.chartArea?.append(hits, links, lights, nodes, labels);

    const { top, right, bottom, left } = this.getPadding();
    const [long, wide] = vertical ? [height, width] : [width, height];
    const [start, end, near, far] = vertical
      ? [top, bottom, left, right]
      : [left, right, top, bottom];
    const plot: Area = {
      along: start,
      across: near,
      length: Math.max(0, long - start - end),
      breadth: Math.max(0, wide - near - far),
    };
    const texts = this.options.showLabels ? this.createLabels(labels) : [];
    const outside = this.outsideRoom(texts, plot.length);
    const flow = placeFlow(this.links, this.plan, {
      ...plot,
      along: start + outside[0],
      length: Math.max(0, plot.length - outside[0] - outside[1]),
      nodeWidth: Math.max(0, this.options.nodeWidth) || 0,
      // Sums of gaps stay finite
      nodePadding: clamp(this.options.nodePadding, 0, Number.MAX_SAFE_INTEGER) || 0,
    });

    const draw = (
      group: SVGGElement,
      name: string,
      fill: string,
      { key, place, rest }: Pick<Mark, 'key' | 'place' | 'rest'>,
      path: (place: number[]) => string
    ): Mark => {
      const element = createPath(path(place), {
        stroke: 'none',
        fill,
        className: `${prefix}__${name}`,
      });
      // The ring that the chart draws follows the shape; an outline would frame its box
      element.style.outline = 'none';
      group.appendChild(element);
      return { key, place, rest, element, draw: (at) => element.setAttribute('d', path(at)) };
    };
    const linkRest = prefersHighContrast(this.container) ? LINK_HIGH_CONTRAST : LINK_REST;
    this.linkMarks = this.links.map(({ key, paint }, index) => {
      const place = flow.links[index];
      const thin = place[0] < THIN;
      const rest = thin ? THIN_REST : linkRest;
      const mark = draw(links, 'link', paint, { key, place, rest }, (at) =>
        ribbonPath(at, vertical)
      );
      setAttributes(mark.element, {
        stroke: thin ? 'none' : paint,
        'stroke-width': 1,
        'pointer-events': thin ? 'fill' : 'all',
      });
      return thin ? this.widen(mark, hits) : mark;
    });
    this.nodeMarks = this.nodes.map(({ id, color }, index) =>
      draw(
        nodes,
        'node',
        color,
        { key: `node ${id}`, place: flow.nodes[index], rest: NODE_REST },
        (at) => nodePath(at, flow.nodeWidth, vertical)
      )
    );
    this.marks = [...this.nodeMarks, ...this.linkMarks];
    this.applyGlow(nodes);
    this.placeLabels(texts, flow, plot, outside);
    if (this.options.animateFlow && this.shouldAnimate()) {
      this.drawLights(lights);
    } else {
      lights.remove();
    }
    this.highlight(null);
    this.addItems(flow);
    if (before) {
      this.enter(before, now);
    }
    this.startLoop(lights);
  }

  /** Gives a thin link more room for the pointer, under all links: one that is drawn there wins */
  private widen(mark: Mark, hits: SVGGElement): Mark {
    const { element, place, draw } = mark;
    const hit = hits.appendChild(createSVGElement('path', { fill: 'none' }));
    setAttributes(hit, { 'stroke-width': round(THIN - place[0], 2), 'pointer-events': 'all' });
    this.linkOf.set(hit, element);
    const follow = (at: number[]) => {
      draw(at);
      hit.setAttribute('d', element.getAttribute('d') ?? '');
    };
    follow(place);
    return { ...mark, draw: follow };
  }

  /** Nodes from the first column to the last, each followed by the links that leave it */
  private addItems({ nodes, links }: PlacedFlow): void {
    const order = [...nodes.keys()].sort(
      (a, b) => nodes[a][0] - nodes[b][0] || nodes[a][1] - nodes[b][1]
    );
    for (const node of order) {
      this.addNodeItem(node);
      [...this.nodes[node].from]
        .sort((a, b) => links[a][2] - links[b][2])
        .forEach((link) => this.addLinkItem(link));
    }
  }

  // ==========================================================================
  // Labels
  // ==========================================================================

  /** Writes the labels before they have a place: the browser only measures what is on the page */
  private createLabels(labels: SVGGElement): NodeLabel[] {
    const { classPrefix: prefix, showValues } = this.options;
    // Text over the flow stays legible on any colour
    setAttributes(labels, {
      stroke: uiColors.background,
      'stroke-width': 3,
      'stroke-opacity': 0.7,
      'stroke-linejoin': 'round',
      'paint-order': 'stroke',
    });
    const texts = this.nodes.map((node) => {
      const group = labels.appendChild(createGroup());
      const write = (name: string, text: string, fontSize: number, fill: string) =>
        group.appendChild(
          createText(0, 0, text, { fill, fontSize, className: `${prefix}__${name}` })
        );
      const name = write('node-label', node.label, NAME_SIZE, uiColors.tooltipText);
      name.setAttribute('font-weight', '600');
      const value = this.formatValue(throughput(node));
      return {
        group,
        name,
        value: showValues ? write('node-value', value, VALUE_SIZE, uiColors.text) : undefined,
      };
    });
    // Measured after the last one is written, so the browser lays them out once
    return texts.map(({ group, name, value }) => ({
      group,
      name,
      value,
      widths: { name: measure(name, NAME_SIZE), value: value ? measure(value, VALUE_SIZE) : 0 },
    }));
  }

  /** Room beside the flow for the labels of the first and the last column; 0 puts them over it */
  private outsideRoom(texts: NodeLabel[], length: number): [first: number, last: number] {
    const { labelPosition, orientation, showValues } = this.options;
    const { columnOf, columns } = this.plan;
    const last = columns.length - 1;
    if (texts.length === 0 || labelPosition === 'inside' || last === 0) {
      return [0, 0];
    }
    const [first, end] = [0, last].map(
      (column) =>
        LABEL_GAP +
        (orientation === 'vertical'
          ? labelHeight(showValues)
          : texts.reduce(
              (room, { widths }, node) =>
                columnOf[node] === column ? Math.max(room, widths.name, widths.value) : room,
              0
            ))
    );
    if (labelPosition === 'auto' && first + end > length / 4) {
      return [0, 0];
    }
    return [Math.min(first, length / 4), Math.min(end, length / 4)];
  }

  /**
   * The outer columns choose first, as their labels only fit on one side, and large nodes before
   * small ones. A label without a free place goes: the tooltip still has it.
   */
  private placeLabels(
    texts: NodeLabel[],
    flow: PlacedFlow,
    plot: Area,
    outside: [first: number, last: number]
  ): void {
    const vertical = this.options.orientation === 'vertical';
    const { columnOf, columns } = this.plan;
    const isInner = (node: number) =>
      Number(columnOf[node] > 0 && columnOf[node] < columns.length - 1);
    const spots = placeLabels(
      [...texts.keys()].sort(
        (a, b) => isInner(a) - isInner(b) || throughput(this.nodes[b]) - throughput(this.nodes[a])
      ),
      texts.map(({ widths }) => widths),
      flow,
      { columnOf, plot, vertical, outside }
    );
    texts.forEach(({ group, name, value, widths }, index) => {
      this.nodeMarks[index].extra = group;
      const spot = spots[index];
      if (!spot) {
        group.replaceChildren();
        return;
      }
      const { box, side, nameWidth, hasValue } = spot;
      if (nameWidth < widths.name) {
        const { label } = this.nodes[index];
        // Estimated widths differ from measured ones by the same factor for a part of the name
        const room = (nameWidth * textWidth(label, NAME_SIZE)) / widths.name;
        name.textContent = fitLabel(label, room, NAME_SIZE);
      }
      const [x, y, lineWidth, height] = vertical
        ? [box.across, box.along, box.breadth, box.length]
        : [box.along, box.across, box.length, box.breadth];
      const share = vertical ? 0.5 : side > 0 ? 0 : 1;
      const anchor = ['start', 'middle', 'end'][share * 2];
      setAttributes(name, { y: NAME_SIZE / 2, 'text-anchor': anchor });
      if (hasValue && value) {
        setAttributes(value, { y: height - VALUE_SIZE / 2, 'text-anchor': anchor });
      } else {
        value?.remove();
      }
      const mark: Mark = {
        key: `name ${this.nodes[index].id}`,
        element: group,
        place: [x + lineWidth * share, y],
        draw: (at) => {
          const [left, top] = at.map((n) => round(n, 2));
          group.setAttribute('transform', `translate(${left} ${top})`);
        },
        rest: NODE_REST,
        column: columnOf[index],
      };
      mark.draw(mark.place);
      this.marks.push(mark);
    });
  }

  // ==========================================================================
  // Motion
  // ==========================================================================

  private enterNewData(): void {
    this.requestEntryAnimation();
    this.hasNewData = true;
  }

  /** Time of an animation that starts now, or after a delay instead of the one in the options */
  private spanFrom(now: number, delay = this.options.animation.delay ?? 0): Span {
    const end = now + delay + (this.options.animation.duration ?? 0);
    this.motionEnd = Math.max(this.motionEnd, end);
    return [now + delay, end];
  }

  /** The marks before they are drawn anew, with the look of those that are still coming in */
  private remember(now: number): Left[] {
    return this.marks.map((mark) => {
      const { entry, element } = mark;
      if (!entry || now >= entry.span[1]) {
        return mark;
      }
      const style = getComputedStyle(element);
      const look = Object.keys(entry.to).map((name) => [name, style[name as 'opacity']]);
      return { ...mark, look: Object.fromEntries(look) as Look };
    });
  }

  private playIn(mark: Mark, from: Look, to: Look, span: Span, now: number): void {
    const [start, end] = span;
    mark.entry = { to, span };
    playEntry(
      mark.element,
      from,
      to,
      { ...this.options.animation, duration: Math.round(end - Math.max(now, start)) },
      Math.max(0, Math.round(start - now)),
      (run) => this.nextFrame(run)
    );
  }

  /**
   * The flow runs in column by column at first, and at the first size of a responsive chart. After
   * that, marks that were there before go on from where they are, and the others fade in.
   */
  private enter(before: Left[], now: number): void {
    if (before.length === 0) {
      this.growMarks(now);
      return;
    }
    const left = new Map(before.map((mark) => [mark.key, mark]));
    const moves: Array<(progress: number) => void> = [];
    for (const mark of this.marks) {
      const old = left.get(mark.key);
      const { place, element } = mark;
      // A link that takes another way has another number of stops
      if (old?.place.length !== place.length) {
        this.playIn(mark, HIDDEN, SHOWN, this.spanFrom(now), now);
        continue;
      }
      if (old.look && old.entry) {
        element.style.transformBox = old.element.style.transformBox;
        element.style.transformOrigin = old.element.style.transformOrigin;
        this.playIn(mark, old.look, old.entry.to, old.entry.span, now);
      }
      const from = old.place;
      if (from.some((value, i) => value !== place[i])) {
        moves.push((progress) => {
          mark.place = place.map((end, i) => lerp(from[i], end, progress));
          mark.draw(mark.place);
        });
      }
    }
    if (moves.length > 0 && now < this.moving[1]) {
      this.moving = [Math.max(now, this.moving[0]), this.moving[1]];
      this.transition = (progress) => moves.forEach((move) => move(progress));
      this.transition(0);
    }
  }

  private growMarks(now: number): void {
    const vertical = this.options.orientation === 'vertical';
    const { columnOf, laneOf, columns } = this.plan;
    const spanOf = (column: number) =>
      this.spanFrom(now, this.staggerDelay(column, columns.length));
    const grow = (mark: Mark, axis: string, origin: string, column: number) => {
      mark.element.style.transformBox = 'fill-box';
      mark.element.style.transformOrigin = origin;
      const from = { ...HIDDEN, transform: `scale${axis}(0)` };
      this.playIn(mark, from, { ...SHOWN, transform: `scale${axis}(1)` }, spanOf(column), now);
    };
    this.nextFrame(() => (this.shown = true));
    this.nodeMarks.forEach((mark, node) =>
      grow(mark, vertical ? 'X' : 'Y', 'center', columnOf[node])
    );
    this.linkMarks.forEach((mark, index) => {
      if (!laneOf.has(index)) {
        const column = columnOf[this.links[index].source];
        grow(mark, vertical ? 'Y' : 'X', vertical ? 'center top' : 'left center', column);
      }
    });
    // Names come with their node; ways back and lights when everything else is there
    for (const mark of this.marks.filter(({ entry }) => !entry)) {
      this.playIn(mark, HIDDEN, SHOWN, spanOf(mark.column ?? columns.length), now);
    }
  }

  /** Rows of light along the largest links. They move with their link */
  private drawLights(layer: SVGGElement): void {
    const { classPrefix: prefix, orientation } = this.options;
    setAttributes(layer, {
      fill: 'none',
      stroke: uiColors.tooltipText,
      'stroke-width': 1.5,
      'stroke-dasharray': LIGHT_DASHES.join(' '),
      'stroke-linecap': 'round',
      'stroke-opacity': 0.75,
    });
    const bySize = this.linkMarks
      .map((mark, index) => ({ mark, index, draw: mark.draw, size: mark.place[0] }))
      .sort((a, b) => b.size - a.size);
    for (const { mark, index, draw, size } of bySize) {
      const count = clamp(Math.round(size / LIGHT_ROW), 1, MAX_ROWS);
      if (this.rows.length + count > MAX_LIGHTS) {
        break;
      }
      const group = layer.appendChild(createGroup(`${prefix}__light`));
      const rows = Array.from({ length: count }, (_, row) => {
        const element = group.appendChild(createSVGElement('path'));
        // Each row starts elsewhere in the pattern, by the golden ratio, so no two run side by
        // side. By link, not by size: the lights of a link go on when its value changes
        const phase = (index * MAX_ROWS + row) * LIGHT_PERIOD * 0.618;
        this.rows.push({ element, phase });
        return element;
      });
      mark.extra = group;
      mark.draw = (place) => {
        draw(place);
        rows.forEach((row, i) =>
          row.setAttribute('d', linePath(place, (i + 0.5) / count, orientation === 'vertical'))
        );
      };
      mark.draw(mark.place);
    }
    this.marks.push({ key: 'lights', element: layer, place: [], draw: () => {}, rest: NODE_REST });
    this.moveLights();
  }

  private moveLights(): void {
    for (const { element, phase } of this.rows) {
      const shift = ((this.lightTime / 1000) * LIGHT_SPEED + phase) % LIGHT_PERIOD;
      element.setAttribute('stroke-dashoffset', String(round(LIGHT_PERIOD - shift, 1)));
    }
  }

  /** Runs the transition to its end, and the lights until motion is no longer wanted */
  private startLoop(lights: SVGGElement): void {
    if (!this.transition && this.rows.length === 0) {
      return;
    }
    const ease = getEasing(this.options.animation.easing ?? 'linear');
    let last = performance.now();
    const step = (now: number) => {
      if (this.transition) {
        const [start, end] = this.moving;
        // The frame may have started before the call, and there may be no duration to divide by
        const goes = end > start && this.shouldAnimate();
        const progress = goes ? clamp((now - start) / (end - start), 0, 1) : 1;
        this.transition(ease(progress));
        this.transition = progress < 1 ? this.transition : null;
      }
      if (this.rows.length > 0 && !this.shouldAnimate()) {
        lights.remove();
        this.rows = [];
      }
      // Whoever reads the chart can stop what moves without end
      if (this.rows.length > 0 && !this.svg?.matches(':hover, :focus-within')) {
        this.lightTime += Math.max(0, now - last);
        this.moveLights();
      }
      last = Math.max(last, now);
      const goesOn = this.transition !== null || this.rows.length > 0;
      this.animationFrame = goesOn ? requestAnimationFrame(step) : null;
    };
    this.animationFrame = requestAnimationFrame(step);
  }

  private stopLoop(): void {
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
    this.transition = null;
  }

  /** @internal */
  protected override settle(): void {
    super.settle();
    this.transition?.(1);
    this.transition = null;
  }

  // ==========================================================================
  // Interaction
  // ==========================================================================

  /** Links that lead to a node, or away from it, over any number of nodes. Ways back do not count */
  private trace(start: number, end: 'source' | 'target'): number[] {
    const found = new Set<number>();
    const queue = [start];
    const seen = new Set(queue);
    for (const node of queue) {
      const { from, into } = this.nodes[node];
      for (const link of end === 'target' ? from : into) {
        const next = this.links[link][end];
        if (!this.plan.laneOf.has(link)) {
          found.add(link);
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
    }
    return [...found];
  }

  /** Lights up some links with the nodes at their ends and dims the rest, or puts all at rest */
  private highlight(active: number[] | null, node = -1): void {
    const links = new Set(active);
    const nodes = new Set([node]);
    links.forEach((link) => nodes.add(this.links[link].source).add(this.links[link].target));
    const shade = ({ element, extra }: Mark, [fill, edges]: Shade, visible: number) => {
      setAttributes(element, { 'fill-opacity': fill, 'stroke-opacity': edges });
      // Not on the group itself, whose opacity belongs to the entry animation
      for (const child of extra?.children ?? []) {
        child.setAttribute('opacity', String(visible));
      }
    };
    this.linkMarks.forEach((mark, link) => {
      const lit = !active || links.has(link);
      shade(mark, active ? (lit ? LINK_ACTIVE : LINK_DIMMED) : mark.rest, Number(lit));
    });
    this.nodeMarks.forEach((mark, index) => {
      const shown = !active || nodes.has(index) ? mark.rest : NODE_DIMMED;
      shade(mark, shown, shown[0]);
    });
  }

  private addNodeItem(index: number): void {
    const { node, label, color, incoming, outgoing, from, into } = this.nodes[index];
    const sides = [
      incoming > 0 ? `${this.formatValue(incoming)} in from ${into.length}` : '',
      outgoing > 0 ? `${this.formatValue(outgoing)} out to ${from.length}` : '',
    ].filter(Boolean);
    const value = throughput(this.nodes[index]);
    this.addMark<SankeyNodeEvent>('point', this.nodeMarks[index], {
      name: label,
      label: `${label}: ${sides.join(', ')}`,
      content: () => coloredContent(color, label, this.formatValue(value), sides.join(' · ')),
      value,
      meta: node.meta,
      data: { node, incoming, outgoing },
      highlight: () => {
        const back = [...from, ...into].filter((link) => this.plan.laneOf.has(link));
        const path = [...this.trace(index, 'source'), ...this.trace(index, 'target'), ...back];
        this.highlight(path, index);
      },
    });
  }

  private addLinkItem(index: number): void {
    const { link, source, target, value, color } = this.links[index];
    const [tail, head] = [this.nodes[source], this.nodes[target]];
    const text = this.formatValue(value);
    const part = formatNumber(round((value / tail.outgoing) * 100, 1), this.options.locale);
    const share = `${part}% of ${tail.label}`;
    const name = `${tail.label} → ${head.label}`;
    this.addMark<SankeyLinkEvent>('segment', this.linkMarks[index], {
      name,
      label: `${tail.label} to ${head.label}: ${text}, ${share}`,
      content: () => coloredContent(color, name, text, share),
      value,
      meta: link.meta,
      data: { link, source: tail.node, target: head.node },
      highlight: () => {
        const path = this.plan.laneOf.has(index)
          ? []
          : [...this.trace(source, 'source'), ...this.trace(target, 'target')];
        this.highlight([index, ...path]);
        this.applyGlow(this.linkMarks[index].element);
      },
    });
  }

  /** @internal */
  protected override itemFor(target: EventTarget | null): ChartItem | null {
    return super.itemFor((target && this.linkOf.get(target)) ?? target);
  }

  /** Registers a node as a point of the flow, or a link as a segment */
  private addMark<TData>(kind: 'point' | 'segment', drawn: Mark, mark: MarkText<TData>) {
    const { key, element } = drawn;
    const { name, value, meta, data } = mark;
    const send = (type: `${typeof kind}${'Hover' | 'Click'}`, originalEvent?: MouseEvent) =>
      this.emit<TData>(type, { type, target: element, data, originalEvent });
    this.addItem({
      element,
      key,
      label: mark.label,
      enter: (event) => {
        mark.highlight();
        send(`${kind}Hover`, event);
        const { formatter } = this.options.tooltip;
        this.showTooltip(
          formatter ? formatter({ x: name, y: value, label: name, meta }) : mark.content(),
          element,
          event
        );
      },
      leave: () => {
        this.highlight(null);
        element.removeAttribute('filter');
        this.hideTooltip();
      },
      activate: (event) => send(`${kind}Click`, event),
    });
  }

  // ==========================================================================
  // Accessibility
  // ==========================================================================

  private summary(): string {
    if (this.links.length === 0) {
      return 'No data';
    }
    const { nodes, links } = this;
    const largest = links.reduce((best, flow) => (flow.value > best.value ? flow : best));
    const [source, target] = [nodes[largest.source].label, nodes[largest.target].label];
    return (
      `${counted(links.length, 'link')} between ${counted(nodes.length, 'node')}. ` +
      `Largest: ${source} to ${target} (${this.formatValue(largest.value)}).`
    );
  }

  protected override getTableData(): ChartDataTable {
    return {
      caption: this.options.ariaLabel || 'Sankey chart',
      headers: ['Source', 'Target', 'Value'],
      rows: this.links.map(({ source, target, value }) => [
        this.nodes[source].label,
        this.nodes[target].label,
        this.formatValue(value),
      ]),
    };
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Update the chart with new data. Nodes and links that stay move to their new place.
   * @param data - New links, or nodes and links
   */
  update(data: SankeyLink[] | SankeyData): void {
    this.options.data = data;
    this.readData();
    this.rebuildDefinitions();
    this.enterNewData();
    this.render();
  }

  /**
   * Update chart configuration options. Data, layout, colours, size and effects may all change.
   * @param options - Partial options object to merge with existing options
   */
  setOptions(options: Partial<SankeyChartOptions>): void {
    this.options = mergeOptions(DEFAULT_OPTIONS, { ...this.options, ...options });
    if (!this.svg) {
      return;
    }
    this.applyDimensions();
    if (options.data) {
      this.enterNewData();
    }
    this.readData();
    this.refresh();
  }

  /**
   * Destroy the chart instance and clean up all resources
   */
  override destroy(): void {
    super.destroy();
    this.transition = null;
    this.nodes = [];
    this.links = [];
    this.plan = planFlow(0, [], 'justify', 0);
    this.nodeMarks = [];
    this.linkMarks = [];
    this.marks = [];
    this.rows = [];
  }
}

export default SankeyChart;
