/**
 * CyberCore Charts - Constants
 * Named constants for layout, positioning, and animation values.
 * The groups are separate exports: a bundler cannot drop members of one object.
 */

/** Default padding for charts */
export const DEFAULT_PADDING = { top: 20, right: 20, bottom: 40, left: 50 } as const;

/** Legend positioning */
export const LEGEND = {
  ITEM_SPACING: 100,
  ICON_SIZE: 12,
  TOP_MARGIN: 15,
  RIGHT_MARGIN: 20,
  ICON_TEXT_GAP: 8,
} as const;

/** Tooltip positioning */
export const TOOLTIP = {
  OFFSET_X: 15,
  OFFSET_Y: 10,
  BOUNDARY_THRESHOLD: 10,
} as const;

/** Animation defaults */
export const ANIMATION = {
  DEFAULT_DURATION: 800,
  DEFAULT_STAGGER: 50,
  DEFAULT_DELAY: 0,
} as const;

/**
 * Layout constants for chart elements
 */
export const LAYOUT = { DEFAULT_PADDING, LEGEND, TOOLTIP, ANIMATION } as const;
