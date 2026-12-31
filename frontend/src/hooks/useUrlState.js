import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export function updateUrlParam(previous, key, value, fallback, resetPage = false) {
  const updated = new URLSearchParams(previous);
  const serialized = String(value);
  if (value === fallback || serialized === '') updated.delete(key);
  else updated.set(key, serialized);
  if (resetPage) updated.delete('page');
  return updated;
}

/** Keep a shareable page control in the query string without dropping other controls. */
export default function useUrlState(key, fallback, options = {}) {
  const { parse, validate, replace = false, resetPage = false } = options;
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get(key);
  const parsed = raw === null ? fallback : parse ? parse(raw) : raw;
  const value = validate && !validate(parsed) ? fallback : parsed;
  const setValue = useCallback(
    nextValue => {
      setSearchParams(
        previous => {
          const currentRaw = previous.get(key);
          const current = currentRaw === null ? fallback : parse ? parse(currentRaw) : currentRaw;
          const resolved = typeof nextValue === 'function' ? nextValue(current) : nextValue;
          return updateUrlParam(previous, key, resolved, fallback, resetPage);
        },
        { replace }
      );
    },
    [fallback, key, parse, replace, resetPage, setSearchParams]
  );
  return [value, setValue];
}
