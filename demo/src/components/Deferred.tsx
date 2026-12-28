import { useEffect, useState } from 'react';

import { whenIdle } from '../lib/idle';

import type { ReactNode } from 'react';

interface DeferredProps {
  children: ReactNode;
  /** Loads the code of the children. The next chart waits for it, or all of them mount at once. */
  load?: () => Promise<unknown>;
}

/**
 * Mounts a chart once the browser is idle. The parent owns the height, so
 * nothing moves when the chart arrives.
 */
function Deferred({ children, load }: DeferredProps) {
  const [ready, setReady] = useState(false);

  useEffect(
    () =>
      whenIdle(async () => {
        await load?.();
        setReady(true);
      }),
    [load]
  );

  return ready ? children : <div className="site-deferred" aria-hidden="true" />;
}

export default Deferred;
