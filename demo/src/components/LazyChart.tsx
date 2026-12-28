import { lazy, Suspense } from 'react';

import Deferred from './Deferred';

import type { ChartSlug } from '../routes';

const load = () => import('./AnyChart');
const AnyChart = lazy(load);

interface LazyChartProps {
  type: ChartSlug;
  options: Record<string, unknown>;
}

/**
 * A chart further down the page: its code and its drawing both wait until the
 * browser is idle. The parent owns the height, so nothing moves.
 */
function LazyChart(props: LazyChartProps) {
  return (
    <Deferred load={load}>
      <Suspense fallback={<div className="site-deferred" aria-hidden="true" />}>
        <AnyChart {...props} />
      </Suspense>
    </Deferred>
  );
}

export default LazyChart;
