import { seeded } from '../data/samples';
import { code } from '../lib/snippets';

import {
  ANIMATE,
  ariaLabel,
  GLOW,
  LEGEND,
  MOTION,
  SCANLINES,
  SHOW_GRID_X,
  TABLE,
  THEME,
} from './shared';

import type { PlaygroundDef } from './types';
import type { TimelineItem, TimelineLane } from '@cybercore-charts/types';

const INCIDENTS: TimelineLane[] = [
  {
    label: 'Payments API',
    items: [
      { label: 'v2.41', status: 'deploy', start: '2026-03-12T08:55', end: '2026-03-12T08:55' },
      { label: 'Card errors', status: 'down', start: '2026-03-12T09:12', end: '2026-03-12T10:40' },
      {
        label: 'Queue lag',
        status: 'degraded',
        start: '2026-03-12T10:05',
        end: '2026-03-12T11:50',
      },
    ],
  },
  {
    label: 'Search',
    items: [
      {
        label: 'Stale index',
        status: 'degraded',
        start: '2026-03-12T10:50',
        end: '2026-03-12T12:20',
      },
      { label: 'Reindex', status: 'deploy', start: '2026-03-12T12:30', end: '2026-03-12T13:45' },
    ],
  },
  {
    label: 'Edge network',
    items: [
      { label: 'v118', status: 'deploy', start: '2026-03-12T11:30', end: '2026-03-12T11:30' },
      { label: 'Packet loss', status: 'down', start: '2026-03-12T12:55' },
    ],
  },
  {
    label: 'Identity',
    items: [
      {
        label: 'Slow logins',
        status: 'degraded',
        start: '2026-03-12T08:10',
        end: '2026-03-12T09:40',
      },
    ],
  },
];

const PLAN: TimelineLane[] = [
  {
    label: 'Design',
    items: [
      { label: 'Research', status: 'done', start: '2026-04-06', end: '2026-04-13', progress: 1 },
      { label: 'Prototype', status: 'done', start: '2026-04-13', end: '2026-04-21', progress: 1 },
    ],
  },
  {
    label: 'Backend',
    items: [
      { label: 'Schema', status: 'done', start: '2026-04-10', end: '2026-04-16', progress: 1 },
      { label: 'Billing', status: 'active', start: '2026-04-16', end: '2026-05-02', progress: 0.6 },
    ],
  },
  {
    label: 'Frontend',
    items: [
      {
        label: 'Checkout',
        status: 'active',
        start: '2026-04-20',
        end: '2026-05-04',
        progress: 0.3,
      },
      { label: 'Polish', status: 'planned', start: '2026-05-04', end: '2026-05-12', progress: 0 },
    ],
  },
  {
    label: 'Launch',
    items: [
      { label: 'Beta', status: 'planned', start: '2026-05-06', end: '2026-05-16' },
      { label: 'GA', status: 'planned', start: '2026-05-18', end: '2026-05-18' },
    ],
  },
];

const TRACE: TimelineLane[] = (
  [
    ['POST /checkout', 'server', 0, 342],
    ['verify session', 'server', 6, 38],
    ['GET cart', 'cache', 12, 21],
    ['SELECT prices', 'database', 44, 118],
    ['SELECT stock', 'database', 52, 96],
    ['POST /tax', 'http', 122, 268],
    ['INSERT order', 'database', 272, 318],
    ['render', 'server', 320, 340],
  ] as const
).map(([label, status, start, end]) => ({
  label,
  items: [{ label: `${end - start} ms`, status, start, end }],
}));

/** One item a day for six weeks, seeded. */
const UPTIME: TimelineLane[] = ['API', 'Dashboard', 'Webhooks'].map((label, lane) => {
  const random = seeded(lane * 31 + 5);
  const items = Array.from({ length: 42 }, (_, day): TimelineItem => {
    const date = (offset: number) => new Date(Date.UTC(2026, 0, 5 + offset)).toISOString();
    const luck = random();
    return {
      status: luck > 0.96 ? 'down' : luck > 0.88 ? 'degraded' : 'up',
      start: date(day).slice(0, 10),
      end: date(day + 1).slice(0, 10),
    };
  });
  return { label, items };
});

/** Lanes of items with a start. The chart itself leaves out a moment that it cannot read. */
function validateLanes(value: unknown): string | null {
  if (!Array.isArray(value)) {
    return 'Expected an array of lanes: [ … ].';
  }
  for (const [index, lane] of (value as unknown[]).entries()) {
    const { label, items } = (lane ?? {}) as Partial<Record<keyof TimelineLane, unknown>>;
    if (typeof label !== 'string' || !Array.isArray(items)) {
      return `Lane ${index + 1} needs a "label" and "items": an array.`;
    }
    const bad = (items as unknown[]).findIndex((item) => {
      const { start, end = null } = (item ?? {}) as Partial<Record<keyof TimelineItem, unknown>>;
      return [start, end ?? start].some(
        (time) => typeof time !== 'number' && Number.isNaN(Date.parse(String(time)))
      );
    });
    if (bad !== -1) {
      return `${label}, item ${bad + 1} needs a "start", and an "end" once it is over: "2026-03-12T09:30", a day or a number.`;
    }
  }
  return null;
}

const STATUSES = {
  up: { label: 'Up', theme: 'green' },
  done: { label: 'Done', theme: 'green' },
  active: { label: 'In progress', theme: 'cyan' },
  planned: { label: 'Planned', color: 'var(--cyber-violet-500, #a35cff)' },
  deploy: { label: 'Deploy', theme: 'cyan' },
  degraded: { label: 'Degraded', color: 'var(--cyber-amber-500, #ffb000)' },
  down: { label: 'Down', theme: 'magenta' },
};

