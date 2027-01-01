import '../../admin/dashboard/workspace.css';
import './workspace.css';

import {
  CalendarOff,
  CalendarPlus,
  ChartNoAxesColumnIncreasing,
  ClipboardList,
  FileText,
  HistoryIcon,
  Home as HomeIcon,
  ListChecks,
  LogOut,
  Settings,
  X,
} from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';

import { useAuth } from '../../../context/authContext';

const RAIL_STORAGE_KEY = 'ems-rail';
const isMobileViewport = () => window.matchMedia('(max-width: 1023px)').matches;

const readInitialOpen = () => {
  try {
    const saved = localStorage.getItem(RAIL_STORAGE_KEY);
    if (saved === 'open') return true;
    if (saved === 'closed') return false;
  } catch {
    /* Storage unavailable — fall back to viewport default. */
  }
  return !isMobileViewport();
};

const EmployeeSidebar = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(readInitialOpen);
  const navigate = useNavigate();
  const { logout, isProfileComplete } = useAuth();
  const railRef = useRef(null);

  // Reflect the rail state on <html> so workspace.css can dock/hide the rail
  // and offset the content. useLayoutEffect keeps it in sync before paint.
  useLayoutEffect(() => {
    document.documentElement.dataset.rail = isSidebarOpen ? 'open' : 'closed';
    try {
      localStorage.setItem(RAIL_STORAGE_KEY, isSidebarOpen ? 'open' : 'closed');
    } catch {
      /* Preference still applies for this session. */
    }
  }, [isSidebarOpen]);

  // Lock body scroll while the mobile drawer is open.
  useEffect(() => {
    if (!isSidebarOpen || !isMobileViewport()) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isSidebarOpen]);

  useEffect(() => {
    const handleToggle = () => setIsSidebarOpen(prev => !prev);
    window.addEventListener('toggle-sidebar', handleToggle);
    return () => window.removeEventListener('toggle-sidebar', handleToggle);
  }, []);

  // Escape closes the drawer on small screens (desktop rail stays put —
  // it is dismissed with the header toggle so stray Esc never hides nav).
  useEffect(() => {
    if (!isSidebarOpen) return undefined;
    const handleKey = event => {
      if (event.key === 'Escape' && isMobileViewport()) setIsSidebarOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isSidebarOpen]);

  // When the mobile drawer opens, move focus into the rail.
  useEffect(() => {
    if (!isSidebarOpen || !isMobileViewport()) return undefined;
    const frame = requestAnimationFrame(() => railRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isSidebarOpen]);

  const menuItems = [
    {
      name: 'Home',
      icon: <HomeIcon />,
      path: '/employee/dashboard/home',
    },
    {
      name: 'Attendance',
      icon: <CalendarPlus />,
      path: '/employee/dashboard/attendance',
    },
    {
      name: 'History',
      icon: <HistoryIcon />,
      path: '/employee/dashboard/history',
    },
    {
      name: 'Daily Work',
      icon: <ClipboardList />,
      path: '/employee/dashboard/daily-work',
    },
    {
      name: 'Leaves',
      icon: <FileText />,
      path: '/employee/dashboard/leaves',
    },
    {
      name: 'Holidays',
      icon: <CalendarOff />,
      path: '/employee/dashboard/holidays',
    },
    {
      name: 'Tasks',
      icon: <ListChecks />,
      path: '/employee/dashboard/tasks',
    },
    {
      name: 'Settings',
      icon: <Settings />,
      path: '/employee/dashboard/settings',
    },
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const closeDrawerOnNavigate = () => {
    if (isMobileViewport()) setIsSidebarOpen(false);
  };

  return (
    <>
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        ref={railRef}
        id="workspace-rail"
        tabIndex={-1}
        className={`admin-rail ${isSidebarOpen ? 'is-open' : ''}`}
        aria-label="Employee workspace"
      >
        <div className="admin-brand">
          <span className="admin-brand-mark">
            <ChartNoAxesColumnIncreasing aria-hidden="true" />
          </span>
          <span>EMS</span>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className="admin-rail-close"
            aria-label="Close sidebar"
            title="Close sidebar"
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <p className="admin-rail-label">Employee workspace</p>
        <nav className="admin-nav" aria-label="Your workspace">
          {menuItems.map((item, index) => {
            const isDisabled = !isProfileComplete && item.name !== 'Home';
            return (
              <NavLink
                to={isDisabled ? '#' : item.path}
                key={index}
                onClick={e => {
                  if (isDisabled) {
                    e.preventDefault();
                    return;
                  }
                  closeDrawerOnNavigate();
                }}
                aria-disabled={isDisabled}
                className={({ isActive }) =>
                  `admin-nav-link ${isDisabled ? 'opacity-40 cursor-not-allowed' : isActive ? 'is-active' : ''}`
                }
              >
                {item.icon}
                <span className="truncate">{item.name}</span>
              </NavLink>
            );
          })}
        </nav>

        <button type="button" className="admin-logout" onClick={handleLogout}>
          <LogOut size={19} />
          Logout
        </button>
      </aside>
    </>
  );
};

export default EmployeeSidebar;
