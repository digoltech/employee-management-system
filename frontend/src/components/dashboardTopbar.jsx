import { ChartNoAxesColumnIncreasing, Menu, Moon, PanelLeftClose, Sun } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { useTheme } from '../context/themeContext';
import AccountMenu from './accountMenu';

/**
 * Persistent top header for the entire dashboard (admin + employee).
 * Owns the sidebar toggle, theme toggle and logged-in user profile dropdown so
 * every page gets the same header without duplicating controls in pageHeader.
 */
const DashboardTopbar = ({ role }) => {
  const { theme, toggleTheme } = useTheme();
  const [railOpen, setRailOpen] = useState(
    () => typeof document !== 'undefined' && document.documentElement.dataset.rail === 'open'
  );

  useEffect(() => {
    const observer = new window.MutationObserver(() => {
      setRailOpen(document.documentElement.dataset.rail === 'open');
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-rail'],
    });
    return () => observer.disconnect();
  }, []);

  return (
    <header className="admin-topbar sticky top-0 z-40 flex h-16 w-full items-center justify-between gap-3 border-b border-light-border bg-light-card dark:border-dark-border dark:bg-dark-card">
      <div className="flex min-w-0 items-center gap-3">
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('toggle-sidebar'))}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-ctl border border-light-border bg-white text-gray-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:border-primary/40 hover:bg-blue-50/70 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-dark-border dark:bg-dark-bg dark:text-gray-200 dark:hover:border-primary-light/40 dark:hover:bg-blue-500/15 dark:hover:text-primary-light"
          aria-label="Toggle navigation menu"
          aria-expanded={railOpen}
          aria-controls="workspace-rail"
          title={railOpen ? 'Hide sidebar' : 'Show sidebar'}
          type="button"
        >
          {railOpen ? (
            <PanelLeftClose className="h-5 w-5" strokeWidth={2} />
          ) : (
            <Menu className="h-5 w-5" strokeWidth={2} />
          )}
        </button>

        <span
          className="h-6 w-px shrink-0 bg-light-border dark:bg-dark-border"
          aria-hidden="true"
        />

        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-primary text-white shadow-brand">
            <ChartNoAxesColumnIncreasing className="h-[17px] w-[17px]" aria-hidden="true" />
          </span>
          <span className="text-base font-bold tracking-tight text-light-text dark:text-dark-text">
            EMS
          </span>
          <span className="hidden rounded-md bg-blue-50 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-primary dark:bg-blue-500/15 dark:text-primary-light sm:inline-flex">
            {role === 'admin' ? 'Admin workspace' : 'Employee workspace'}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <button
          onClick={toggleTheme}
          className="relative grid h-10 w-10 place-items-center overflow-hidden rounded-ctl border border-light-border bg-white text-gray-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-dark-border dark:bg-dark-bg dark:text-gray-300 dark:hover:bg-white/5"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          <Sun
            className={`absolute h-[18px] w-[18px] text-amber-500 transition-all duration-500 ${
              theme === 'dark' ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0'
            }`}
          />
          <Moon
            className={`absolute h-[18px] w-[18px] text-primary transition-all duration-500 dark:text-primary-light ${
              theme === 'dark' ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100'
            }`}
          />
        </button>
        <AccountMenu />
      </div>
    </header>
  );
};

export default DashboardTopbar;
