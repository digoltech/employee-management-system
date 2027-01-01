import { ChevronDown, LogOut, Settings, UserRound } from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../context/authContext';
import ThemePicker from './themePicker';

const initialsOf = name =>
  (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() || '')
    .join('') || 'U';

/**
 * Logged-in user dropdown shown in the persistent dashboard header.
 * Renders its popover in a portal so sticky/overflow ancestors never clip it.
 */
const AccountMenu = () => {
  const { accountProfile, profileLoading, profileError, userRole, email, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 280 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const dashboardPath = userRole === 'admin' ? '/admin/dashboard' : '/employee/dashboard';

  const name =
    accountProfile?.name ||
    accountProfile?.username ||
    (userRole === 'admin' ? 'Admin' : 'Employee');
  const userEmail = accountProfile?.email || email || '';
  const roleLabel = (accountProfile?.role || userRole || '')
    .toString()
    .replace(/^./, c => c.toUpperCase());

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined;
    const place = () => {
      const rect = triggerRef.current.getBoundingClientRect();
      const width = 280;
      const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
      const estimatedHeight = 350;
      const below = rect.bottom + 8;
      const top =
        below + estimatedHeight > window.innerHeight && rect.top > estimatedHeight + 8
          ? Math.max(8, rect.top - estimatedHeight - 8)
          : Math.max(8, Math.min(below, window.innerHeight - estimatedHeight - 8));
      setPosition({ top, left, width });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = event => {
      if (!triggerRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKey = event => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const go = path => {
    setOpen(false);
    navigate(path);
  };

  const handleLogout = () => {
    setOpen(false);
    logout();
    navigate('/login');
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(prev => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Open account menu"
        className="admin-account-trigger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span
          className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-primary text-[11px] font-bold text-white"
          aria-hidden="true"
        >
          {initialsOf(name)}
        </span>
        <span className="hidden max-w-xs flex-col md:flex">
          <span className="truncate text-[13px] font-semibold leading-tight text-light-text dark:text-dark-text">
            {profileLoading ? 'Loading…' : name}
          </span>
          <span className="mt-0.5 truncate text-[11px] leading-tight text-gray-500 dark:text-gray-400">
            {userEmail || roleLabel || 'Signed in'}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Account menu"
            tabIndex={-1}
            style={{
              zIndex: 2147483647,
              top: position.top,
              left: position.left,
              width: position.width,
            }}
            className="fixed rounded-card border border-light-border bg-light-card p-2 text-light-text shadow-pop dark:border-dark-border dark:bg-dark-card dark:text-dark-text"
          >
            <div className="border-b border-light-border px-2.5 pb-3 pt-2 dark:border-dark-border">
              <div className="flex items-center gap-2.5">
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-primary text-[11px] font-bold text-white"
                  aria-hidden="true"
                >
                  {initialsOf(name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold">{name}</p>
                  <p className="truncate text-[11px] text-gray-500 dark:text-gray-400">
                    {userEmail || 'No email on file'}
                  </p>
                </div>
              </div>
              {profileError ? (
                <p role="alert" className="mt-2 text-[11px] text-red-600 dark:text-red-300">
                  Account details unavailable.
                </p>
              ) : null}
              <span className="mt-2 inline-flex items-center rounded bg-blue-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary dark:bg-blue-500/15 dark:text-primary-light">
                {roleLabel || 'Member'}
              </span>
            </div>

            <div className="py-1.5 text-[13px]">
              <button
                type="button"
                role="menuitem"
                onClick={() => go(dashboardPath + '/profile')}
                className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:hover:bg-white/[0.06]"
              >
                <UserRound className="h-4 w-4" /> My profile
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => go(dashboardPath + '/settings')}
                className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:hover:bg-white/[0.06]"
              >
                <Settings className="h-4 w-4" /> Settings
              </button>
            </div>

            <div className="border-t border-light-border px-2.5 py-3 dark:border-dark-border">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-gray-400 dark:text-gray-500">
                Appearance
              </p>
              <div className="account-theme">
                <ThemePicker />
              </div>
            </div>

            <div className="border-t border-light-border pt-1.5 dark:border-dark-border">
              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-red-300 dark:hover:bg-red-500/10"
              >
                <LogOut className="h-4 w-4" /> Logout
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default AccountMenu;
