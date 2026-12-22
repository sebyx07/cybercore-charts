import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import type { RefObject } from 'react';

/** Time a page gets to load before its feed starts. */
const SETTLE_MS = 2500;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(listener: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

/** True while the visitor asks for reduced motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  );
}

/**
 * The on/off state of a live data feed. It starts on, unless the visitor asks
 * for reduced motion; their own choice on the switch then wins either way.
 */
export function useLiveToggle(): [boolean, (live: boolean) => void] {
  const reducedMotion = useReducedMotion();
  const [choice, setChoice] = useState<boolean | null>(null);
  const setLive = useCallback((live: boolean) => setChoice(live), []);
  return [choice ?? !reducedMotion, setLive];
}

/**
 * Calls `tick` every `intervalMs` while `enabled` and the tab is visible.
 * A hidden tab stops the feed instead of queueing updates nobody sees.
 */
export function useTicker(tick: () => void, intervalMs: number, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let timer: number | undefined;
    const start = () => {
      window.clearInterval(timer);
      timer = document.hidden ? undefined : window.setInterval(tick, intervalMs);
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', start);
    };
  }, [tick, intervalMs, enabled]);
}

/**
 * True while an element is on screen, and only once the page has settled: a
 * feed that starts during loading competes with it.
 */
export function useOnScreen(ref: RefObject<Element | null>): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry?.isIntersecting ?? false)
    );
    const timer = window.setTimeout(() => observer.observe(element), SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [ref]);

  return visible;
}
