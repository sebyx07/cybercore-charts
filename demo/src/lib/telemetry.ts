import { randomStep } from '../data/samples';

import type { DataPoint, HeatmapCell, TreemapGroup } from '@cybercore-charts/types';

/**
 * The spacecraft behind the dashboard: a seeded simulation, so the page draws
 * the same picture on every load until its clock starts.
 */

export interface Sample {
  /** Mission time in seconds, one sample per second of it. */
  t: number;
  downlink: number;
  uplink: number;
  latency: number;
  loss: number;
}

export type Severity = 'ok' | 'warning' | 'critical';

export interface LogEntry {
  id: number;
  t: number;
  severity: Severity;
  text: string;
}

export interface Incident {
  t: number;
  label: string;
}

/** What the slow half of the dashboard shows: read once a second, not per sample. */
export interface Snapshot {
  t: number;
  latest: Sample;
  reactor: number;
  coolant: number;
  battery: number;
  health: DataPoint[];
  sectors: HeatmapCell[];
  power: TreemapGroup[];
  log: LogEntry[];
  incidents: Incident[];
  status: Severity;
}

/** Samples kept on screen. */
export const WINDOW = 120;
export const LATENCY_LIMIT = 150;
export const LOSS_LIMIT = 4;
export const LINK_CAPACITY = 90;

