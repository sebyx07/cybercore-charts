import { useEffect, useState } from 'react';

import { whenIdle } from '../lib/idle';

import type { ReactNode } from 'react';

/**
 * Mounts a chart once the browser is idle. The parent owns the height, so
 * nothing moves when the chart arrives.
 */
function Deferred({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => whenIdle(() => setReady(true)), []);

  return ready ? children : <div className="site-deferred" aria-hidden="true" />;
}

export default Deferred;
