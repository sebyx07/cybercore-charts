import { useEffect, useState } from 'react';

/**
 * Counts main-thread tasks over 50 ms while `active`, or returns null where
 * the browser does not report them.
 */
export function useLongTasks(active: boolean): number | null {
  const [count, setCount] = useState(0);
  const [supported] = useState(
    () =>
      typeof PerformanceObserver === 'function' &&
      PerformanceObserver.supportedEntryTypes.includes('longtask')
  );

  useEffect(() => {
    if (!active || !supported) {
      return undefined;
    }
    const observer = new PerformanceObserver((list) => {
      setCount((current) => current + list.getEntries().length);
    });
    observer.observe({ entryTypes: ['longtask'] });
    return () => observer.disconnect();
  }, [active, supported]);

  return supported ? count : null;
}
