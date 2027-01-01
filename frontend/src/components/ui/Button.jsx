import { Loader2 } from 'lucide-react';
import React from 'react';
import { twMerge } from 'tailwind-merge';

const VARIANTS = {
  primary: 'bg-primary text-white hover:bg-primary-dark shadow-brand border border-transparent',
  secondary:
    'bg-white dark:bg-dark-card text-gray-600 dark:text-gray-300 border border-light-border dark:border-dark-border hover:bg-gray-50 dark:hover:bg-white/5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
  ghost:
    'bg-transparent text-gray-600 dark:text-gray-300 border border-transparent hover:bg-black/5 dark:hover:bg-white/10',
  danger:
    'bg-red-600 text-white hover:bg-red-700 border border-transparent shadow-[0_8px_18px_-10px_rgba(220,38,38,0.9)]',
  success:
    'bg-emerald-600 text-white hover:bg-emerald-700 border border-transparent shadow-[0_8px_18px_-10px_rgba(16,163,74,0.9)]',
};

const SIZES = {
  sm: 'h-9 px-3 text-[13px] gap-1.5',
  md: 'h-[38px] px-4 text-[13.5px] gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
};

/**
 * Standard action button. 38px tall, 9px radius, semibold label.
 * `loading` swaps the label for a spinner and disables the control.
 */
const Button = ({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon = null,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}) => (
  <button
    type={type}
    disabled={disabled || loading}
    aria-busy={loading || undefined}
    className={twMerge(
      'inline-flex items-center justify-center rounded-ctl font-semibold transition-all duration-150',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
      'disabled:pointer-events-none disabled:opacity-55',
      'min-h-9',
      VARIANTS[variant] || VARIANTS.secondary,
      SIZES[size] || SIZES.md,
      className
    )}
    {...rest}
  >
    {loading ? (
      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
    ) : (
      icon
    )}
    {children}
  </button>
);

export default Button;
