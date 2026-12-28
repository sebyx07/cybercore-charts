/**
 * CyberCore Charts - SVG Utilities
 * Helper functions for creating and manipulating SVG elements
 */

import { getThemeColor } from './colors';
import { safeColor, themeColor } from './theme';

import type { ChartTheme, Point, GlowConfig } from '../types';

// ============================================================================
// SVG Namespace
// ============================================================================

const SVG_NS = 'http://www.w3.org/2000/svg';

// ============================================================================
// Element Creation
// ============================================================================

/**
 * Create an SVG element with attributes
 */
export function createSVGElement<K extends keyof SVGElementTagNameMap>(
  tagName: K,
  attributes?: Record<string, string | number | undefined>
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tagName);
  if (attributes) {
    setAttributes(element, attributes);
  }
  return element;
}

/** Strength of the glow close to a mark, and of the wide one around it */
const GLOW_EDGE = 0.9;
const GLOW_WIDE = 0.6;

/** Paint properties that may carry CSS custom properties */
const PAINT_PROPERTIES = new Set(['fill', 'stroke', 'stop-color', 'flood-color']);

function setAttribute(element: Element, name: string, value: string | number | undefined): void {
  if (value === undefined) {
    return;
  }
  if (typeof value === 'string' && value.startsWith('var(') && PAINT_PROPERTIES.has(name)) {
    (element as SVGElement).style.setProperty(name, safeColor(value));
  } else {
    element.setAttribute(name, String(value));
  }
}

/**
 * Set multiple attributes on an element.
 * Paint values written as `var(--token, fallback)` go to the inline style,
 * since presentation attributes do not resolve custom properties.
 */
export function setAttributes(
  element: Element,
  attributes: Record<string, string | number | undefined>
): void {
  for (const name of Object.keys(attributes)) {
    setAttribute(element, name, attributes[name]);
  }
}

/**
 * Create the root SVG element for a chart
 */
export function createSVGRoot(
  width: number,
  height: number,
  options: {
    classPrefix?: string;
    ariaLabel?: string;
    viewBox?: string;
  } = {}
): SVGSVGElement {
  const { classPrefix = 'cyber-chart', ariaLabel, viewBox } = options;

  return createSVGElement('svg', {
    width,
    height,
    viewBox: viewBox || `0 0 ${width} ${height}`,
    class: classPrefix,
    role: 'img',
    'aria-label': ariaLabel,
    // Geometry is computed left-to-right; keep text anchors stable in RTL pages
    direction: 'ltr',
    xmlns: SVG_NS,
  });
}

/**
 * Create a group element
 */
export function createGroup(className?: string, transform?: string): SVGGElement {
  return createSVGElement('g', {
    class: className,
    transform,
  });
}

/** Group of marks that say nothing new: hidden from screen readers and from the pointer */
export function createOverlay(className: string, transform?: string): SVGGElement {
  const group = createGroup(className, transform);
  setAttributes(group, { 'aria-hidden': 'true', 'pointer-events': 'none' });
  return group;
}

// ============================================================================
// Path Helpers
// ============================================================================

/**
 * Convert points to a linear path string
 */