const SECTORS = ['Bow', 'Bridge', 'Habitat', 'Lab', 'Cargo', 'Drive', 'Stern'];
const BUCKETS = 20;
const BUCKET_SECONDS = 12;
/** Second of each bucket the power draw is read at. */
const POWER_SECOND = 6;
const FLARES = ['Solar flare', 'Debris field', 'Antenna drift', 'Coolant leak'];
/** How long an incident takes to pass, in samples. */
const FLARE_LENGTH = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const round = (value: number, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Seconds as mission time: 754 becomes "T+12:34". */
export function missionTime(t: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(t / 3600);
  return `T+${hours > 0 ? `${pad(hours)}:` : ''}${pad(Math.floor(t / 60) % 60)}:${pad(Math.floor(t % 60))}`;
}

/** The same without the hours, for an axis: "12:34". */
export function axisTime(t: number | string): string {
  return missionTime(Number(t) % 3600).slice(2);
}

/** One sample as a chart point, named by its mission time in tooltips and for screen readers. */
export function pointOf(sample: Sample, id: Exclude<keyof Sample, 't'>): DataPoint {
  return { x: sample.t, y: sample[id], label: missionTime(sample.t) };
}

export class Simulation {
  /** Newest last, at most WINDOW of them. */
  readonly history: Sample[] = [];

  private random = 2077;
  private t = 4210;
  private link = 58;
  private flare: { start: number; label: string } | null = null;
  private flares = 0;
  private sectors: number[][] = [];
  private log: LogEntry[] = [];
  private incidents: Incident[] = [];
  // Kept between snapshots: a chart that is handed the same array has nothing to draw.
  private cells: HeatmapCell[] = [];
  private power: TreemapGroup[] = [];

  constructor() {
    for (let index = 0; index < WINDOW + BUCKETS * BUCKET_SECONDS; index += 1) {
      // One incident is already on screen when the page opens.
      if (index === WINDOW + BUCKETS * BUCKET_SECONDS - 52) {
        this.trigger();
      }
      this.step();
    }
  }

  private roll(): number {
    const [value, next] = randomStep(this.random);
    this.random = next;
    return value;
  }

  /** Random value around zero, up to `size` either way. */
  private noise(size: number): number {
    return (this.roll() - 0.5) * 2 * size;
  }

  private note(severity: Severity, text: string): void {
    this.log = [{ id: (this.log[0]?.id ?? 0) + 1, t: this.t, severity, text }, ...this.log].slice(
      0,
      6
    );
  }

  /** Rises fast, fades slowly: 0 to 1 over the length of an incident. */
  private stress(): number {
    if (!this.flare) {
      return 0;
    }
    const age = (this.t - this.flare.start) / FLARE_LENGTH;
    return age < 0.2 ? age / 0.2 : clamp(1 - (age - 0.2) / 0.8, 0, 1);
  }

  /** Starts an incident, unless one is still going on. */
  trigger(): boolean {
    if (this.flare) {
      return false;
    }
    const label = FLARES[this.flares % FLARES.length] ?? 'Incident';
    this.flares += 1;
    this.flare = { start: this.t + 1, label };
    this.incidents = [...this.incidents, { t: this.t + 1, label }];
    this.note('critical', `${label}: link degraded`);
    return true;
  }

  /** Advances the mission by one second. */
  step(): Sample {
    this.t += 1;
    const stress = this.stress();
    if (this.flare && this.t - this.flare.start >= FLARE_LENGTH) {
      this.note('ok', `${this.flare.label} passed, link nominal`);
      this.flare = null;
    } else if (!this.flare && this.t % 97 === 0) {
      this.trigger();
    } else if (this.t % 41 === 0) {
      this.note(this.roll() > 0.6 ? 'warning' : 'ok', this.routine());
    }

    this.link = clamp(this.link + this.noise(4) + (62 - this.link) * 0.06, 30, 84);
    const sample: Sample = {
      t: this.t,
      downlink: round(clamp(this.link + this.noise(2.5) - stress * 44, 4, 96), 1),
      uplink: round(clamp(this.link * 0.5 + this.noise(2) - stress * 18, 2, 60), 1),
      latency: round(82 + this.noise(9) + Math.sin(this.t / 14) * 9 + stress * 170),
      loss: round(clamp(0.7 + this.noise(0.5) + stress * 8.5, 0, 12), 2),
    };
    this.history.push(sample);
    if (this.history.length > WINDOW) {
      this.history.shift();
    }
    if ((this.incidents[0]?.t ?? Infinity) < (this.history[0]?.t ?? 0)) {
      this.incidents = this.incidents.slice(1);
    }

    // The slow charts change at different moments, so no single frame pays for both.
    if (this.t % BUCKET_SECONDS === POWER_SECOND) {
      this.power = this.powerDraw(stress);
    }
    if (this.t % BUCKET_SECONDS === 0) {
      this.sectors = [
        ...this.sectors,
        SECTORS.map((_, row) =>
          round(
            clamp(
              26 +
                row * 5 +
                20 * Math.sin((this.t / 60 + row) * 1.3) +
                this.noise(13) +
                stress * 40,
              0,
              100
            )
          )
        ),
      ].slice(-BUCKETS);
      this.cells = this.sectorCells();
    }
    return sample;
  }

  private routine(): string {
    const lines = [
      'Solar array 3 realigned',
      'Crew shift handover',
      'Oxygen scrubber cycled',
      'Star tracker recalibrated',
      'Cargo bay pressure checked',
    ];
    return lines[Math.floor(this.roll() * lines.length)] ?? lines[0] ?? '';
  }

  private sectorCells(): HeatmapCell[] {
    const first = Math.floor(this.t / BUCKET_SECONDS) - this.sectors.length + 1;
    return this.sectors.flatMap((column, index) =>
      column.map((value, row) => ({
        x: axisTime((first + index) * BUCKET_SECONDS),
        y: SECTORS[row] ?? '',
        value,
      }))
    );
  }

  private powerDraw(stress: number): TreemapGroup[] {
    return [
      {
        label: 'Propulsion',
        children: [
          { label: 'Main drive', value: round(410 + Math.sin(this.t / 19) * 40) },
          { label: 'Thrusters', value: 126 },
          { label: 'Gyros', value: 58 },
        ],
      },
      {
        label: 'Crew',
        children: [
          { label: 'Life support', value: 212 },
          { label: 'Habitat', value: 134 },
          { label: 'Medbay', value: 41 },
        ],
      },
      {
        label: 'Systems',
        children: [
          { label: 'Shields', value: round(96 + stress * 260) },
          { label: 'Comms', value: 118 },
          { label: 'Compute', value: 87 },
        ],
      },
    ];
  }

  snapshot(): Snapshot {
    const stress = this.stress();
    const latest = this.history[this.history.length - 1] ?? this.step();
    const slow = (period: number, size: number) => Math.sin(this.t / period) * size;
    const reactor = round(64 + slow(23, 7) + stress * 26);
    const coolant = round(48 + slow(31, 6) + stress * 38);
    const battery = round(78 + slow(47, 9) - stress * 34);
    return {
      t: this.t,
      latest,
      reactor,
      coolant,
      battery,
      health: [
        { x: 'Shields', y: round(88 - stress * 52) },
        { x: 'Comms', y: round(clamp(latest.downlink + 26, 0, 100)) },
        { x: 'Sensors', y: round(84 + slow(17, 6) - stress * 30) },
        { x: 'Thrust', y: round(72 + slow(29, 10)) },
        { x: 'Life support', y: round(95 - stress * 8) },
        { x: 'Power', y: battery },
      ],
      sectors: this.cells,
      power: this.power,
      log: this.log,
      incidents: this.incidents,
      status:
        latest.latency > LATENCY_LIMIT || latest.loss > LOSS_LIMIT
          ? 'critical'
          : this.flare
            ? 'warning'
            : 'ok',
    };
  }
}
