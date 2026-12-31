import {
  ChevronDown,
  ClipboardList,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  UserRound,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { twMerge } from 'tailwind-merge';

import { useAuth } from '../context/authContext';
import { useTheme } from '../context/themeContext';
import ThemePicker from './themePicker';

const Header = ({ title = 'Dashboard', description = '', className = '', icon = null }) => {
  const { theme, toggleTheme } = useTheme();
  const {
    logout,
    accountProfile,
    profileLoading: isLoading,
    profileError,
    userRole,
    email,
  } = useAuth();
  const navigate = useNavigate();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const triggerRef = useRef(null);
  const dashboardPath = userRole === 'admin' ? '/admin/dashboard' : '/employee/dashboard';
  const userData = {
    username: accountProfile?.name || accountProfile?.username || 'My account',
    email: accountProfile?.email || email || '',
    employeeCode: accountProfile?.employeeCode || '',
    role: accountProfile?.role || userRole || '',
    department: accountProfile?.department || '',
  };

  useEffect(() => {
    const handleClickOutside = event => {
      if (dropdownOpen && !event.target.closest('.dropdown-container')) {
        setDropdownOpen(false);
      }
    };

    const handleEscape = event => {
      if (event.key === 'Escape' && dropdownOpen) {
        setDropdownOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [dropdownOpen]);

  const handleSettings = e => {
    e.stopPropagation();
    setDropdownOpen(false);
    navigate(dashboardPath + '/settings');
  };

  const handleLogout = e => {
    e.stopPropagation();
    setDropdownOpen(false);
    logout();
  };

  return (
    <header
      className={twMerge(
        'relative z-30 flex w-full flex-col items-stretch gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 bg-light-bg dark:bg-dark-card text-light-text dark:text-dark-text shadow-md rounded-xl mb-6 transition-all duration-300',
        ['admin', 'employee'].includes(userRole) && 'admin-page-header',
        className,
        dropdownOpen && 'z-[100]'
      )}
    >
      {/* Title section with subtle animation */}
      <div className="group flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1 sm:gap-3">
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('toggle-sidebar'))}
          className="p-2.5 rounded-xl hover:bg-gray-250 dark:hover:bg-gray-700 transition-colors lg:hidden mr-1 shadow-sm border border-light-border/40 dark:border-dark-border/40"
          aria-label="Toggle Sidebar"
          type="button"
        >
          <Menu className="w-5 h-5 text-light-text dark:text-dark-text" />
        </button>
        {icon && (
          <div
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition-transform duration-300 group-hover:scale-105 [&>*]:h-6 [&>*]:w-6 [&>*]:text-primary"
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="break-words text-xl sm:text-3xl font-bold transition-colors duration-300">
            {title}
          </h1>
          {description && (
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 transition-colors duration-300">
              {description}
            </p>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="relative ml-auto flex w-full max-w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:gap-4">
        {userData.role?.toLowerCase() === 'admin' && (
          <button
            onClick={() => navigate('/admin/dashboard/reports?tab=attendance-master')}
            className="flex max-w-full items-center gap-2 px-3 sm:px-4 py-2 bg-primary/10 text-primary border border-primary/20 rounded-full hover:bg-primary/20 transition-all duration-300 shadow-sm font-medium text-sm"
            aria-label="Navigate to Attendance Master"
          >
            <ClipboardList className="w-4 h-4" />
            <span className="hidden sm:inline">Attendance Master</span>
          </button>
        )}

        {/* Enhanced Theme toggle with animation */}
        <button
          onClick={toggleTheme}
          className="p-3 rounded-full bg-light-card dark:bg-dark-card hover:bg-gray-200 dark:hover:bg-gray-600 transition-all duration-300 shadow-sm hover:shadow-md relative overflow-hidden"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          <div className="relative">
            <Sun
              className={`w-5 h-5 text-yellow-400 absolute transition-all duration-500 ${
                theme === 'dark' ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 rotate-90 scale-0'
              }`}
            />
            <Moon
              className={`w-5 h-5 text-primary transition-all duration-500 ${
                theme === 'dark' ? 'opacity-0 -rotate-90 scale-0' : 'opacity-100 rotate-0 scale-100'
              }`}
            />
          </div>
        </button>

        {/* Enhanced User dropdown */}
        <div className="relative dropdown-container">
          <button
            ref={triggerRef}
            aria-label="Open account menu"
            aria-expanded={dropdownOpen}
            aria-controls="account-dropdown"
            onClick={() => setDropdownOpen(prev => !prev)}
            className="flex items-center gap-3 px-4 py-2 bg-light-card dark:bg-dark-card rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 transition-all duration-300 shadow-sm hover:shadow-md"
          >
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-primary-dark text-white flex items-center justify-center shadow-inner">
              <UserRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="hidden md:flex flex-col text-left max-w-52">
              <span className="text-base font-medium transition-colors duration-300">
                {isLoading ? 'Loading...' : userData.username}
              </span>
              <span className="text-xs text-gray-500 dark:text-gray-400 transition-colors duration-300">
                {userData.email}{' '}
                {userData.employeeCode && userData.employeeCode !== 'N/A'
                  ? `· ${userData.employeeCode}`
                  : ''}
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-gray-600 dark:text-gray-300 transition-transform duration-300 ${
                dropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {dropdownOpen && (
            <div
              id="account-dropdown"
              className="absolute right-0 z-[110] mt-3 w-80 max-w-[calc(100vw-2rem)] max-h-[75vh] overflow-y-auto rounded-xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card shadow-xl"
            >
              <div className="p-5 border-b border-light-border dark:border-dark-border">
                <p className="font-semibold break-words">{userData.username}</p>
                {profileError ? (
                  <p className="text-xs text-red-600 dark:text-red-300 mt-2">
                    Account details unavailable. Open Profile to retry.
                  </p>
                ) : null}
                <dl className="mt-3 space-y-2 text-xs">
                  {[
                    ['Employee code', userData.employeeCode],
                    ['Email', userData.email],
                    ['Role', userData.role],
                    ['Department', userData.department],
                  ].map(([label, value]) => (
                    <div key={label} className="grid grid-cols-[6rem_1fr] gap-2">
                      <dt className="text-light-text/60 dark:text-dark-text/60">{label}</dt>
                      <dd className="break-words [overflow-wrap:anywhere]">
                        {isLoading ? 'Loading…' : value || 'Not assigned'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="p-4 border-b border-light-border dark:border-dark-border">
                <p className="text-xs font-medium mb-3">Theme</p>
                <ThemePicker />
              </div>
              <div className="py-2 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    navigate(dashboardPath + '/profile');
                  }}
                  className="min-h-11 flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-light-bg dark:hover:bg-dark-bg focus-visible:outline focus-visible:outline-primary"
                >
                  <UserRound className="h-4 w-4" />
                  Profile
                </button>
                <button
                  type="button"
                  onClick={handleSettings}
                  className="min-h-11 flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-light-bg dark:hover:bg-dark-bg focus-visible:outline focus-visible:outline-primary"
                >
                  <Settings className="h-4 w-4" />
                  Settings
                </button>
                <div className="mt-2 border-t border-light-border dark:border-dark-border pt-2">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="min-h-11 flex w-full items-center gap-3 px-5 py-3 text-left text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 focus-visible:outline focus-visible:outline-primary"
                  >
                    <LogOut className="h-4 w-4" />
                    Logout
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
