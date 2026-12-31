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
import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';

import { useAuth } from '../../../context/authContext';

const EmployeeSidebar = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const { logout, isProfileComplete } = useAuth();

  useEffect(() => {
    const handleToggle = () => setIsSidebarOpen(prev => !prev);
    window.addEventListener('toggle-sidebar', handleToggle);
    return () => window.removeEventListener('toggle-sidebar', handleToggle);
  }, []);

  const menuItems = [
    {
      name: 'Home',
      icon: <HomeIcon className="w-5 h-5" />,
      path: '/employee/dashboard/home',
    },
    {
      name: 'Attendance',
      icon: <CalendarPlus className="w-5 h-5" />,
      path: '/employee/dashboard/attendance',
    },
    {
      name: 'History',
      icon: <HistoryIcon className="w-5 h-5" />,
      path: '/employee/dashboard/history',
    },
    {
      name: 'Daily Work',
      icon: <ClipboardList className="w-5 h-5" />,
      path: '/employee/dashboard/daily-work',
    },
    {
      name: 'Leaves',
      icon: <FileText className="w-5 h-5" />,
      path: '/employee/dashboard/leaves',
    },
    {
      name: 'Holidays',
      icon: <CalendarOff className="w-5 h-5" />,
      path: '/employee/dashboard/holidays',
    },
    {
      name: 'Tasks',
      icon: <ListChecks className="w-5 h-5" />,
      path: '/employee/dashboard/tasks',
    },
    {
      name: 'Settings',
      icon: <Settings className="w-5 h-5" />,
      path: '/employee/dashboard/settings',
    },
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const toggleSidebar = () => {
    setIsSidebarOpen(prev => !prev);
  };

  return (
    <>
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40 lg:hidden"
          onClick={toggleSidebar}
          aria-hidden="true"
        />
      )}
      <aside
        className={`admin-rail ${isSidebarOpen ? 'is-open' : ''}`}
        aria-label="Employee workspace"
      >
        <div className="admin-brand">
          <span className="admin-brand-mark">
            <ChartNoAxesColumnIncreasing aria-hidden="true" />
          </span>
          EMS
          <button
            type="button"
            className="ml-auto lg:hidden"
            onClick={toggleSidebar}
            aria-label="Close sidebar"
          >
            <X />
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
                  setIsSidebarOpen(false);
                }}
                aria-disabled={isDisabled}
                className={({ isActive }) =>
                  `admin-nav-link ${isDisabled ? 'opacity-40 cursor-not-allowed' : isActive ? 'is-active' : ''}`
                }
              >
                {item.icon}
                <span>{item.name}</span>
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