export function pointsToPath(points: Point[], close: boolean = false): string {
  if (points.length === 0) {
    return '';
  }

  const first = points[0];
  let path = `M ${first.x} ${first.y}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    path += ` L ${p.x} ${p.y}`;
  }

  if (close) {
    path += ' Z';
  }

  return path;
}

/** Look of a shape, by the names of the options */
interface ShapeStyle {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  strokeLinecap?: 'butt' | 'round' | 'square';
  strokeLinejoin?: 'miter' | 'round' | 'bevel';
  strokeDasharray?: string;
  rx?: number;
  ry?: number;
  fontSize?: number | string;
  fontFamily?: string;
  fontWeight?: string | number;
  textAnchor?: 'start' | 'middle' | 'end';
  dominantBaseline?: 'auto' | 'middle' | 'hanging' | 'alphabetic';
  className?: string;
  opacity?: number;
}

/** Attribute of each option of a shape: `strokeWidth` becomes `stroke-width`. Filled on first use */
const attributeOf: Partial<Record<keyof ShapeStyle, string>> = { className: 'class' };

/** Creates an element from its geometry and its look. An undefined option has its default */
function createShape<K extends 'path' | 'circle' | 'rect' | 'line' | 'text'>(
  tagName: K,
  geometry: Record<string, string | number>,
  defaults: ShapeStyle,
  style: ShapeStyle
): SVGElementTagNameMap[K] {
  const element = createSVGElement(tagName, geometry);
  for (const name of Object.keys({ ...defaults, ...style }) as Array<keyof ShapeStyle>) {
    attributeOf[name] ??= name.replace(/[A-Z]/, (letter) => `-${letter.toLowerCase()}`);
    setAttribute(element, attributeOf[name], style[name] ?? defaults[name]);
  }
  return element;
}

/**
 * Create a path element from a path string
 */
export function createPath(
  d: string,
  options: Pick<
    ShapeStyle,
    | 'stroke'
    | 'strokeWidth'
    | 'fill'
    | 'className'
    | 'strokeLinecap'
    | 'strokeLinejoin'
    | 'strokeDasharray'
    | 'opacity'
  > = {}
): SVGPathElement {
  return createShape(
    'path',
    { d },
    {
      stroke: 'currentColor',
      strokeWidth: 2,
      fill: 'none',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
    options
  );
}

/**
 * Create an area path (line with fill below)
 */
export function createAreaPath(
  points: Point[],
  baselineY: number,
  options: {
    fill?: string;
    opacity?: number;
    className?: string;
  } = {}
): SVGPathElement {
  if (points.length === 0) {
    return createPath('');
  }

  const { fill = 'currentColor', opacity = 0.3, className } = options;
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];

  // Create path: start at first point, draw line, then drop to baseline and back
  let d = `M ${firstPoint.x} ${baselineY}`;
  d += ` L ${firstPoint.x} ${firstPoint.y}`;

  for (let i = 1; i < points.length; i++) {
    const point = points[i];
    d += ` L ${point.x} ${point.y}`;
  }

  d += ` L ${lastPoint.x} ${baselineY}`;
  d += ' Z';

  return createSVGElement('path', {
    d,
    fill,
    opacity,
    stroke: 'none',
    class: className,
  });
}

// ============================================================================
// Shape Helpers
// ============================================================================

/**
 * Create a circle element
 */
export function createCircle(
  cx: number,
  cy: number,
  r: number,
  options: {
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
    className?: string;
    opacity?: number;
  } = {}
): SVGCircleElement {
  return createShape('circle', { cx, cy, r }, { fill: 'currentColor' }, options);
}

/**
 * Create a rectangle element
 */
export function createRect(
  x: number,
  y: number,
  width: number,
  height: number,
  options: {
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
    rx?: number;
    ry?: number;
    className?: string;
    opacity?: number;
  } = {}
): SVGRectElement {
  return createShape('rect', { x, y, width, height }, { fill: 'currentColor' }, options);
}

/**
 * Create a line element
 */
export function createLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options: {
    stroke?: string;
    strokeWidth?: number;
    strokeDasharray?: string;
    className?: string;
    opacity?: number;
  } = {}
): SVGLineElement {
  return createShape(
    'line',
    { x1, y1, x2, y2 },
    { stroke: 'currentColor', strokeWidth: 1 },
    options
  );
}

/**
 * Create a text element
 */
export function createText(
  x: number,
  y: number,
  content: string,
  options: {
    fill?: string;
    fontSize?: number | string;
    fontFamily?: string;
    fontWeight?: string | number;
    textAnchor?: 'start' | 'middle' | 'end';
    dominantBaseline?: 'auto' | 'middle' | 'hanging' | 'alphabetic';
    className?: string;
    opacity?: number;
    /** Full text shown on hover, for labels shortened to fit */
    title?: string;
  } = {}
): SVGTextElement {
  const { title, ...style } = options;
  const text = createShape(
    'text',
    { x, y },
    { fill: 'currentColor', fontSize: 12, textAnchor: 'middle', dominantBaseline: 'middle' },
    style
  );

  if (title !== undefined && title !== content) {
    const titleEl = createSVGElement('title');
    titleEl.textContent = title;
    text.appendChild(titleEl);
  }
  text.appendChild(document.createTextNode(content));
  return text;
}

// ============================================================================
// Arc Helpers (for Gauge and Donut charts)
// ============================================================================

/**
 * Describe an arc path
 */
export function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number
): string {
  const startRad = (startAngle - 90) * (Math.PI / 180);
  const endRad = (endAngle - 90) * (Math.PI / 180);

  const x1 = cx + radius * Math.cos(startRad);
  const y1 = cy + radius * Math.sin(startRad);
  const x2 = cx + radius * Math.cos(endRad);
  const y2 = cy + radius * Math.sin(endRad);

  const largeArcFlag = endAngle - startAngle <= 180 ? 0 : 1;

  return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${x2} ${y2}`;
}

/**
 * Describe a donut segment (arc with thickness)
 */
