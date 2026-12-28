/**
 * Sankey layout and label places: numbers only, no DOM.
 */

import { describe, expect, it } from 'vitest';

import { labelHeight, placeLabels } from '../src/charts/sankey-labels';
import { placeFlow, planFlow, ribbonPath } from '../src/charts/sankey-layout';

import type { LabelLayout } from '../src/charts/sankey-labels';
import type { Flow, PlacedFlow } from '../src/charts/sankey-layout';
import type { SankeyAlign } from '../src/types';

const BOX = { along: 0, across: 0, length: 600, breadth: 300, nodeWidth: 10, nodePadding: 12 };

const flow = (rows: Array<[source: number, target: number, value: number]>): Flow[] =>
  rows.map(([source, target, value]) => ({ source, target, value }));

interface Bar {
  along: number;
  across: number;
  size: number;
}

/** The layout with names for its numbers. A link has the pairs of places it passes in `points` */
function layOut(links: Flow[], { iterations = 24, box = BOX } = {}) {
  const count = links.reduce((max, link) => Math.max(max, link.source, link.target), -1) + 1;
  const plan = planFlow(count, links, 'justify', iterations);
  const placed = placeFlow(links, plan, box);
  return {
    plan,
    numbers: placed.links,
    nodes: placed.nodes.map(([along, across, size]): Bar => ({ along, across, size })),
    links: placed.links.map(([size, ...points], index) => ({
      size,
      points,
      returning: plan.laneOf.has(index),
    })),
  };
}
type Placed = ReturnType<typeof layOut>;

/** Random numbers that are the same on every run */
function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** Links between random nodes of neighbouring or next but one columns */
function randomFlow(nodes: number, links: number, columns: number, seed = 1): Flow[] {
  const random = seeded(seed);
  const columnOf = (node: number) => Math.floor((node * columns) / nodes);
  const rows: Flow[] = [];
  while (rows.length < links) {
    const [source, target] = [Math.floor(random() * nodes), Math.floor(random() * nodes)];
    const span = columnOf(target) - columnOf(source);
    if (span === 1 || span === 2) {
      rows.push({ source, target, value: 1 + Math.floor(random() * 40) });
    }
  }
  return rows;
}

/** Nodes of each column, from the near edge */
function nodesByColumn({ nodes }: Placed): Bar[][] {
  const columns = new Map<string, Bar[]>();
  for (const node of [...nodes].sort((a, b) => a.across - b.across)) {
    const key = node.along.toFixed(2);
    columns.set(key, [...(columns.get(key) ?? []), node]);
  }
  return [...columns.values()];
}

describe('columns', () => {
  // 0 → 1 → 2 → 3, and three ends: 4 after 0, 5 into 3, 6 → 5 beside them
  const links = flow([[0, 1, 5], [1, 2, 5], [2, 3, 5], [0, 4, 2], [6, 3, 1]]); // prettier-ignore

  it.each<[SankeyAlign, number[]]>([
    ['left', [0, 1, 2, 3, 1, 0, 0]],
    ['justify', [0, 1, 2, 3, 3, 0, 0]],
    ['right', [0, 1, 2, 3, 3, 3, 2]],
    ['center', [0, 1, 2, 3, 1, 0, 2]],
  ])('%s', (align, columns) => {
    expect(planFlow(7, links, align, 0).columnOf).toEqual(columns);
  });

  it('breaks a cycle at its smallest link, wherever that is in the data', () => {
    const cycle = flow([[0, 1, 20], [1, 2, 100], [2, 0, 60]]); // prettier-ignore
    const { columnOf, laneOf } = planFlow(3, cycle, 'justify', 24);
    expect([...laneOf.keys()]).toEqual([0]);
    expect(columnOf).toEqual([2, 0, 1]);
  });

  it('breaks a cycle of equal links at the last one', () => {
    const cycle = flow([[0, 1, 3], [1, 2, 3], [2, 0, 3]]); // prettier-ignore
    expect([...planFlow(3, cycle, 'justify', 24).laneOf.keys()]).toEqual([2]);
  });

  it('sends only links of a cycle back', () => {
    const links = randomFlow(40, 90, 5);
    const { columnOf, laneOf } = planFlow(40, links, 'left', 0);
    expect(laneOf.size).toBe(0);
    links.forEach(({ source, target }) =>
      expect(columnOf[target]).toBeGreaterThan(columnOf[source])
    );
  });
});

