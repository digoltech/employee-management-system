import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Show the selected default tab and period explicitly in shareable links. */
export default function useEnsureUrlDefaults(defaults) {
  const [searchParams, setSearchParams] = useSearchParams();
  const missing = Object.entries(defaults).filter(([key]) => !searchParams.has(key));
  useEffect(() => {
    if (!missing.length) return;
    setSearchParams(
      previous => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of missing) if (!next.has(key)) next.set(key, String(value));
        return next;
      },
      { replace: true }
    );
    // Only rerun when the URL changes; defaults are computed from the current page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, setSearchParams]);
}
