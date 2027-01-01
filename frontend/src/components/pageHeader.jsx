import { ClipboardList } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { twMerge } from 'tailwind-merge';

import { useAuth } from '../context/authContext';

/**
 * Page title row inside the main dashboard. The global DashboardTopbar owns
 * the sidebar toggle, theme toggle and logged-in user account menu.
 */
const Header = ({ title = 'Dashboard', description = '', className = '', icon = null }) => {
  const { userRole } = useAuth();
  const navigate = useNavigate();
  const isWorkspace = ['admin', 'employee'].includes(userRole);

  return (
    <div
      className={twMerge(
        'relative mb-5 flex w-full flex-col items-stretch gap-4 sm:flex-row sm:items-start sm:justify-between',
        isWorkspace && 'admin-page-header',
        className
      )}
    >
      <div className="group flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
        {icon && (
          <div
            className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] bg-blue-50 text-primary transition-transform duration-300 group-hover:scale-105 dark:bg-blue-500/15 dark:text-primary-light [&>*]:h-5 [&>*]:w-5"
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="break-words text-[22px] font-semibold leading-tight tracking-[-0.03em] sm:text-[27px]">
            {title}
          </h1>
          {description && (
            <p className="mt-1 break-words text-[13.5px] text-gray-500 dark:text-gray-400">
              {description}
            </p>
          )}
        </div>
      </div>

      {userRole?.toLowerCase() === 'admin' && (
        <button
          onClick={() => navigate('/admin/dashboard/reports?tab=attendance-master')}
          className="inline-flex h-[38px] max-w-full items-center gap-2 self-start rounded-ctl border border-light-border bg-white px-3.5 text-[13.5px] font-semibold text-gray-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-dark-border dark:bg-dark-card dark:text-gray-300 dark:hover:bg-white/5 sm:px-4"
          aria-label="Navigate to Attendance Master"
          type="button"
        >
          <ClipboardList className="h-4 w-4" />
          <span className="hidden sm:inline">Attendance Master</span>
        </button>
      )}
    </div>
  );
};

export default Header;