describe('a graph no chart can show', () => {
  const chain = (length: number) => flow(Array.from({ length }, (_, i) => [i, i + 1, 1]));

  it('has its columns at once when its links come last first', () => {
    const start = performance.now();
    const { columnOf } = planFlow(20_001, chain(20_000).reverse(), 'justify', 0);
    // Tens of milliseconds, and many seconds when every link moves all nodes behind it
    expect(performance.now() - start).toBeLessThan(5000);
    expect(columnOf).toEqual([...columnOf.keys()]);
  });

  it('has a lane for each of its links back at once', () => {
    const back = Array.from({ length: 50_000 }, (): [number, number, number] => [1, 0, 1]);
    const start = performance.now();
    const { lanes } = planFlow(2, flow([[0, 1, 2], ...back]), 'justify', 0);
    // Below a second, and many seconds when each one looks at the lanes of all before it
    expect(performance.now() - start).toBeLessThan(5000);
    expect(lanes).toHaveLength(back.length);
  });

  it('gets lanes for its shorter links only, and a straight way for the others', () => {
    const nodes = 301;
    const links = [...chain(nodes - 1), ...flow(Array.from({ length: nodes - 2 }, (_, i) => [0, i + 2, 1]))]; // prettier-ignore
    const placed = layOut(links, { iterations: 3 });
    // One lane per column on the way: 44,850 without a limit
    expect(placed.plan.columns.flat().length).toBeLessThanOrEqual(nodes + 20_000);
    const [short, long] = [placed.links[nodes - 1], placed.links[links.length - 1]];
    expect(short.points).toHaveLength(8);
    expect(long.points).toHaveLength(4);
    expect(long.returning).toBe(false);
    expect(long.points[0]).toBeCloseTo(placed.links[0].points[0]);
    expect(long.points[2]).toBeCloseTo(placed.links[nodes - 2].points[2]);
    const { across, size } = placed.nodes[nodes - 1];
    expect(long.points[3]).toBeGreaterThanOrEqual(across - 0.01);
    expect(long.points[3] + long.size).toBeLessThanOrEqual(across + size + 0.01);
  });
});

