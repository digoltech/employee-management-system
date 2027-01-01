import React from 'react';
import { twMerge } from 'tailwind-merge';

const TONES = {
  success: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  warning: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  danger: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  info: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  brand: 'bg-blue-50 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
  neutral: 'bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300',
};

/**
 * Rounded status pill. Keep status colors semantic:
 * success = paid/present/approved, warning = pending, danger = rejected/absent.
 */
const Pill = ({ tone = 'neutral', dot = false, className, children, ...rest }) => (
  <span
    className={twMerge(
      'inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold leading-5',
      TONES[tone] || TONES.neutral,
      className
    )}
    {...rest}
  >
    {dot ? (
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
    ) : null}
    <span className="truncate">{children}</span>
  </span>
);

export default Pill;
