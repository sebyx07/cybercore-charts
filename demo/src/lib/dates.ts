/** Dates in the data editors: JSON has none, so they are typed as ISO text. */

const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;

/** "2026-03-01" or "2026-03-01T09:30" as local time, or null. */
export function parseLocalDate(text: unknown): Date | null {
  const match = typeof text === 'string' ? ISO.exec(text) : null;
  if (!match) {
    return null;
  }
  const [year = 0, month = 1, day = 1, hours = 0, minutes = 0] = match
    .slice(1)
    .map((part) => Number(part ?? 0));
  const date = new Date(year, month - 1, day, hours, minutes);
  return date.getMonth() === month - 1 ? date : null;
}

export function toLocalIso(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return time === '00:00' ? day : `${day}T${time}`;
}

type Row = Record<string, unknown>;

/** Records whose `key` is ISO text, with real dates in its place. */
export function reviveDates(rows: Row[], key: string): Row[] {
  return rows.map((row) => {
    const date = parseLocalDate(row[key]);
    return date ? { ...row, [key]: date } : row;
  });
}

/** The reverse, for a preset shown as JSON. */
export function datesAsText(rows: object[]): Row[] {
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        value instanceof Date ? toLocalIso(value) : (value as unknown),
      ])
    )
  );
}