describe('places', () => {
  const links = randomFlow(24, 48, 5);
  const placed = layOut(links);

  it('gives every link the same scale, and every node the thickness of its links', () => {
    const scale = placed.links[0].size / links[0].value;
    links.forEach(({ value }, i) => expect(placed.links[i].size).toBeCloseTo(value * scale));
    placed.nodes.forEach(({ size }, node) => {
      const total = (end: 'source' | 'target') =>
        links.reduce((sum, link) => (link[end] === node ? sum + link.value : sum), 0);
      const through = Math.max(total('source'), total('target'));
      if (through > 0) {
        expect(size).toBeCloseTo(through * scale);
      }
    });
  });

  it('keeps nodes apart and inside the box, and uses its whole breadth', () => {
    const columns = nodesByColumn(placed);
    for (const column of columns) {
      column.slice(1).forEach((node, i) => {
        expect(node.across - column[i].across - column[i].size).toBeGreaterThan(0);
      });
      expect(column[0].across).toBeGreaterThanOrEqual(-0.01);
      const last = column[column.length - 1];
      expect(last.across + last.size).toBeLessThanOrEqual(BOX.breadth + 0.01);
    }
    expect(Math.max(...placed.nodes.map(({ along }) => along))).toBeCloseTo(590);
  });

  it('joins links to their nodes side by side, without gaps or overlaps', () => {
    placed.nodes.forEach((node, index) => {
      const leaving = links
        .map((link, i) => ({ ...link, ...placed.links[i] }))
        .filter(({ source }) => source === index)
        .sort((a, b) => a.points[1] - b.points[1]);
      leaving.reduce((at, { points, size }) => {
        expect(points[1]).toBeCloseTo(at);
        return at + size;
      }, node.across);
    });
  });

  it('leads a link that skips a column past the nodes there', () => {
    links.forEach((_, i) => {
      const { points, size } = placed.links[i];
      for (let p = 4; p < points.length; p += 4) {
        const [along, across] = [points[p], points[p + 1]];
        const column = placed.nodes.filter((node) => Math.abs(node.along + 10 - along) < 0.01);
        column.forEach((node) =>
          expect(
            across + size <= node.across + 0.01 || across >= node.across + node.size - 0.01
          ).toBe(true)
        );
      }
    });
    expect(placed.links.some(({ points }) => points.length === 8)).toBe(true);
  });

  it('is the same on every run', () => {
    expect(layOut(randomFlow(24, 48, 5)).numbers).toEqual(placed.numbers);
  });

  it('leads returning links back below the nodes, inside the box', () => {
    const placed = layOut(flow([[0, 1, 9], [1, 2, 8], [2, 0, 3], [1, 1, 2], [2, 1, 1]])); // prettier-ignore
    const floor = Math.max(...placed.nodes.map(({ across, size }) => across + size));
    const returning = placed.links.filter((link) => link.returning);
    expect(returning).toHaveLength(3);
    const lanes = returning.map(({ points, size }) => [points[4], points[4] + size]);
    lanes.sort(([a], [b]) => a - b);
    lanes.reduce((below, [start, end]) => {
      expect(start).toBeGreaterThan(below);
      return end - 0.01;
    }, floor);
    expect(lanes[2][1]).toBeLessThanOrEqual(BOX.breadth + 0.01);
    // Turns around the outer columns have room too
    returning.forEach(({ points: [start, , end, , , turn] }) => {
      expect(start + turn).toBeLessThanOrEqual(BOX.length + 0.01);
      expect(end - turn).toBeGreaterThanOrEqual(-0.01);
    });
  });

  it('shares a lane between returning links that are apart', () => {
    const links = flow([[0, 1, 9], [1, 0, 2], [1, 2, 9], [2, 3, 9], [3, 2, 2]]); // prettier-ignore
    const { plan } = layOut(links);
    expect(plan.lanes).toHaveLength(1);
  });

  it('lets gaps go before flows in a crowded column', () => {
    const many = flow(Array.from({ length: 200 }, (_, i) => [0, i + 1, 1]));
    const placed = layOut(many);
    const total = placed.links.reduce((sum, { size }) => sum + size, 0);
    expect(total).toBeGreaterThan(BOX.breadth * 0.45);
    expect(placed.nodes.every(({ across, size }) => across >= -0.01 && across + size <= 300.01)).toBe(true); // prettier-ignore
  });

  it.each([
    ['no room at all', { ...BOX, length: 0, breadth: 0 }],
    ['no gaps', { ...BOX, nodePadding: 0 }],
    ['bars wider than the chart', { ...BOX, nodeWidth: 9999 }],
  ])('stays finite with %s', (_name, box) => {
    const placed = layOut(flow([[0, 1, 1e299], [1, 2, 1e-299], [2, 0, 4], [3, 3, 1]]), { box }); // prettier-ignore
    const numbers = [
      ...placed.nodes.flatMap(({ along, across, size }) => [along, across, size]),
      ...placed.links.flatMap(({ size, points }) => [size, ...points]),
    ];
    expect(numbers.every(Number.isFinite)).toBe(true);
    placed.numbers.forEach((link) => expect(ribbonPath(link, false)).not.toMatch(/NaN|Infinity/));
  });
});

