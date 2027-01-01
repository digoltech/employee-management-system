import React, { useRef } from 'react';
import { twMerge } from 'tailwind-merge';

/**
 * One tab control for the whole app.
 * - `segmented` (default): pill-track control used inside toolbars (mockup `.seg`).
 * - `underline`: page-level tabs that sit on a bottom hairline (mockup `.tabs`).
 * Supports Left/Right arrow-key navigation between tabs.
 */
const PageTabs = ({
  tabs = [],
  active,
  onChange,
  variant = 'segmented',
  ariaLabel = 'Sections',
  className,
}) => {
  const refs = useRef([]);

  const handleKeyDown = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = tabs.findIndex(tab => tab.id === active);
    let next = index;
    if (event.key === 'ArrowLeft') next = index <= 0 ? tabs.length - 1 : index - 1;
    if (event.key === 'ArrowRight') next = index >= tabs.length - 1 ? 0 : index + 1;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    onChange?.(tabs[next].id);
    refs.current[next]?.focus();
  };

  const segmented = variant === 'segmented';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={twMerge(
        segmented
          ? 'inline-flex max-w-full flex-wrap gap-1 rounded-[10px] bg-slate-100 p-1 dark:bg-white/[0.06]'
          : 'flex max-w-full gap-5 overflow-x-auto border-b border-light-border dark:border-dark-border no-scrollbar',
        className
      )}
    >
      {tabs.map((tab, index) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            ref={element => {
              refs.current[index] = element;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange?.(tab.id)}
            className={twMerge(
              'inline-flex shrink-0 items-center gap-2 font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              segmented
                ? twMerge(
                    'rounded-[7px] px-3.5 py-1.5 text-[13px]',
                    isActive
                      ? 'bg-primary text-white shadow-brand'
                      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                  )
                : twMerge(
                    '-mb-px border-b-2 px-0.5 py-3 text-[13.5px]',
                    isActive
                      ? 'border-primary text-primary dark:border-primary-light dark:text-primary-light'
                      : 'border-transparent text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300'
                  )
            )}
          >
            {tab.icon ? <span aria-hidden="true">{tab.icon}</span> : null}
            <span className="whitespace-nowrap">{tab.label}</span>
            {tab.count != null ? (
              <span
                className={twMerge(
                  'rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                  isActive
                    ? 'bg-white/20 text-white dark:bg-white/15'
                    : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-gray-400'
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
};

export default PageTabs;
