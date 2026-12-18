import { useCallback, useLayoutEffect, useRef } from 'react';

// Keep subscriptions stable while invoking the latest committed handler.
export function useEventCallback(handler) {
  const latest = useRef(handler);
  useLayoutEffect(() => {
    latest.current = handler;
  }, [handler]);
  return useCallback((...args) => latest.current(...args), []);
}
