import { useCallback, useEffect, useState } from 'react';

import { whenIdle } from '../lib/idle';

import type { ReactNode } from 'react';

interface DeferredProps {
  children: ReactNode;
  /** Loads the code of the children. The next chart waits for it, or all of them mount at once. */
  load?: () => Promise<unknown>;
}

/** Charts on the page whose code did not load: when one of them gets it, the others ask again. */
const failed = new Set<() => void>();

/**
 * Mounts a chart once the browser is idle. The parent owns the height, so
 * nothing moves when the chart arrives, or when its code does not.
 */
function Deferred({ children, load }: DeferredProps) {
  const [state, setState] = useState<'waiting' | 'ready' | 'failed' | 'retrying'>('waiting');
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setState('retrying');
    setAttempt((count) => count + 1);
  }, []);

  useEffect(() => {
    let mounted = true;
    const cancel = whenIdle(async () => {
      const loaded = await Promise.resolve(load?.()).then(
        () => true,
        () => false
      );
      if (!mounted) {
        return;
      }
      setState(loaded ? 'ready' : 'failed');
      if (loaded) {
        failed.forEach((again) => again());
        failed.clear();
      } else {
        failed.add(retry);
      }
    });
    return () => {
      mounted = false;
      failed.delete(retry);
      cancel();
    };
  }, [load, attempt, retry]);

  if (state === 'ready') {
    return children;
  }
  if (state === 'waiting') {
    return <div className="site-deferred" aria-hidden="true" />;
  }
  return (
    <div className="site-deferred site-deferred--failed">
      <p>This chart did not load.</p>
      <button type="button" className="cyber-btn cyber-btn--sm" onClick={retry}>
        {state === 'retrying' ? 'Trying again' : 'Try again'}
      </button>
    </div>
  );
}

export default Deferred;
