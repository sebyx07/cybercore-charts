/**
 * CyberCore Charts - Export
 * Turns a live chart into a file that stands alone: what tokens and
 * stylesheets do on the page is written into the markup.
 */

import { clamp } from './math';
import { createSVGElement, svgToString } from './svg';

import type { DownloadOptions, ExportOptions } from '../types';

/** Presentation attributes a token or a stylesheet decides on the page */
const PRESENTATION = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stop-color',
  'opacity',
  'filter',
  'font-family',
  'font-size',
  'font-weight',
];

/**
 * `rgba()` form of a colour that tools outside browsers may not read: what `color-mix()`, `oklch()`
 * and relative colours compute to. Any other value comes back as it is.
 */
function toRGB(value: string): string {
  if (!/^(color|(ok)?l(ab|ch))\(/.test(value)) {
    return value;
  }
  // The browser converts every colour it knows to sRGB when it mixes
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = `color-mix(in srgb, ${value}, ${value})`;
  const [, space, r, g, b, alpha] = getComputedStyle(probe).color.split(/[ ()/]+/);
  probe.remove();
  if (space !== 'srgb') {
    return value;
  }
  const channels = [r, g, b].map((c) => Math.round(clamp(Number(c) || 0, 0, 1) * 255));
  return `rgba(${[...channels, alpha || 1].join(', ')})`;
}

/** Writes the computed look of an element and its children into their clones */
function bake(source: Element, copy: SVGElement, inherited: string[]): void {
  const computed = getComputedStyle(source);
  const values = PRESENTATION.map((name, i) => {
    const inline = copy.style.getPropertyValue(name);
    // Entry animations transition opacity: the inline value is where they end
    const value = (name === 'opacity' && inline) || toRGB(computed.getPropertyValue(name));
    if (value && (inline || copy.hasAttribute(name) || value !== inherited[i])) {
      copy.style.removeProperty(name);
      copy.setAttribute(name, value);
    }
    return value;
  });
  copy.style.removeProperty('transition');
  [...source.children].forEach((child, i) => bake(child, copy.children[i] as SVGElement, values));
}

/** Markup of a chart with every colour and font resolved, so it looks the same outside the page */
export function standaloneSVG(svg: SVGSVGElement): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  bake(svg, copy, []);
  return svgToString(copy);
}

/**
 * A chart, or the ref handle of a React component
 */
export interface ExportableChart {
  getSVG(): SVGSVGElement;
  toSVG(): string;
}

/** Colours to paint behind the chart, bottom first: the one asked for, or what the page shows */
function backgroundsOf(svg: SVGSVGElement, background?: string): string[] {
  const colors: string[] = [];
  if (background) {
    // In the page for a moment, so `var()` resolves as it does for the chart
    const probe = svg.appendChild(createSVGElement('g'));
    probe.style.color = background;
    // The browser drops what is not a colour, a resource included
    colors.push(probe.style.color ? getComputedStyle(probe).color : 'none');
    probe.remove();
  }
  for (let el: Element | null = svg; el && !background; el = el.parentElement) {
    colors.unshift(getComputedStyle(el).backgroundColor);
  }
  return colors.map(toRGB);
}

/** Markup of a chart on its background */
function fileMarkup(chart: ExportableChart, background?: string): string {
  const layers = backgroundsOf(chart.getSVG(), background).map((fill) => {
    const layer = createSVGElement('rect', { width: '100%', height: '100%', fill });
    return svgToString(layer);
  });
  return chart.toSVG().replace(/<defs[^>]*\/>|<\/defs>/, (end) => end + layers.join(''));
}

/**
 * Draws a chart as a PNG image that looks like the page. Nothing is requested from the network;
 * web fonts of the page cannot be used in an image, so text falls back to an installed font of
 * the same stack.
 * @param chart - The chart, or the ref handle of a React component
 * @throws Error if the image is too large for the browser
 *
 * @example
 * ```ts
 * const blob = await toPNG(chart, { scale: 3 });
 * ```
 */
export async function toPNG(
  chart: ExportableChart,
  { scale = 2, background }: ExportOptions = {}
): Promise<Blob> {
  const svg = chart.getSVG();
  // An off-screen canvas: the chart itself stays SVG
  const canvas = document.createElement('canvas');
  canvas.width = Number(svg.getAttribute('width')) * scale;
  canvas.height = Number(svg.getAttribute('height')) * scale;
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(fileMarkup(chart, background))}`;
  await image.decode();
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) =>
      blob
        ? resolve(blob)
        : reject(new Error(`Cannot draw ${canvas.width}x${canvas.height} pixels; change the scale`))
    )
  );
}

/**
 * Saves a chart as a file on the user's device.
 * @param chart - The chart, or the ref handle of a React component
 * @param filename - Name of the file; the extension is added when missing
 * @param options - `format` when the name does not say it, and the options of `toPNG()`
 *
 * @example
 * ```ts
 * await downloadChart(chart, 'revenue.svg');
 * await downloadChart(chart, 'revenue', { format: 'png', scale: 3 });
 * ```
 */
export async function downloadChart(
  chart: ExportableChart,
  filename = 'chart',
  options: DownloadOptions = {}
): Promise<void> {
  const { format = filename.endsWith('.svg') ? 'svg' : 'png' } = options;
  const blob =
    format === 'svg'
      ? new Blob([fileMarkup(chart, options.background)], { type: 'image/svg+xml' })
      : await toPNG(chart, options);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename.endsWith(`.${format}`) ? filename : `${filename}.${format}`;
  link.click();
  // The browser reads the file after the click returns
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