export function describeDonutSegment(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number
): string {
  // A full ring has identical start and end points, which SVG arcs cannot
  // draw; split it into two halves.
  if (endAngle - startAngle >= 360) {
    const mid = startAngle + 180;
    return `${describeDonutSegment(cx, cy, outerRadius, innerRadius, startAngle, mid)} ${describeDonutSegment(cx, cy, outerRadius, innerRadius, mid, startAngle + 360)}`;
  }

  const startRad = (startAngle - 90) * (Math.PI / 180);
  const endRad = (endAngle - 90) * (Math.PI / 180);

  const outerX1 = cx + outerRadius * Math.cos(startRad);
  const outerY1 = cy + outerRadius * Math.sin(startRad);
  const outerX2 = cx + outerRadius * Math.cos(endRad);
  const outerY2 = cy + outerRadius * Math.sin(endRad);

  const innerX1 = cx + innerRadius * Math.cos(endRad);
  const innerY1 = cy + innerRadius * Math.sin(endRad);
  const innerX2 = cx + innerRadius * Math.cos(startRad);
  const innerY2 = cy + innerRadius * Math.sin(startRad);

  const largeArcFlag = endAngle - startAngle <= 180 ? 0 : 1;

  return [
    `M ${outerX1} ${outerY1}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 1 ${outerX2} ${outerY2}`,
    `L ${innerX1} ${innerY1}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${innerX2} ${innerY2}`,
    'Z',
  ].join(' ');
}

// ============================================================================
// Gradient and Filter Definitions
// ============================================================================

/**
 * Create a defs element with common definitions
 */
export function createDefs(): SVGDefsElement {
  return createSVGElement('defs');
}

/**
 * Create a linear gradient
 */
export function createLinearGradient(
  id: string,
  colors: Array<{ offset: string; color: string; opacity?: number }>,
  options: {
    x1?: string;
    y1?: string;
    x2?: string;
    y2?: string;
  } = {}
): SVGLinearGradientElement {
  const { x1 = '0%', y1 = '0%', x2 = '0%', y2 = '100%' } = options;

  const gradient = createSVGElement('linearGradient', { id, x1, y1, x2, y2 });

  for (const stop of colors) {
    const stopEl = createSVGElement('stop', {
      offset: stop.offset,
      'stop-color': stop.color,
      'stop-opacity': stop.opacity,
    });
    gradient.appendChild(stopEl);
  }

  return gradient;
}

/**
 * Create a radial gradient
 */
export function createRadialGradient(
  id: string,
  colors: Array<{ offset: string; color: string; opacity?: number }>,
  options: {
    cx?: string;
    cy?: string;
    r?: string;
    fx?: string;
    fy?: string;
  } = {}
): SVGRadialGradientElement {
  const { cx = '50%', cy = '50%', r = '50%', fx, fy } = options;

  const gradient = createSVGElement('radialGradient', { id, cx, cy, r, fx, fy });

  for (const stop of colors) {
    const stopEl = createSVGElement('stop', {
      offset: stop.offset,
      'stop-color': stop.color,
      'stop-opacity': stop.opacity,
    });
    gradient.appendChild(stopEl);
  }

  return gradient;
}

/**
 * Create a cyberpunk glow filter: a soft halo behind the marks it is applied to, bright at the
 * edge and wide around it. The marks themselves are drawn last and untouched, so their edges stay
 * sharp and their size exact.
 *
 * The region is the whole chart, so one filter can light a group of marks, and a straight line,
 * whose bounding box has no area.
 * @param theme - Colour of the halo with `useThemeColor`; otherwise each mark glows in its own
 * @param config - `blur` sets how far the halo reaches, `intensity` how bright it is
 */
export function createGlowFilter(
  id: string,
  theme: ChartTheme,
  config: GlowConfig = {}
): SVGFilterElement {
  const { intensity = 1, blur = 4, useThemeColor } = config;
  const mark = 'SourceGraphic';
  const filter = createSVGElement('filter', {
    id,
    x: '-50%',
    y: '-50%',
    width: '200%',
    height: '200%',
    filterUnits: 'userSpaceOnUse',
    // The default converts every colour to linear light and back
    'color-interpolation-filters': 'sRGB',
  });
  const add = (
    tag: 'feGaussianBlur' | 'feComposite' | 'feFlood',
    attributes: Record<string, string | number>
  ) => filter.appendChild(createSVGElement(tag, attributes));

  add('feGaussianBlur', { in: mark, stdDeviation: blur / 2, result: 'edge' });
  add('feGaussianBlur', { in: mark, stdDeviation: blur * 2 });
  add('feComposite', {
    in2: 'edge',
    operator: 'arithmetic',
    k2: GLOW_WIDE * intensity,
    k3: GLOW_EDGE * intensity,
    result: 'halo',
  });
  if (useThemeColor) {
    add('feFlood', { 'flood-color': themeColor(theme) });
    add('feComposite', { in2: 'halo', operator: 'in' });
  }
  // Nothing of it shows through a translucent mark
  add('feComposite', { in2: mark, operator: 'out', result: 'halo' });
  add('feComposite', { in: mark, in2: 'halo' });
  return filter;
}

