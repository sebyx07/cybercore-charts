import { code } from '../lib/snippets';

import { ANIMATE, ariaLabel, GLOW, KEYBOARD, MOTION, SCANLINES, TABLE, THEME } from './shared';

import type { PlaygroundDef } from './types';
import type { SankeyData, SankeyLink } from '@cybercore-charts/types';

/** Requests through a small platform, in thousands per minute. What enters a node leaves it. */
export const SANKEY_TRAFFIC: SankeyData = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'mobile', label: 'Mobile' },
    { id: 'partners', label: 'Partners' },
    { id: 'edge', label: 'Edge cache' },
    { id: 'gateway', label: 'API gateway' },
    { id: 'served', label: 'Served at edge' },
    { id: 'auth', label: 'Auth' },
    { id: 'catalog', label: 'Catalog' },
    { id: 'orders', label: 'Orders' },
    { id: 'postgres', label: 'Postgres' },
    { id: 'redis', label: 'Redis' },
    { id: 'rejected', label: 'Rejected', theme: 'magenta' },
  ],
  links: [
    { source: 'web', target: 'edge', value: 420 },
    { source: 'mobile', target: 'edge', value: 180 },
    { source: 'mobile', target: 'gateway', value: 130 },
    { source: 'partners', target: 'gateway', value: 90 },
    { source: 'edge', target: 'served', value: 390 },
    { source: 'edge', target: 'gateway', value: 210 },
    { source: 'gateway', target: 'auth', value: 120 },
    { source: 'gateway', target: 'catalog', value: 190 },
    { source: 'gateway', target: 'orders', value: 95 },
    { source: 'gateway', target: 'rejected', value: 25 },
    { source: 'auth', target: 'redis', value: 104 },
    { source: 'auth', target: 'rejected', value: 16 },
    { source: 'catalog', target: 'redis', value: 130 },
    { source: 'catalog', target: 'postgres', value: 60 },
    { source: 'orders', target: 'postgres', value: 95 },
  ],
};

/** Where a monthly budget comes from and goes to. */
const BUDGET: SankeyLink[] = [
  { source: 'Subscriptions', target: 'Revenue', value: 86 },
  { source: 'Services', target: 'Revenue', value: 34 },
  { source: 'Licences', target: 'Revenue', value: 12 },
  { source: 'Revenue', target: 'Payroll', value: 58 },
  { source: 'Revenue', target: 'Cloud', value: 22 },
  { source: 'Revenue', target: 'Marketing', value: 14 },
  { source: 'Revenue', target: 'Tax', value: 11 },
  { source: 'Revenue', target: 'Profit', value: 27 },
  { source: 'Payroll', target: 'Engineering', value: 36 },
  { source: 'Payroll', target: 'Support', value: 12 },
  { source: 'Payroll', target: 'Sales', value: 10 },
  { source: 'Cloud', target: 'Compute', value: 13 },
  { source: 'Cloud', target: 'Storage', value: 5 },
  { source: 'Cloud', target: 'Network', value: 4 },
];

