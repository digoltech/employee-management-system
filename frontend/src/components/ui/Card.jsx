import React from 'react';
import { twMerge } from 'tailwind-merge';

/**
 * Surface card — the base panel of the redesigned UI.
 * White in light mode, slate-800 in dark, hairline border, 14px radius.
 */
const Card = ({ className, pad = true, children, ...rest }) => (
  <section
    className={twMerge(
      'rounded-card border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card shadow-card',
      pad && 'p-4 sm:p-5',
      className
    )}
    {...rest}
  >
    {children}
  </section>
);

/** Card heading row: title + optional sub-caption on the left, action on the right. */
const Header = ({ title, sub, action, className }) => (
  <div className={twMerge('mb-4 flex flex-wrap items-center justify-between gap-3', className)}>
    <div className="min-w-0">
      <h2 className="break-words text-[15.5px] font-semibold tracking-tight text-light-text dark:text-dark-text">
        {title}
      </h2>
      {sub ? <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{sub}</p> : null}
    </div>
    {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
  </div>
);

Card.Header = Header;

export default Card;