/**
 * Create a drop shadow filter
 */
export function createDropShadowFilter(
  id: string,
  options: {
    dx?: number;
    dy?: number;
    blur?: number;
    color?: string;
    opacity?: number;
  } = {}
): SVGFilterElement {
  const { dx = 0, dy = 2, blur = 4, color = '#000000', opacity = 0.3 } = options;

  const filter = createSVGElement('filter', {
    id,
    x: '-50%',
    y: '-50%',
    width: '200%',
    height: '200%',
  });

  const feDropShadow = createSVGElement('feDropShadow', {
    dx,
    dy,
    'flood-color': color,
    'flood-opacity': opacity,
    stdDeviation: blur,
  });

  filter.appendChild(feDropShadow);
  return filter;
}

/**
 * Create scanlines pattern
 */
export function createScanlinesPattern(id: string, opacity: number = 0.05): SVGPatternElement {
  const pattern = createSVGElement('pattern', {
    id,
    patternUnits: 'userSpaceOnUse',
    width: 4,
    height: 4,
  });

  pattern.appendChild(createLine(0, 0, 4, 0, { stroke: '#000000', strokeWidth: 1, opacity }));
  return pattern;
}

// ============================================================================
// Animation Helpers
// ============================================================================

/**
 * Create an animate element for path morphing
 */
export function createPathAnimation(
  attributeName: string,
  from: string,
  to: string,
  duration: number,
  options: {
    fill?: 'freeze' | 'remove';
    begin?: string;
    calcMode?: 'linear' | 'spline' | 'paced' | 'discrete';
    keySplines?: string;
  } = {}
): SVGAnimateElement {
  const { fill = 'freeze', begin = '0s', calcMode, keySplines } = options;

  return createSVGElement('animate', {
    attributeName,
    from,
    to,
    dur: `${duration}ms`,
    fill,
    begin,
    calcMode,
    keySplines,
  });
}

/**
 * Create a CSS animation keyframes string
 */
export function createAnimationCSS(
  name: string,
  keyframes: Record<string, Record<string, string>>
): string {
  let css = `@keyframes ${name} {\n`;

  for (const [key, props] of Object.entries(keyframes)) {
    css += `  ${key} {\n`;
    for (const [prop, value] of Object.entries(props)) {
      css += `    ${prop}: ${value};\n`;
    }
    css += '  }\n';
  }

  css += '}\n';
  return css;
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Escape HTML special characters to prevent XSS
 */
export function escapeHtml(text: string): string {
  const htmlEscapes: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return text.replace(/[&<>"']/g, (char) => htmlEscapes[char]);
}

/**
 * Clear all children from an element
 */
export function clearElement(element: Element): void {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
}

/**
 * Get element bounding box
 */
export function getBBox(element: SVGGraphicsElement): DOMRect {
  return element.getBBox();
}

/**
 * Convert SVG element to string
 */
export function svgToString(svg: SVGElement): string {
  const serializer = new XMLSerializer();
  // Control characters and halves of a surrogate pair make the whole file unreadable
  return serializer
    .serializeToString(svg)
    .replace(/[^\t\n\r -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
}

/**
 * Create a clip path
 */
export function createClipPath(id: string, shape: SVGElement): SVGClipPathElement {
  const clipPath = createSVGElement('clipPath', { id });
  clipPath.appendChild(shape);
  return clipPath;
}

/**
 * Create a mask
 */
export function createMask(id: string, content: SVGElement): SVGMaskElement {
  const mask = createSVGElement('mask', { id });
  mask.appendChild(content);
  return mask;
}

/**
 * Add theme color to an element
 */
export function applyThemeColor(
  element: SVGElement,
  theme: ChartTheme,
  property: 'stroke' | 'fill' = 'stroke'
): void {
  element.setAttribute(property, getThemeColor(theme));
}

/**
 * Add glow filter reference to an element
 */
export function applyGlowFilter(element: SVGElement, filterId: string): void {
  element.setAttribute('filter', `url(#${filterId})`);
}
