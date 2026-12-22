/**
 * Types for `<cyber-chart>` in React's JSX. Types only: nothing to load.
 *
 *   import type {} from 'cybercore-charts/element/jsx';
 *
 * React 19 sets objects as properties, so `data={points}` works. React 18
 * turns them into text: use `cybercore-charts/react` there.
 */

import type { CyberChartElement, CyberChartEventMap, CyberChartProperties } from './index';
import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type CyberChartJSXProps = DetailedHTMLProps<HTMLAttributes<CyberChartElement>, CyberChartElement> &
  Partial<CyberChartProperties> & {
    [K in keyof CyberChartEventMap as `on${K}`]?: (event: CyberChartEventMap[K]) => void;
  };

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'cyber-chart': CyberChartJSXProps;
    }
  }
}
