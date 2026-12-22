/**
 * CyberCore Charts - Theme Tokens
 * Maps chart colours onto cybercore-css custom properties. Every colour is a
 * `var(--token, fallback)` string: with cybercore-css on the page the chart
 * follows its palette, `[data-theme]` accent and `[data-contrast]` overrides
 * live (no re-render needed); without it the built-in neon fallback applies.
 */

import type { ChartTheme } from '../types';

type Hue = Exclude<ChartTheme, 'accent'>;

/** Shade of a theme colour: light (300), base (500) or dark (700) */
export type ThemeShade = 'light' | 'base' | 'dark';

const SHADE_STEP: Record<ThemeShade, 300 | 500 | 700> = { light: 300, base: 500, dark: 700 };
const ACCENT_TOKEN: Record<ThemeShade, string> = {
  light: '--color-accent-light',
  base: '--color-accent',
  dark: '--color-accent-dark',
};

/**
 * Theme hues without cybercore-css: the shades of `cyberColors` that charts read. Written out here
 * so that importing one chart leaves the full palette out of the bundle; tests/theme.test.ts
 * compares the two.
 */
const FALLBACK: Record<Hue, Record<300 | 500 | 700, string>> = {
  cyan: { 300: '#4dffff', 500: '#00f0ff', 700: '#0098a8' },
  magenta: { 300: '#ff4dae', 500: '#ff00aa', 700: '#a8006e' },
  green: { 300: '#4dffb9', 500: '#00ff88', 700: '#00a858' },
  yellow: { 300: '#fff74d', 500: '#f0ff00', 700: '#98a800' },
};

function cssVar(token: string, fallback: string): string {
  return `var(${token}, ${fallback})`;
}

/**
 * Colour for a chart theme. 'accent' reads the cybercore-css accent tokens;
 * named hues read `--cyber-<hue>-<step>`.
 */
export function themeColor(theme: ChartTheme = 'accent', shade: ThemeShade = 'base'): string {
  const step = SHADE_STEP[shade];
  if (theme === 'accent') {
    return cssVar(ACCENT_TOKEN[shade], FALLBACK.cyan[step]);
  }
  const hue: Hue = Object.keys(FALLBACK).includes(theme) ? theme : 'cyan';
  return cssVar(`--cyber-${hue}-${step}`, FALLBACK[hue][step]);
}

/**
 * Categorical series palette, in fixed order. The order keeps neighbouring
 * series apart under protanopia and deuteranopia (adjacent OKLab ΔE ≥ 9 on
 * the void surface, checked with both the built-in and cybercore-css values).
 */
export const SERIES_PALETTE: ReadonlyArray<{ token: string; fallback: string }> = [
  { token: '--cyber-cyan-500', fallback: FALLBACK.cyan[500] },
  { token: '--cyber-magenta-500', fallback: FALLBACK.magenta[500] },
  { token: '--cyber-yellow-500', fallback: FALLBACK.yellow[500] },
  { token: '--cyber-violet-500', fallback: '#a35cff' },
  { token: '--cyber-green-500', fallback: FALLBACK.green[500] },
  { token: '--cyber-amber-500', fallback: '#ffb000' },
];

/**
 * Colour of the series at `index`. Starts at the given theme's hue (cyan for
 * 'accent') and repeats after the palette ends rather than inventing hues.
 */
export function seriesColor(index: number, startTheme: ChartTheme = 'accent'): string {
  const startToken = `--cyber-${startTheme}-500`;
  const start = Math.max(
    0,
    SERIES_PALETTE.findIndex((entry) => entry.token === startToken)
  );
  const entry = SERIES_PALETTE[(start + index) % SERIES_PALETTE.length];
  return cssVar(entry.token, entry.fallback);
}

/**
 * Non-data colours, mapped to cybercore-css semantic tokens. High-contrast
 * mode in cybercore-css raises text and border tokens, so charts follow it.
 */