const NONE = { now: '', annotations: false, formatValue: false };

export const timeline: PlaygroundDef = {
  slug: 'timeline',
  lead: 'What happened when, and for how long: lanes of bars on a time axis. Items that overlap stack, items without an end are still running, items without a length are milestones.',
  useWhen: [
    'Use it when things have a start and an end: incidents, deploys, on-call shifts, project plans, the spans of a trace, uptime.',
    'One value per moment is a line chart. How long things took, without when, is a horizontal bar chart.',
    'A dozen lanes read well at this height. Give the container more height for more lanes, or fix `xAxis.min` and `xAxis.max` to look at a part.',
  ],
  controls: [
    {
      kind: 'text',
      key: 'now',
      label: 'Now',
      default: '',
      initial: '2026-03-12T14:20',
      help: 'The current moment: a line where running items stop. The chart never reads the clock; pass `new Date()` for that.',
    },
    {
      kind: 'text',
      key: 'xAxis.min',
      label: 'From',
      default: '',
      help: 'Start of the axis. Items are cut off there. Empty follows the data.',
    },
    {
      kind: 'text',
      key: 'xAxis.max',
      label: 'To',
      default: '',
      help: 'End of the axis. Empty follows the data.',
    },
    {
      kind: 'switch',
      key: 'statuses',
      label: 'Status looks',
      default: false,
      initial: true,
      value: STATUSES,
      help: 'Name and colour per status, in the order of the legend. Without them statuses get the series colours.',
    },
    {
      kind: 'switch',
      key: 'annotations',
      label: 'Annotations',
      default: false,
      value: [
        { type: 'band', x: ['2026-04-28', '2026-05-02'], label: 'Freeze' },
        { type: 'line', x: '2026-05-15', label: 'Deadline', theme: 'magenta' },
      ],
      help: 'Lines and bands across the lanes, for the plan. The axis grows to show them.',
    },
    {
      kind: 'range',
      key: 'barHeight',
      label: 'Bar height',
      min: 8,
      max: 48,
      step: 2,
      default: 24,
      help: 'Height of a bar at most, in pixels. Bars are lower when the lanes need the room.',
    },
    {
      kind: 'range',
      key: 'borderRadius',
      label: 'Corner radius',
      min: 0,
      max: 12,
      step: 1,
      default: 0,
      help: 'Rounded corners. At 0 one corner is cut off instead.',
    },
    {
      kind: 'switch',
      key: 'showLabels',
      label: 'Item names',
      default: true,
      help: 'Written in the bar, or beside it when it is too short and there is room.',
    },
    {
      kind: 'switch',
      key: 'formatValue',
      label: 'Unit',
      default: false,
      value: code('(value) => `${value} ms`', (value: number) => `${value} ms`),
      help: 'A formatter for the numbers of a linear axis, such as the trace. Dates follow `locale`.',
    },
    {
      kind: 'select',
      key: 'xAxis.scale',
      label: 'Numbers are',
      options: [
        { value: '', label: 'By their size' },
        { value: 'time', label: 'Timestamps' },
        { value: 'linear', label: 'Quantities' },
      ],
      default: '',
      help: 'Small numbers make a linear axis; dates, text and timestamps make a time axis.',
    },
    SHOW_GRID_X,
    { ...LEGEND, help: 'Names the statuses in use.' },
    THEME,
    GLOW,
    SCANLINES,
    ANIMATE,
    ariaLabel('Incidents and deploys on 12 March 2026'),
  ],
  dataKey: 'data',
  dataLabel: 'Lanes',
  dataShape:
    'An array of { "label", "items" } lanes. An item has a "start" and an "end": text such as "2026-03-12T09:30", a day or a number. "label", "status", "progress" (0 to 1), "theme" and "color" are optional.',
  presets: [
    {
      id: 'incidents',
      label: 'Incidents',
      value: INCIDENTS,
      controls: {
        ...NONE,
        now: '2026-03-12T14:20',
        statuses: true,
        ariaLabel: 'Incidents and deploys on 12 March 2026',
      },
    },
    {
      id: 'plan',
      label: 'Plan',
      value: PLAN,
      controls: {
        ...NONE,
        now: '2026-04-25',
        statuses: true,
        annotations: true,
        ariaLabel: 'Launch plan, April and May 2026',
      },
    },
    {
      id: 'trace',
      label: 'Trace',
      value: TRACE,
      controls: {
        ...NONE,
        statuses: false,
        formatValue: true,
        ariaLabel: 'Spans of a checkout request, in milliseconds',
      },
    },
    {
      id: 'uptime',
      label: 'Uptime',
      value: UPTIME,
      controls: { ...NONE, statuses: true, ariaLabel: 'Uptime by service, six weeks of 2026' },
    },
  ],
  validate: validateLanes,
  height: 340,
  fixed: { responsive: true },
  accessibility: [
    'Each item is announced with its lane, its name, when it starts and ends, how long it takes, its status and its progress.',
    'One tab stop per chart. Left and right move along a lane, up and down go to the closest item of the next lane. Home and End jump to the first and last item, Enter or Space activates, Escape dismisses the tooltip.',
    TABLE,
    MOTION,
    'A status is named in the legend, the tooltip and the table. Running items are striped and milestones are diamonds, so neither depends on colour.',
  ],
};
