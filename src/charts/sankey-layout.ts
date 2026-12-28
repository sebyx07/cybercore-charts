/**
 * CyberCore Charts - Sankey Layout
 * Puts the nodes of a flow in columns and routes the links between them. Numbers only: `along`
 * runs with the flow and `across` is the other axis, so one layout serves both orientations.
 *
 * A link that skips columns gets a lane in each of them, so it passes between nodes instead of
 * behind them. The work has two parts, for S strands (the parts of links between neighbouring
 * columns). `planFlow` finds the order of the nodes, once per data set: a pass costs O(S log S), to
 * sort and to count crossings in a Fenwick tree, and MAX_WORK bounds the passes of a large graph.
 * `placeFlow` runs on every resize: a fixed number of O(S) scans. 200 nodes with 1,000 links in 7
 * columns take about 50 ms and 5 ms; full of cycles, which makes many columns, about 130 and 100.
 * S grows with links times columns, so MAX_LANES bounds it: past that, the longest links run behind
 * the nodes.
 */

import { clamp, lerp, round } from '../utils/math';

import type { SankeyAlign } from '../types';

/** A link by the indices of its nodes */
export interface Flow {
  source: number;
  target: number;
  /** Positive and finite */
  value: number;
}

/** The way of every link and the order of every column, whatever the size of the chart */
export interface FlowPlan {
  /** Column of each node */
  columnOf: number[];
  columns: Stop[][];
  nodes: Stop[];
  /** The parts of each link. One that returns, or has no lanes, is one part from end to end */
  strandsOf: Strand[][];
  /** Ways back below the columns, and the one of each link that closes a cycle */
  lanes: ReturnLane[];
  laneOf: Map<number, number>;
}

/** A rectangle: where it starts, and its size, along the flow and across it */
export interface Area {
  along: number;
  across: number;
  length: number;
  breadth: number;
}

export interface FlowBox extends Area {
  nodeWidth: number;
  nodePadding: number;
}

export interface PlacedFlow {
  /** Bar of each node: where it starts along the flow and across it, and its size across */
  nodes: Array<[along: number, across: number, size: number]>;
  /**
   * Ribbon of each link: its thickness, then where its near edge passes, along and across: from
   * the source, in and out of each lane, to the target. A returning link has its two ends, then
   * where its lane is and how wide it turns.
   */
  links: number[][];
  nodeWidth: number;
  /** From one column to the next */
  pitch: number;
}

/** Numbers of a returning link behind its thickness; any other link has a multiple of 4 */
const RETURNING = 6;

/** What stands in a column: a node, or the lane of a link on its way to a later one */
interface Stop {
  /** Thickness relative to the largest link. Never zero, so weighted means exist */
  weight: number;
  isNode: boolean;
  size: number;
  margin: number;
  /** Near edge, and where the links want it */
  start: number;
  wanted: number;
  /** Position in the column */
  rank: number;
  into: Strand[];
  from: Strand[];
}

/** The part of a link between two neighbouring columns */
interface Strand {
  tail: Stop;
  head: Stop;
  /** Thickness, and how much it pulls its ends together: not at all when it returns */
  weight: number;
  pull: number;
  /** Near edge within its stops */
  tailAt: number;
  headAt: number;
}

/** A way back below the columns. Returning links share one when they do not overlap */
interface ReturnLane {
  weight: number;
  spans: Array<[number, number]>;
}

const SMALLEST_WEIGHT = 1e-9;
/** Gap below a returning link, and the widest turn it takes beside a column */
const RETURN_GAP = 6;
const MAX_TURN = 26;
/** Passes that sort by neighbours, before the ones that vary the best order */
const SORTING_PASSES = 3;
/** How many places a node may move at once */
const REACH = 8;
/** Links looked at while untangling: a graph of thousands gets fewer passes, not a frozen page */
const MAX_WORK = 8_000;
/** Lanes of all links together: 200 nodes with 1,000 links full of cycles need about 17,000 */
const MAX_LANES = 20_000;
const PLACING_PASSES = 8;
/** Below this, weighted crossings are what rounding leaves */
const NO_CROSSINGS = 1e-12;

/**
 * Column of each node by the longest way to it. A cycle has no start: there the ways begin at the
 * first of its nodes
 */
