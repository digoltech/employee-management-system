import { useEffect, useRef } from 'react';

/** Runs a task on a non-overlapping interval while the page is visible. */
const useVisibleInterval = (callback, delay, runImmediately = false, restartKey) => {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (delay == null || delay <= 0) return undefined;

    let timerId;
    let active = true;
    let inFlight = false;

    const run = async () => {
      if (!active || document.hidden || inFlight) return;

      inFlight = true;
      try {
        await callbackRef.current();
      } finally {
        inFlight = false;
        if (active && !document.hidden) timerId = window.setTimeout(run, delay);
      }
    };

    const handleVisibilityChange = () => {
      window.clearTimeout(timerId);
      if (!document.hidden) run();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (runImmediately) run();
    else timerId = window.setTimeout(run, delay);

    return () => {
      active = false;
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [delay, runImmediately, restartKey]);
};

export default useVisibleInterval;