/** Steps of visits to a shop. Some lead back to an earlier page. */
const JOURNEY: SankeyLink[] = [
  { source: 'Search', target: 'Product', value: 340 },
  { source: 'Search', target: 'Home', value: 160 },
  { source: 'Ads', target: 'Product', value: 210 },
  { source: 'Social', target: 'Home', value: 120 },
  { source: 'Home', target: 'Product', value: 190 },
  { source: 'Home', target: 'Leave', value: 130 },
  { source: 'Product', target: 'Cart', value: 330 },
  { source: 'Product', target: 'Leave', value: 370 },
  { source: 'Product', target: 'Home', value: 40 },
  { source: 'Cart', target: 'Checkout', value: 240 },
  { source: 'Cart', target: 'Product', value: 35 },
  { source: 'Cart', target: 'Leave', value: 55 },
  { source: 'Checkout', target: 'Order', value: 205 },
  { source: 'Checkout', target: 'Leave', value: 35 },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function linkError(link: unknown, index: number): string | null {
  const where = `Link ${index + 1}`;
  if (!isRecord(link) || typeof link.source !== 'string' || typeof link.target !== 'string') {
    return `${where} needs a "source" and a "target": the ids of two nodes.`;
  }
  return typeof link.value === 'number' && link.value > 0
    ? null
    : `${where} needs "value": a number above zero.`;
}

/** An array of { source, target, value } links, or { nodes, links }. */
function validateFlow(value: unknown): string | null {
  const links = isRecord(value) ? value.links : value;
  if (!Array.isArray(links)) {
    return 'Expected an array of links, or { "nodes": [ … ], "links": [ … ] }.';
  }
  if (links.length === 0) {
    return 'There are no links. Add at least one.';
  }
  const nodes = isRecord(value) ? (value.nodes ?? []) : [];
  if (!Array.isArray(nodes)) {
    return '"nodes" is an array: [ … ].';
  }
  const unnamed = nodes.findIndex((node) => !isRecord(node) || typeof node.id !== 'string');
  if (unnamed >= 0) {
    return `Node ${unnamed + 1} needs an "id".`;
  }
  return links.map(linkError).find(Boolean) ?? null;
}

const thousands = code('(value) => `${value}k`', (value: number) => `${value}k`);

export const sankey: PlaygroundDef = {
  slug: 'sankey',
  lead: 'Where things come from, where they go and how much of them: ribbons between nodes, as thick as the flow they carry.',
  useWhen: [
    'Use it for what splits and joins on its way: traffic through services, a budget, the steps of a visit.',
    'It answers "where does it go". For one split without a next step, a donut or a bar chart is easier to read.',
    'Beyond some thirty nodes, group the small ones: the reader follows ribbons, not a wiring plan.',
  ],
  controls: [
    {
      kind: 'select',
      key: 'orientation',
      label: 'Direction',
      options: [
        { value: 'horizontal', label: 'Left to right' },
        { value: 'vertical', label: 'Top to bottom' },
      ],
      default: 'horizontal',
      help: 'Which way the flow runs. Top to bottom suits a tall, narrow place.',
    },
    {
      kind: 'select',
      key: 'align',
      label: 'Align',
      options: [
        { value: 'justify', label: 'Justify' },
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
        { value: 'center', label: 'Centre' },
      ],
      default: 'justify',
      help: 'Column of the nodes whose links leave a choice, such as the ends of the flow.',
    },
    {
      kind: 'select',
      key: 'linkColor',
      label: 'Link colour',
      options: [
        { value: 'gradient', label: 'Source to target' },
        { value: 'source', label: 'Source' },
        { value: 'target', label: 'Target' },
      ],
      default: 'gradient',
      help: 'Colour of a ribbon. A link with a colour of its own keeps it.',
    },
    {
      kind: 'switch',
      key: 'animateFlow',
      label: 'Moving light',
      default: false,
      help: 'Light that drifts along the ribbons. It waits while the pointer is over the chart or the focus is in it, and never moves under reduced motion.',
    },
    {
      kind: 'range',
      key: 'nodeWidth',
      label: 'Node width',
      min: 2,
      max: 32,
      step: 1,
      default: 12,
      help: 'Thickness of the bars, in pixels.',
    },
    {
      kind: 'range',
      key: 'nodePadding',
      label: 'Node gap',
      min: 0,
      max: 48,
      step: 1,
      default: 16,
      help: 'Space between the nodes of a column, in pixels. A crowded column takes less.',
    },
    {
      kind: 'range',
      key: 'iterations',
      label: 'Untangling',
      min: 0,
      max: 48,
      step: 1,
      default: 24,
      help: 'Passes that look for fewer crossings. 0 keeps the order of the data.',
    },
    {
      kind: 'switch',
      key: 'showLabels',
      label: 'Labels',
      default: true,
      help: 'Names beside the nodes, where they do not overlap.',
    },
    {
      kind: 'switch',
      key: 'showValues',
      label: 'Values',
      default: true,
      help: 'The value under the name, when it fits.',
    },
    {
      kind: 'select',
      key: 'labelPosition',
      label: 'Outer labels',
      options: [
        { value: 'auto', label: 'Auto' },
        { value: 'inside', label: 'Over the flow' },
        { value: 'outside', label: 'Beside the flow' },
      ],
      default: 'auto',
      help: 'Where the first and the last column have their names. Auto puts them beside the flow when there is room.',
    },
    {
      kind: 'switch',
      key: 'formatValue',
      label: 'Unit',
      default: false,
      initial: true,
      value: thousands,
      help: 'A value formatter for the labels, the tooltip and the data table.',
    },
    THEME,
    GLOW,
    SCANLINES,
    ANIMATE,
    ariaLabel('Requests through the platform, in thousands per minute'),
  ],
  dataKey: 'data',
  dataLabel: 'Data',
  dataShape:
    'An array of { "source", "target", "value" } links, or { "nodes", "links" } to name and colour the nodes.',
  presets: [
    {
      id: 'traffic',
      label: 'Network traffic',
      value: SANKEY_TRAFFIC,
      controls: {
        formatValue: true,
        ariaLabel: 'Requests through the platform, in thousands per minute',
      },
    },
    {
      id: 'budget',
      label: 'Budget',
      value: BUDGET,
      controls: { formatValue: true, ariaLabel: 'Monthly budget, from income to spending' },
    },
    {
      id: 'journey',
      label: 'Visits with ways back',
      value: JOURNEY,
      controls: { formatValue: false, ariaLabel: 'Steps of visits to the shop' },
    },
  ],
  validate: validateFlow,
  height: 420,
  fixed: { responsive: true },
  accessibility: [
    'Each node is announced with what enters and leaves it, each link with its two ends, its value and its share of the source.',
    `${KEYBOARD} The arrows go from a node to the links that leave it, then to the next node.`,
    TABLE,
    MOTION,
    'Nodes are named directly, so colour is never the only way to tell them apart. A name without room is in the tooltip and in the data table.',
  ],
};