function longestWays(next: number[][]): number[] {
  const columnOf = next.map(() => 0);
  const waitsFor = next.map(() => 0);
  next.flat().forEach((node) => waitsFor[node]++);
  const open = new Set(next.keys());
  const queue = [...open].filter((node) => waitsFor[node] === 0);
  while (open.size > 0) {
    if (queue.length === 0) {
      const [first] = open;
      queue.push(first);
    }
    for (const node of queue.splice(0)) {
      open.delete(node);
      for (const target of next[node].filter((other) => open.has(other))) {
        columnOf[target] = Math.max(columnOf[target], columnOf[node] + 1);
        if (--waitsFor[target] === 0) {
          queue.push(target);
        }
      }
    }
  }
  return columnOf;
}

/**
 * Columns by the longest way from a node without a source. Links are added from the largest to the
 * smallest; one that would lead back to its own source returns, so a cycle breaks at its smallest
 * flow, and among equal ones at the last in the data.
 */
function findColumns(
  count: number,
  links: Flow[],
  align: SankeyAlign
): { columnOf: number[]; returns: number[] } {
  const all = Array.from({ length: count }, (): number[] => []);
  links.forEach(({ source, target }) => all[source].push(target));
  // A link that leads on in these columns closes no cycle. Without cycles, every link does
  const order = longestWays(all);
  const next = all.map((): number[] => []);
  const returns: number[] = [];
  const bySize = [...links.keys()].sort((a, b) => links[b].value - links[a].value);
  for (const index of bySize) {
    const { source, target } = links[index];
    if (order[target] <= order[source]) {
      const moved = new Map([[target, order[source] + 1]]);
      const queue = [target];
      for (const node of queue) {
        if (node === source) {
          break;
        }
        const column = (moved.get(node) ?? 0) + 1;
        for (const other of next[node]) {
          if ((moved.get(other) ?? order[other]) < column) {
            moved.set(other, column);
            queue.push(other);
          }
        }
      }
      if (moved.has(source)) {
        returns.push(index);
        continue;
      }
      moved.forEach((column, node) => (order[node] = column));
    }
    next[source].push(target);
  }

  const columnOf = longestWays(next);
  const last = columnOf.reduce((max, column) => Math.max(max, column), 0);
  const fed = new Set(next.flat());
  const aligned = [...columnOf];
  if (align === 'justify') {
    next.forEach((targets, node) => {
      if (targets.length === 0 && fed.has(node)) {
        aligned[node] = last;
      }
    });
  } else if (align !== 'left') {
    // Nodes from the last column to the first, as each depends on the ones after it
    for (const node of [...columnOf.keys()].sort((a, b) => columnOf[b] - columnOf[a])) {
      const first = next[node].reduce((min, target) => Math.min(min, aligned[target]), last + 1);
      if (align === 'right' || (!fed.has(node) && next[node].length > 0)) {
        aligned[node] = first - 1;
      }
    }
  }
  return { columnOf: aligned, returns };
}

/** Gives each returning link the nearest lane that is free along its columns, short ones first */
function findReturnLanes(
  links: Flow[],
  columnOf: number[],
  returns: number[],
  weights: number[]
): Pick<FlowPlan, 'lanes' | 'laneOf'> {
  const lanes: ReturnLane[] = [];
  const laneOf = new Map<number, number>();
  // Lanes only fill up: links over the same columns need not ask again for those before
  const nextOf = new Map<string, number>();
  returns
    .map((index) => {
      const [from, to] = [columnOf[links[index].target], columnOf[links[index].source]];
      return { index, from, to, weight: weights[index] };
    })
    .sort((a, b) => a.to - a.from - (b.to - b.from) || a.weight - b.weight || a.index - b.index)
    .forEach(({ index, from, to, weight }) => {
      const columns = `${from} ${to}`;
      let lane = nextOf.get(columns) ?? 0;
      while (lanes[lane]?.spans.some(([a, b]) => to >= a && from <= b)) {
        lane++;
      }
      nextOf.set(columns, lane + 1);
      lanes[lane] ??= { weight: 0, spans: [] };
      lanes[lane].weight = Math.max(lanes[lane].weight, weight);
      lanes[lane].spans.push([from, to]);
      laneOf.set(index, lane);
    });
  return { lanes, laneOf };
}

