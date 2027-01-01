import React from 'react';
import { twMerge } from 'tailwind-merge';

/** Shared control styling for every form field in the redesigned UI. */
export const controlClass = ({ invalid = false, className } = {}) =>
  twMerge(
    'block w-full rounded-ctl border bg-white px-3 text-[13.5px] text-light-text outline-none transition-colors',
    'dark:bg-dark-card dark:text-dark-text dark:placeholder:text-gray-500',
    'placeholder:text-gray-400',
    'focus:border-primary focus:ring-2 focus:ring-primary/20',
    'disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-gray-400 dark:disabled:bg-white/[0.03]',
    'min-h-[38px]',
    invalid
      ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20'
      : 'border-light-border dark:border-dark-border',
    className
  );

/** Label + control + hint/error wrapper. */
const Field = ({ label, hint, error, required = false, htmlFor, className, children }) => (
  <div className={twMerge('min-w-0', className)}>
    {label ? (
      <label
        htmlFor={htmlFor}
        className="mb-1.5 block text-[12.5px] font-semibold text-gray-600 dark:text-gray-300"
      >
        {label}
        {required ? (
          <span className="ml-0.5 text-red-500" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
    ) : null}
    {children}
    {error ? (
      <p className="mt-1.5 text-xs text-red-600 dark:text-red-300" role="alert">
        {error}
      </p>
    ) : hint ? (
      <p className="mt-1.5 text-xs text-gray-400 dark:text-gray-500">{hint}</p>
    ) : null}
  </div>
);

export const Input = ({ invalid = false, className, ...rest }) => (
  <input className={controlClass({ invalid, className })} {...rest} />
);

export const Textarea = ({ invalid = false, className, ...rest }) => (
  <textarea
    className={controlClass({ invalid, className: twMerge('min-h-[96px] py-2', className) })}
    {...rest}
  />
);

export const Select = ({ invalid = false, className, children, ...rest }) => (
  <select className={controlClass({ invalid, className })} {...rest}>
    {children}
  </select>
);

export default Field;
