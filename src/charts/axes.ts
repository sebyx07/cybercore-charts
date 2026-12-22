/**
 * CyberCore Charts - Axis Titles
 * The `label` of an axis, drawn the same on every chart with an x and a y axis.
 */

import { fitLabel } from '../utils/format';
import { createText } from '../utils/svg';
import { uiColors } from '../utils/theme';

import type { AxisConfig } from '../types';

const FONT_SIZE = 12;

/**
 * Titles of the axes that are shown, in plot coordinates: the y axis is named above its end, the x
 * axis below its end.
 */
export function axisTitles(
  xAxis: AxisConfig,
  yAxis: AxisConfig,
  width: number,
  height: number,
  prefix: string
): SVGTextElement[] {
  const title = ({ show, label }: AxisConfig, x: number, y: number, textAnchor: 'start' | 'end') =>
    show && label
      ? [
          createText(x, y, fitLabel(label, width, FONT_SIZE), {
            fill: uiColors.text,
            fontSize: FONT_SIZE,
            textAnchor,
            className: `${prefix}__axis-label`,
            title: label,
          }),
        ]
      : [];
  return [...title(yAxis, 0, -10, 'start'), ...title(xAxis, width, height + 32, 'end')];
}