/** Links that cross between neighbouring columns, each pair by the product of its weights */
function crossings(columns: Stop[][]): number {
  let total = 0;
  columns.forEach((column, index) => {
    const heads = columns[index + 1]?.length ?? 0;
    // Weight of the links seen so far, by the rank of their head
    const tree = new Float64Array(heads + 1);
    let seen = 0;
    for (const { from } of column) {
      // Links of one node never cross each other: count them all before adding any
      for (const { head, weight } of from) {
        let before = 0;
        for (let i = head.rank + 1; i > 0; i -= i & -i) {
          before += tree[i];
        }
        total += weight * (seen - before);
      }
      for (const { head, weight } of from) {
        seen += weight;
        for (let i = head.rank + 1; i <= heads; i += i & -i) {
          tree[i] += weight;
        }
      }
    }
  });
  return total;
}

/**
 * Puts the stops of a column where they are wanted, in their order, without overlaps and inside
 * the box: the least squares solution, by pooling neighbours that would pass each other.
 */
function settle(column: Stop[], breadth: number): void {
  const blocks: Array<{ sum: number; weight: number; stops: number }> = [];
  let used = -column[0].margin;
  for (const stop of column) {
    used += stop.margin;
    // As if everything were packed against the near edge; the shift of its block is added below
    stop.start = used;
    const block = { sum: (stop.wanted - used) * stop.weight, weight: stop.weight, stops: 1 };
    while (blocks.length > 0) {
      const last = blocks[blocks.length - 1];
      if (last.sum / last.weight < block.sum / block.weight) {
        break;
      }
      block.sum += last.sum;
      block.weight += last.weight;
      block.stops += last.stops;
      blocks.pop();
    }
    blocks.push(block);
    used += stop.size + stop.margin;
  }
  const slack = Math.max(0, breadth - used + column[column.length - 1].margin);
  let index = 0;
  for (const { sum, weight, stops } of blocks) {
    const shift = clamp(sum / weight, 0, slack);
    for (const end = index + stops; index < end; index++) {
      column[index].start += shift;
    }
  }
}

/** Where the links on one side of a stop, or on both, would run straight */
function wantedStart({ into, from, start }: Stop, side?: 'into' | 'from'): number {
  let sum = 0;
  let pulls = 0;
  for (const { tail, pull, tailAt, headAt } of side === 'from' ? [] : into) {
    sum += (tail.start + tailAt - headAt) * pull;
    pulls += pull;
  }
  for (const { head, pull, tailAt, headAt } of side === 'into' ? [] : from) {
    sum += (head.start + headAt - tailAt) * pull;
    pulls += pull;
  }
  return pulls > 0 ? sum / pulls : start;
}

/** Puts the links of a stop in the order of their other ends */
function sortStrands({ into, from }: Stop): void {
  into.sort((a, b) => a.tail.rank - b.tail.rank);
  from.sort((a, b) => a.head.rank - b.head.rank);
}

/** Weight that crosses on one side of two stops of a column when `first` stands before `second` */
function crossed(first: Strand[], second: Strand[], end: 'tail' | 'head'): number {
  let total = 0;
  let passed = 0;
  let i = 0;
  for (const strand of first) {
    for (; i < second.length && second[i][end].rank < strand[end].rank; i++) {
      passed += second[i].weight;
    }
    total += strand.weight * passed;
  }
  return total;
}

function crossingsOf(first: Stop, second: Stop): number {
  return crossed(first.into, second.into, 'tail') + crossed(first.from, second.from, 'head');
}

function rankStops(column: Stop[]): void {
  column.forEach((stop, rank) => (stop.rank = rank));
}

/** Moves each stop of a column past the ones before it, to where most crossings go away */
function sift(column: Stop[]): void {
  column.forEach(sortStrands);
  for (let i = 1; i < column.length; i++) {
    const stop = column[i];
    let [change, least, place] = [0, -NO_CROSSINGS, i];
    for (let j = i - 1; j >= Math.max(0, i - REACH); j--) {
      change += crossingsOf(stop, column[j]) - crossingsOf(column[j], stop);
      if (change < least) {
        [least, place] = [change, j];
      }
    }
    column.copyWithin(place + 1, place, i);
    column[place] = stop;
  }
  rankStops(column);
}

/** Stacks a column in its order, in the middle of the box */
function centre(column: Stop[], breadth: number): void {
  const used = column.reduce((sum, stop) => sum + stop.size + stop.margin * 2, 0);
  let at = (breadth - used) / 2;
  for (const stop of column) {
    stop.start = at + stop.margin;
    at += stop.size + stop.margin * 2;
  }
}

/**
 * Finds an order with few crossings. The first passes sort each column by the mean position of its
 * neighbours, forward and back. The later ones look past that: they turn one column of the best
 * order round by a few places. Each pass then sifts until nothing improves.
 */