export const uiColors = {
  /** Tick labels, legend text */
  text: cssVar('--color-text-secondary', '#dee2e6'),
  /** Secondary labels */
  textMuted: cssVar('--color-text-muted', '#adb5bd'),
  /** Axis lines */
  axis: cssVar('--color-border-strong', 'rgba(173, 181, 189, 0.4)'),
  /** Grid lines */
  grid: cssVar('--color-border-default', 'rgba(108, 117, 125, 0.2)'),
  /** Chart surface */
  background: cssVar('--color-bg-primary', '#06061a'),
  /** Tooltip surface */
  tooltipBg: cssVar('--color-bg-elevated', 'rgba(10, 10, 30, 0.95)'),
  /** Tooltip border */
  tooltipBorder: cssVar('--color-border-accent', 'rgba(0, 240, 255, 0.3)'),
  /** Tooltip text */
  tooltipText: cssVar('--color-text-primary', '#e9ecef'),
  /** Keyboard focus ring */
  focus: cssVar('--focus-ring-color', '#ffffff'),
  /** Chart typeface */
  font: cssVar('--font-mono', "'JetBrains Mono', 'Fira Code', monospace"),
} as const;

/**
 * Accepts colour strings only (hex, names, rgb()/hsl(), var()). Rejects
 * anything that could close a CSS declaration or load a resource.
 */
export function safeColor(value: string, fallback = 'currentColor'): string {
  return /^[#\w\s(),.%/+-]+$/.test(value) && !/url\s*\(/i.test(value) ? value : fallback;
}

function matchesMedia(query: string): boolean {
  return typeof matchMedia === 'function' && matchMedia(query).matches;
}

/** Whether an element is inside a match of `selector`, also one around the shadow tree it is in */
function isInside(element: Element, selector: string): boolean {
  for (let el: Element | undefined = element; el; el = (el.getRootNode() as ShadowRoot).host) {
    if (el.closest(selector)) {
      return true;
    }
  }
  return false;
}

/** Reduced motion from the OS or a cybercore-css `[data-motion="reduce"]` ancestor */
export function prefersReducedMotion(element: Element): boolean {
  return (
    matchesMedia('(prefers-reduced-motion: reduce)') || isInside(element, '[data-motion="reduce"]')
  );
}

function forcedColors(): boolean {
  return matchesMedia('(forced-colors: active)');
}

/** High contrast from the OS, forced colours or a cybercore-css `[data-contrast="high"]` ancestor */
export function prefersHighContrast(element: Element): boolean {
  return (
    matchesMedia('(prefers-contrast: more)') ||
    forcedColors() ||
    isInside(element, '[data-contrast="high"]')
  );
}

/**
 * System colour of the tokens charts read. Neighbours in SERIES_PALETTE differ, and the grid (also
 * the track of a gauge) is none of the series colours.
 */
const SYSTEM_COLORS =
  '--color-accent:LinkText;' +
  '--color-accent-dark:LinkText;' +
  '--cyber-cyan-500:LinkText;' +
  '--cyber-cyan-700:LinkText;' +
  '--cyber-magenta-500:GrayText;' +
  '--cyber-magenta-700:GrayText;' +
  '--cyber-green-500:CanvasText;' +
  '--cyber-green-700:CanvasText;' +
  '--cyber-yellow-500:CanvasText;' +
  '--cyber-yellow-700:CanvasText;' +
  '--cyber-violet-500:LinkText;' +
  '--cyber-amber-500:GrayText;' +
  '--color-text-primary:CanvasText;' +
  '--color-text-secondary:CanvasText;' +
  '--color-text-muted:CanvasText;' +
  '--color-border-strong:CanvasText;' +
  '--color-border-default:color-mix(in srgb,CanvasText,Canvas);' +
  '--color-bg-primary:Canvas;' +
  '--focus-ring-color:Highlight;';

/**
 * Forced colours (Windows contrast themes) replace the page's colours, but not the paint of SVG
 * shapes: a light system theme would show the chart's light text on a light page. Points the
 * tokens at system colours, for the chart and for any stylesheet that reads them.
 */
export function applySystemColors(svg: SVGSVGElement): void {
  if (forcedColors()) {
    svg.style.cssText += SYSTEM_COLORS;
  }
}
