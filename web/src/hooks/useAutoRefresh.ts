import { useEffect, useRef } from 'react';

export function useAutoRefresh(
  fn: () => void | Promise<void>,
  intervalMs: number,
  enabled: boolean,
): void {
  const fnRef = useRef(fn);
  const inFlightRef = useRef(false);

  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);

  useEffect(() => {
    if (!enabled || intervalMs <= 0) {
      return;
    }

    const trigger = () => {
      if (document.visibilityState !== 'visible' || inFlightRef.current) {
        return;
      }
      inFlightRef.current = true;
      Promise.resolve(fnRef.current())
        .catch(() => {})
        .finally(() => {
          inFlightRef.current = false;
        });
    };

    const timer = window.setInterval(trigger, intervalMs);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        trigger();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [intervalMs, enabled]);
}