function untangle(columns: Stop[][], iterations: number): Stop[][] {
  const copy = (order: Stop[][]) => order.map((column) => [...column]);
  const breadth = columns.reduce(
    (max, column) =>
      Math.max(
        max,
        column.reduce((sum, stop) => sum + stop.size, 0)
      ),
    0
  );
  const strands = columns.flat().reduce((sum, stop) => sum + stop.from.length, 0);
  const sweep = (column: Stop[], side: 'into' | 'from') => {
    column.forEach((stop) => (stop.wanted = wantedStart(stop, side)));
    column.sort((a, b) => a.wanted + a.size / 2 - b.wanted - b.size / 2);
    settle(column, breadth);
  };
  for (const column of columns) {
    centre(column, breadth);
    for (const stop of column) {
      // Until the order is known, links leave and arrive at the centre
      stop.from.forEach((strand) => (strand.tailAt = (stop.size - strand.weight) / 2));
      stop.into.forEach((strand) => (strand.headAt = (stop.size - strand.weight) / 2));
    }
  }
  let best = copy(columns);
  let fewest = crossings(columns);
  let work = 0;
  for (let pass = 0; pass < iterations && work < MAX_WORK && fewest > NO_CROSSINGS; pass++) {
    let order = columns;
    if (pass < SORTING_PASSES) {
      columns.forEach((column) => sweep(column, 'into'));
      [...columns].reverse().forEach((column) => sweep(column, 'from'));
    } else {
      order = copy(best);
      const column = order[pass % order.length];
      const places = 1 + (Math.floor(pass / order.length) % column.length);
      column.push(...column.splice(0, places));
    }
    order.forEach(rankStops);
    let count = Infinity;
    for (let better = true; better && work < MAX_WORK; work += strands) {
      order.forEach(sift);
      [...order].reverse().forEach(sift);
      const now = crossings(order);
      better = now < count - NO_CROSSINGS;
      count = now;
    }
    if (count < fewest) {
      fewest = count;
      best = copy(order);
    }
  }
  best.forEach(rankStops);
  best.flat().forEach(sortStrands);
  return best;
}

/** Puts nodes in columns, gives every link its way through them, and finds an order for each column */
export function planFlow(
  count: number,
  links: Flow[],
  align: SankeyAlign,
  iterations: number
): FlowPlan {
  const { columnOf, returns } = findColumns(count, links, align);
  const largest = links.reduce((max, link) => Math.max(max, link.value), 0);
  const weights = links.map((link) => Math.max(link.value / largest, SMALLEST_WEIGHT));
  const { lanes, laneOf } = findReturnLanes(links, columnOf, returns, weights);

  const last = columnOf.reduce((max, column) => Math.max(max, column), 0);
  const columns = Array.from({ length: last + 1 }, (): Stop[] => []);
  const addStop = (column: number, weight: number, isNode: boolean): Stop => {
    const stop: Stop = {
      weight,
      isNode,
      size: weight,
      margin: 0,
      start: 0,
      wanted: 0,
      rank: columns[column].length,
      into: [],
      from: [],
    };
    columns[column].push(stop);
    return stop;
  };
  const connect = (tail: Stop, head: Stop, weight: number, pull = weight): Strand => {
    const strand = { tail, head, weight, pull, tailAt: 0, headAt: 0 };
    tail.from.push(strand);
    head.into.push(strand);
    return strand;
  };
  const inflow = new Array<number>(count).fill(0);
  const outflow = new Array<number>(count).fill(0);
  links.forEach(({ source, target }, index) => {
    outflow[source] += weights[index];
    inflow[target] += weights[index];
  });
  const nodes = columnOf.map((column, node) =>
    addStop(column, Math.max(inflow[node], outflow[node], SMALLEST_WEIGHT), true)
  );
  // The shortest links come first, so as few as possible do without lanes
  const spanOf = links.map(({ source, target }) => columnOf[target] - columnOf[source]);
  let room = MAX_LANES;
  const direct = [...links.keys()]
    .sort((a, b) => spanOf[a] - spanOf[b])
    .filter((index) => (room -= Math.max(0, spanOf[index] - 1)) < 0);
  const late = new Set([...direct, ...laneOf.keys()]);
  const strandsOf = links.map(({ source, target }, index): Strand[] => {
    if (late.has(index)) {
      return [];
    }
    const weight = weights[index];
    const strands: Strand[] = [];
    let stop = nodes[source];
    for (let column = columnOf[source] + 1; column < columnOf[target]; column++) {
      const lane = addStop(column, weight, false);
      strands.push(connect(stop, lane, weight));
      stop = lane;
    }
    return [...strands, connect(stop, nodes[target], weight)];
  });
  const ordered = untangle(columns, iterations);
  // Returning links take the far end of a node, the outermost one first, so they do not cross
  const returning = [...laneOf].sort(([, a], [, b]) => b - a).map(([index]) => index);
  for (const index of [...direct, ...returning]) {
    const { source, target } = links[index];
    strandsOf[index] = [connect(nodes[source], nodes[target], weights[index], 0)];
  }
  return { columnOf, columns: ordered, nodes, strandsOf, lanes, laneOf };
}

