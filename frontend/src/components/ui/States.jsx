import React from 'react';
import { twMerge } from 'tailwind-merge';

/**
 * Loading / empty / error panels shown inside cards and tables.
 * Loading announces itself politely; errors announce assertively.
 */
export const LoadingState = ({ label = 'Loading…', className, rows = 0 }) => (
  <div
    role="status"
    aria-live="polite"
    className={twMerge(
      'flex flex-col items-center justify-center gap-3 px-4 py-10 text-center',
      className
    )}
  >
    {rows > 0 ? (
      <div className="w-full space-y-2" aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => (
          <div
            key={index}
            className="h-9 animate-pulse rounded-ctl bg-slate-100 dark:bg-white/[0.06] motion-reduce:animate-none"
          />
        ))}
      </div>
    ) : (
      <span className="inline-block h-7 w-7 animate-spin rounded-full border-[3px] border-slate-200 border-t-primary motion-reduce:animate-none dark:border-white/10 dark:border-t-primary-light" />
    )}
    <p className="text-[13px] text-gray-500 dark:text-gray-400">{label}</p>
  </div>
);

export const EmptyState = ({ icon, title, description, action, className }) => (
  <div
    className={twMerge(
      'flex flex-col items-center justify-center gap-2 px-4 py-10 text-center',
      className
    )}
  >
    {icon ? (
      <span
        className="grid h-11 w-11 place-items-center rounded-[11px] bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-gray-400"
        aria-hidden="true"
      >
        <span className="[&>svg]:h-5 [&>svg]:w-5">{icon}</span>
      </span>
    ) : null}
    <p className="text-sm font-semibold text-light-text dark:text-dark-text">{title}</p>
    {description ? (
      <p className="max-w-sm text-[13px] text-gray-500 dark:text-gray-400">{description}</p>
    ) : null}
    {action ? <div className="mt-2">{action}</div> : null}
  </div>
);

export const ErrorState = ({ title = 'Something went wrong', description, action, className }) => (
  <div
    role="alert"
    className={twMerge(
      'flex flex-col items-center justify-center gap-2 px-4 py-10 text-center',
      className
    )}
  >
    <span
      className="grid h-11 w-11 place-items-center rounded-[11px] bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300"
      aria-hidden="true"
    >
      <svg
        className="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
        />
      </svg>
    </span>
    <p className="text-sm font-semibold text-light-text dark:text-dark-text">{title}</p>
    {description ? (
      <p className="max-w-sm text-[13px] text-gray-500 dark:text-gray-400">{description}</p>
    ) : null}
    {action ? <div className="mt-2">{action}</div> : null}
  </div>
);

export default LoadingState;
