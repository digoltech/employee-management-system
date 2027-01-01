import { X } from 'lucide-react';
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useAuth } from '../context/authContext';

const Modal = ({ isOpen, onClose, title, children, size = 'md' }) => {
  const { userRole } = useAuth();
  const isWorkspace = ['admin', 'employee'].includes(userRole);
  const headingId = useId();
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [mounted, setMounted] = useState(isOpen);
  const [visible, setVisible] = useState(isOpen);

  useEffect(() => {
    let timeoutId;

    if (isOpen) {
      setMounted(true);
      requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
      timeoutId = setTimeout(() => setMounted(false), 220);
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isWorkspace) return undefined;
    const previousFocus = document.activeElement;
    const frame = requestAnimationFrame(() => panelRef.current?.focus());
    const handleKey = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(
        panelRef.current?.querySelectorAll(
          'button, input, select, textarea, a[href], [tabindex="0"]'
        ) || []
      ).filter(element => !element.disabled && element.getClientRects().length);
      if (!controls.length) {
        event.preventDefault();
        return;
      }
      const first = controls[0],
        last = controls[controls.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === panelRef.current)
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || document.activeElement === panelRef.current)
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKey, true);
      previousFocus?.focus();
    };
  }, [isOpen, isWorkspace]);

  if (!mounted) return null;

  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
  };
  const modalContent = (
    <div
      className={`${isWorkspace ? 'admin-overlay' : ''} fixed inset-0 flex items-start justify-center overflow-y-auto p-4 sm:items-center sm:p-6 transition-opacity duration-240 ${visible ? 'opacity-100' : 'opacity-0'}`}
      style={{ zIndex: 2147483647, transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)' }}
    >
      {/* Backdrop */}
      <div
        className={`absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-240 ${visible ? 'opacity-100' : 'opacity-0'}`}
        style={{ transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)' }}
        onClick={onClose}
      />

      {/* Modal */}
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`relative z-20 w-full ${sizeClasses[size]} rounded-card border border-light-border bg-white shadow-pop dark:border-dark-border dark:bg-dark-card max-h-[90vh] overflow-hidden flex flex-col transform transition-all duration-240 ${visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-3 scale-95'}`}
        style={{ transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)' }}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-light-border p-4 dark:border-dark-border sm:p-5">
          <h2
            id={headingId}
            className="min-w-0 break-words text-[16.5px] font-semibold tracking-[-0.01em] text-light-text dark:text-dark-text sm:text-lg"
          >
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="-mr-1.5 shrink-0 rounded-ctl p-2 text-gray-400 transition-colors hover:bg-slate-100 hover:text-gray-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:hover:bg-white/10 dark:hover:text-gray-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div
          className="p-4 overflow-y-auto modal-hide-scrollbar sm:p-6"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {children}
        </div>
      </div>
      <style>{`.modal-hide-scrollbar::-webkit-scrollbar{display:none;}`}</style>
    </div>
  );

  return createPortal(modalContent, document.body);
};

export default Modal;