/** Lays a flow out in a box */
export function placeFlow(links: Flow[], plan: FlowPlan, box: FlowBox): PlacedFlow {
  const { columnOf, columns, nodes, strandsOf, lanes, laneOf } = plan;
  const { length, breadth, nodePadding } = box;
  const last = columns.length - 1;

  // One scale for every flow: the fullest column decides. In a crowded one the gaps give way first
  const returnGaps = lanes.length * RETURN_GAP;
  const returning = lanes.reduce((sum, lane) => sum + lane.weight, 0);
  const loads = columns.map((column) => {
    let [gaps, weight, narrowest] = [returnGaps, returning, Infinity];
    for (const stop of column) {
      // The lane of a link stands closer to its neighbours than a node does
      stop.margin = nodePadding / (stop.isNode ? 2 : 8);
      gaps += stop.margin * 2;
      weight += stop.weight;
      narrowest = Math.min(narrowest, stop.margin * 2);
    }
    return { gaps: gaps - narrowest, weight };
  });
  const widestGaps = loads.reduce((max, { gaps }) => Math.max(max, gaps), 0);
  const tightness = widestGaps > 0 ? Math.min(1, breadth / 2 / widestGaps) : 1;
  const scale = loads.reduce(
    (min, { gaps, weight }) => Math.min(min, (breadth - gaps * tightness) / weight),
    Infinity
  );
  const plot = breadth - returning * scale - returnGaps * tightness;

  for (const column of columns) {
    for (const stop of column) {
      stop.size = stop.weight * scale;
      stop.margin *= tightness;
      let [out, into] = [0, 0];
      for (const strand of stop.from) {
        strand.tailAt = out;
        out += strand.weight * scale;
      }
      for (const strand of stop.into) {
        strand.headAt = into;
        into += strand.weight * scale;
      }
    }
    centre(column, plot);
  }
  const straighten = (column: Stop[]) => {
    column.forEach((stop) => (stop.wanted = wantedStart(stop)));
    settle(column, plot);
  };
  for (let i = 0; i < PLACING_PASSES; i++) {
    columns.forEach(straighten);
    [...columns].reverse().forEach(straighten);
  }

  // Along the flow. Returning links need room for their turns outside the first and last column
  const nodeWidth = Math.min(box.nodeWidth, length / (2 * last + 2));
  const turn = Math.min(MAX_TURN, (length / (last + 1)) * 0.2);
  const turns = [...laneOf.keys()].map((index) => links[index]);
  const before = turns.some(({ target }) => columnOf[target] === 0) ? turn : 0;
  const after = turns.some(({ source }) => columnOf[source] === last) ? turn : 0;
  const free = Math.max(0, length - nodeWidth - before - after);
  const pitch = last > 0 ? free / last : 0;
  const alongOf = (column: number) => box.along + before + (last > 0 ? column * pitch : free / 2);
  // Ribbons begin a little inside the bars, which hide their ends
  const tuck = Math.min(4, nodeWidth / 2);

  let edge = box.across + plot;
  const laneStarts = lanes.map((lane) => {
    const start = edge + RETURN_GAP * tightness;
    edge = start + lane.weight * scale;
    return start;
  });

  return {
    nodeWidth,
    pitch,
    nodes: nodes.map(({ start, size }, node) => [
      alongOf(columnOf[node]),
      box.across + start,
      size,
    ]),
    links: links.map(({ source, target }, index) => {
      const strands = strandsOf[index];
      const points = strands.flatMap(({ tail, head, tailAt, headAt }, i) => [
        alongOf(columnOf[source] + i) + nodeWidth,
        box.across + tail.start + tailAt,
        alongOf(columnOf[source] + i + 1),
        box.across + head.start + headAt,
      ]);
      points[0] -= tuck;
      points[points.length - 2] = alongOf(columnOf[target]) + tuck;
      const lane = laneOf.get(index);
      if (lane !== undefined) {
        points.push(laneStarts[lane], tuck + turn * (0.5 + (0.5 * (lane + 1)) / lanes.length));
      }
      return [strands[0].weight * scale, ...points];
    }),
  };
}

