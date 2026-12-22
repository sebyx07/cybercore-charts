/**
 * CyberCore Charts - Entry Motion
 * How marks get from their first look to their final one.
 */

import { cssEasing } from '../utils/math';

import type { AnimationConfig } from '../types';

/** Styles by the names CSS gives them */
type Look = Record<string, string>;

/** Duration and easing of a CSS transition. Without an easing the browser uses its own */
export function timing({ duration, easing }: AnimationConfig): string {
  return `${duration}ms${easing ? ` ${cssEasing(easing)}` : ''}`;
}

/**
 * Shows an element with one look and moves it to another one with the next frame.
 * @param nextFrame - The chart's own frame queue, which ends with the chart
 */
export function playEntry(
  { style }: SVGElement,
  from: Look,
  to: Look,
  animation: AnimationConfig,
  delay: number,
  nextFrame: (run: () => void) => void
): void {
  const wear = (look: Look) => {
    for (const [property, value] of Object.entries(look)) {
      style.setProperty(property, value);
    }
  };
  const properties = Object.keys(to).map((property) => `${property} ${timing(animation)}`);
  wear({ ...from, transition: properties.join(', '), 'transition-delay': `${delay}ms` });
  nextFrame(() => wear(to));
}

/** Looks of a mark that fades in, and of one that grows while it does */
export const HIDDEN = { opacity: '0' };
export const SHOWN = { opacity: '1' };
export const SHRUNK = { opacity: '0', transform: 'scale(0)' };
export const GROWN = { opacity: '1', transform: 'scale(1)' };
