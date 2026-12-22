/**
 * CyberCore Charts - Label Formatting
 * Locale-aware number/date formatting and label fitting.
 */

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * Formats a number for display: grouping and at most two decimals. A number too small for those
 * keeps three significant digits instead of reading "0".
 * @param locale - BCP 47 locale; the runtime default when omitted
 */
export function formatNumber(value: number, locale?: string): string {
  if (!Number.isFinite(value)) {
    return '';
  }
  const small = value !== 0 && Math.abs(value) < 0.01;
  const key = `${locale} ${small}`;
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(
      locale,
      small ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2 }
    );
    numberFormats.set(key, format);
  }
  return format.format(value);
}

/**
 * Formats a date (or epoch milliseconds) as a short calendar date; an invalid one is empty.
 * @param locale - BCP 47 locale; the runtime default when omitted
 */
export function formatDate(value: Date | number, locale?: string): string {
  return dateText(value, locale);
}

/** How much of the time a date needs: none, minutes or seconds */
export type Clock = 0 | 1 | 2;

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

/**
 * Text of a date with the time that `clock` asks for; an invalid one is empty.
 * @param tick - Short form for an axis: 'time' alone, or 'day' and time
 */
export function dateText(
  value: Date | number,
  locale?: string,
  clock: Clock = 0,
  tick?: 'time' | 'day'
): string {
  if (Number.isNaN(Number(value))) {
    return '';
  }
  const key = `${locale} ${clock} ${tick}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(
      locale,
      tick
        ? {
            ...(tick === 'day' ? { month: 'short', day: 'numeric' } : {}),
            ...TIME,
            second: clock === 2 ? '2-digit' : undefined,
          }
        : clock
          ? { dateStyle: 'medium', timeStyle: clock === 2 ? 'medium' : 'short' }
          : { year: 'numeric', month: 'short', day: 'numeric' }
    );
    dateFormats.set(key, format);
  }
  return format.format(value);
}

/** Average glyph width relative to font size, for monospace-ish chart fonts */
const GLYPH_WIDTH = 0.6;

/** Estimated rendered width of a label, in pixels */
export function textWidth(text: string, fontSize: number): number {
  return Array.from(text).length * fontSize * GLYPH_WIDTH;
}

/** Estimated width of the widest of several labels, in pixels */
export function widestText(texts: string[], fontSize: number): number {
  return texts.reduce((widest, text) => Math.max(widest, textWidth(text, fontSize)), 0);
}

/**
 * Shortens a label so it fits in `maxWidth` pixels, ending it with an
 * ellipsis when cut. Widths are estimated (no layout pass), so the result
 * is stable in SSR, tests and detached nodes.
 */
export function fitLabel(text: string, maxWidth: number, fontSize: number): string {
  const maxChars = Math.floor(maxWidth / (fontSize * GLYPH_WIDTH));
  const chars = Array.from(text);
  if (chars.length <= maxChars) {
    return text;
  }
  return maxChars <= 1 ? '…' : `${chars.slice(0, maxChars - 1).join('')}…`;
}