// ============================================================================
// Paths
// ============================================================================

type Position = [along: number, across: number];
type Write = (along: number, across: number) => string;

function writer(vertical: boolean): Write {
  return (along, across) => {
    const [x, y] = (vertical ? [across, along] : [along, across]).map((n) => round(n, 2));
    return `${x} ${y}`;
  };
}

/** A line from column to column, and straight on through the lane of the ribbon in each */
function flowing(stops: Position[], at: Write): string {
  return stops.reduce((path, [along, across], i) => {
    if (i % 2 === 0) {
      return `${path}${i > 0 ? 'L' : ''}${at(along, across)}`;
    }
    const middle = (stops[i - 1][0] + along) / 2;
    return `${path}C${at(middle, stops[i - 1][1])} ${at(middle, across)} ${at(along, across)}`;
  }, '');
}

/** A line with round corners */
function rounded(stops: Position[], radius: number, at: Write): string {
  return stops
    .map(([along, across], i) => {
      const towards = ([toAlong, toAcross]: Position) => {
        const length = Math.hypot(toAlong - along, toAcross - across);
        const share = length > 0 ? Math.min(radius / length, 0.5) : 0;
        return at(lerp(along, toAlong, share), lerp(across, toAcross, share));
      };
      const isEnd = i === 0 || i === stops.length - 1;
      return isEnd
        ? at(along, across)
        : `${towards(stops[i - 1])}Q${at(along, across)} ${towards(stops[i + 1])}`;
    })
    .join('L');
}

/**
 * A line along a ribbon, `shift` pixels from its near edge, from the source or towards it. On its
 * way back a ribbon is turned over: there its near edge is the outer one.
 */
function lineAlong(
  [size, ...points]: number[],
  shift: number,
  at: Write,
  backwards = false
): string {
  const stops: Position[] = [];
  let radius = 0;
  if (points.length === RETURNING) {
    const [start, from, end, to, lane, turn] = points;
    // Beside a column a ribbon is no wider than its turn leaves free
    const free = turn * 0.65;
    radius = Math.max(0, turn - (size > free ? (shift * free) / size : shift));
    const bottom = lane + size - shift;
    stops.push(
      [start, from + shift],
      [start + radius, from + shift],
      [start + radius, bottom],
      [end - radius, bottom],
      [end - radius, to + shift],
      [end, to + shift]
    );
  } else {
    for (let i = 0; i < points.length; i += 2) {
      stops.push([points[i], points[i + 1] + shift]);
    }
  }
  if (backwards) {
    stops.reverse();
  }
  return points.length === RETURNING ? rounded(stops, radius, at) : flowing(stops, at);
}

/** Outline of a ribbon. Below a pixel it keeps that width, so it can still be seen */
export function ribbonPath(link: number[], vertical: boolean): string {
  const at = writer(vertical);
  const spare = Math.max(0, 1 - link[0]) / 2;
  return `M${lineAlong(link, -spare, at)}L${lineAlong(link, link[0] + spare, at, true)}Z`;
}

/** A line along a ribbon, at a share of its thickness from the near edge */
export function linePath(link: number[], share: number, vertical: boolean): string {
  return `M${lineAlong(link, link[0] * share, writer(vertical))}`;
}

/** Bar of a node with two opposite corners cut off */
export function nodePath(
  [along, across, size]: number[],
  width: number,
  vertical: boolean
): string {
  const at = writer(vertical);
  const spare = Math.max(0, 1 - size) / 2;
  const [near, far] = [across - spare, across + size + spare];
  const [start, end] = [along, along + width];
  const cut = Math.min(4, width / 3, (far - near) / 3);
  const corners: Position[] = [
    [start, near],
    [end - cut, near],
    [end, near + cut],
    [end, far],
    [start + cut, far],
    [start, far - cut],
  ];
  return `M${corners.map((corner) => at(...corner)).join('L')}Z`;
}