describe('order', () => {
  /** Pairs of links between the same two columns that cross, by the product of their values */
  function crossings(links: Flow[], { nodes }: Placed): number {
    let count = 0;
    links.forEach((a, i) =>
      links.slice(i + 1).forEach((b) => {
        const from = nodes[a.source].across - nodes[b.source].across;
        const to = nodes[a.target].across - nodes[b.target].across;
        if (from * to < 0 && nodes[a.source].along === nodes[b.source].along) {
          count += a.value * b.value;
        }
      })
    );
    return count;
  }
  // Every node on the left leads to the one opposite its mirror image
  const tangled = flow(Array.from({ length: 6 }, (_, i) => [i, 11 - i, 1 + (i % 3)]));

  it('untangles links that need not cross', () => {
    expect(crossings(tangled, layOut(tangled))).toBe(0);
  });

  it('keeps the order of the data without iterations', () => {
    const placed = layOut(tangled, { iterations: 0 });
    const left = placed.nodes.slice(0, 6).map(({ across }) => across);
    expect(left).toEqual([...left].sort((a, b) => a - b));
    expect(crossings(tangled, placed)).toBeGreaterThan(0);
  });

  it('looks past the first order that seems good', () => {
    const random = seeded(9);
    const links: Flow[] = [];
    for (let i = 0; i < 24; i++) {
      const [column, node, second] = [Math.floor(i / 8), Math.floor(i / 2) % 4, i % 2];
      const step = second * (1 + Math.floor(random() * 3));
      const target = (column + 1) * 4 + ((node + step) % 4);
      links.push({ source: column * 4 + node, target, value: 1 + Math.floor(random() * 40) });
    }
    // Three passes only sort columns by their neighbours, which gets stuck here
    const sorted = crossings(links, layOut(links, { iterations: 3 }));
    expect(crossings(links, layOut(links))).toBeLessThan(sorted / 2);
  });

  it('draws 1,000 links in a moment, and a hairball of cycles too', () => {
    const cyclic = randomFlow(200, 1000, 7).map((link, i) =>
      i % 3 ? link : { ...link, source: link.target, target: link.source }
    );
    const start = performance.now();
    const placed = layOut(cyclic);
    // Tens of milliseconds; the limit only tells a loop that never ends from a slow machine
    expect(performance.now() - start).toBeLessThan(5000);
    expect(placed.links).toHaveLength(1000);
  });
});

describe('labels', () => {
  const flow: PlacedFlow = {
    nodes: [[0, 0, 40], [0, 60, 40], [145, 20, 60], [290, 30, 4], [290, 40, 4]], // prettier-ignore
    links: [],
    nodeWidth: 10,
    pitch: 145,
  };
  const layout: LabelLayout = {
    columnOf: [0, 0, 1, 2, 2],
    plot: { along: 0, across: 0, length: 300, breadth: 100 },
    vertical: false,
    outside: [0, 0],
  };
  const widths = Array.from({ length: 5 }, () => ({ name: 40, value: 20 }));
  const order = [0, 1, 2, 3, 4];

  it('stand after the bar, and before it in the last column', () => {
    const spots = placeLabels(order, widths, flow, layout);
    expect(spots[0]).toMatchObject({ side: 1, hasValue: true, box: { along: 18, across: 7 } });
    expect(spots[3]).toMatchObject({ side: -1, box: { along: 242 } });
  });

  it('never overlap: the value goes first, then the label', () => {
    expect(placeLabels(order, widths, flow, layout)[4]).toBeUndefined();
    const nodes: PlacedFlow['nodes'] = [...flow.nodes.slice(0, 4), [290, 52, 4]];
    const spots = placeLabels(order, widths, { ...flow, nodes }, layout);
    expect(spots[4]).toMatchObject({ hasValue: false, box: { breadth: labelHeight(false) } });
  });

  it('are shortened to the room between two columns', () => {
    const long = [{ name: 200, value: 20 }, ...widths.slice(1)];
    // The bar and the label of the next column are in the way of the whole name
    const spot = placeLabels([2, 0], long, flow, layout)[0];
    expect(spot).toMatchObject({ side: 1, nameWidth: 119 });
  });

  it('stand beside the flow when there is room for them', () => {
    const nodes = flow.nodes.map(([along, across, size]): [number, number, number] => [
      along === 0 ? 48 : along - 48,
      across,
      size,
    ]);
    const spots = placeLabels(order, widths, { ...flow, nodes }, { ...layout, outside: [48, 48] });
    expect(spots[0]).toMatchObject({ side: -1, box: { along: 0 } });
    expect(spots[3]).toMatchObject({ side: 1, box: { along: 260 } });
  });

  it('stand below the bar, in its middle, when the flow runs down', () => {
    const spot = placeLabels([2], widths, flow, { ...layout, vertical: true })[2];
    expect(spot?.box).toEqual({ along: 159, across: 30, length: labelHeight(true), breadth: 40 });
  });
});
