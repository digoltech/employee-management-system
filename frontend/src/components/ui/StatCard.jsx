import React from 'react';
import { twMerge } from 'tailwind-merge';

const TONES = {
  brand: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300',
  success: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  warning: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  danger: 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300',
  info: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300',
};

const DELTA_TONES = {
  up: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  down: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
};

/**
 * KPI stat card: label on top, tinted icon tile top-right, big tabular value,
 * caption underneath. Renders as a button when `onClick` is provided.
 */
const StatCard = ({
  label,
  value,
  caption,
  icon,
  tone = 'brand',
  delta,
  deltaDir = 'up',
  onClick,
  className,
}) => {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-words text-[13px] font-medium text-gray-500 dark:text-gray-400">
          {label}
        </span>
        {icon ? (
          <span
            className={twMerge(
              'grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[11px]',
              TONES[tone] || TONES.brand
            )}
            aria-hidden="true"
          >
            <span className="[&>svg]:h-[19px] [&>svg]:w-[19px]">{icon}</span>
          </span>
        ) : null}
      </div>
      <p className="mt-3.5 break-words text-[31px] font-semibold leading-none tracking-[-0.035em] text-light-text dark:text-dark-text tabular-nums">
        {value}
      </p>
      {(caption || delta) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {caption ? (
            <span className="min-w-0 break-words text-[13px] text-gray-500 dark:text-gray-400">
              {caption}
            </span>
          ) : null}
          {delta ? (
            <span
              className={twMerge(
                'rounded-md px-1.5 py-0.5 text-[11.5px] font-bold',
                DELTA_TONES[deltaDir] || DELTA_TONES.up
              )}
            >
              {delta}
            </span>
          ) : null}
        </div>
      )}
    </>
  );

  const base = twMerge(
    'rounded-card border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card shadow-card p-4 sm:p-5 text-left',
    onClick &&
      'transition-all duration-150 hover:-translate-y-0.5 hover:shadow-pop focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
    className
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={base}>
        {body}
      </button>
    );
  }
  return <div className={base}>{body}</div>;
};

/** Responsive grid that pairs with StatCard: 1 col mobile → 4 cols desktop. */
export const StatGrid = ({ className, children }) => (
  <div className={twMerge('grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}>
    {children}
  </div>
);

export default StatCard;
