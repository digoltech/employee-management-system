import './workspace.css';

import {
  BadgeDollarSign,
  BarChart2,
  CalendarFold,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  ClipboardList,
  FileText,
  Home as HomeIcon,
  LogOut,
  Settings,
  Users,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../../../context/authContext';

const AdminSidebar = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    const handleToggle = () => setIsSidebarOpen(prev => !prev);
    window.addEventListener('toggle-sidebar', handleToggle);
    return () => window.removeEventListener('toggle-sidebar', handleToggle);
  }, []);
  const [openSections, setOpenSections] = useState({ reports: false });
  const [hoveredSection, setHoveredSection] = useState(null);
  const [hoverSuppressedSection, setHoverSuppressedSection] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useAuth();

  const isReportsRoute = location.pathname.startsWith('/admin/dashboard/reports');
  const reportsTab = new URLSearchParams(location.search).get('tab') || 'attendance';

  const menuItems = [
    {
      name: 'Home',
      icon: <HomeIcon className="w-5 h-5" />,
      path: '/admin/dashboard/home',
    },
    {
      name: 'Attendance',
      icon: <BarChart2 className="w-5 h-5" />,
      path: '/admin/dashboard/attendance',
    },
    {
      name: 'Manage Employees',
      icon: <Users className="w-5 h-5" />,
      path: '/admin/dashboard/employees',
    },
    {
      name: 'Payroll Management',
      icon: <BadgeDollarSign className="w-5 h-5" />,
      path: '/admin/dashboard/salaries',
    },
    {
      name: 'Leave Management',
      icon: <FileText className="w-5 h-5" />,
      path: '/admin/dashboard/leaves',
    },
    {
      name: 'Tasks',
      icon: <ClipboardList className="w-5 h-5" />,
      path: '/admin/dashboard/tasks',
    },
    {
      name: 'Manage Holidays',
      icon: <CalendarFold className="w-5 h-5" />,
      path: '/admin/dashboard/holidays',
    },
    {
      name: 'Reports',
      icon: <FileText className="w-5 h-5" />,
      path: '/admin/dashboard/reports?tab=attendance',
      key: 'reports',
      children: [
        { name: 'Attendance Reports', path: '/admin/dashboard/reports?tab=attendance' },
        { name: 'Daily Work Reports', path: '/admin/dashboard/reports?tab=daily-report' },
        { name: 'Attendance Master', path: '/admin/dashboard/reports?tab=attendance-master' },
      ],
    },
    {
      name: 'Settings',
      icon: <Settings className="w-5 h-5" />,
      path: '/admin/dashboard/settings',
    },
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const toggleSidebar = () => {
    setIsSidebarOpen(prev => !prev);
  };

  const toggleSection = (key, isVisible) => {
    setOpenSections(prev => {
      const nextOpen = !isVisible;
      if (!nextOpen) {
        setHoverSuppressedSection(key);
        setHoveredSection(null);
      } else if (hoverSuppressedSection === key) {
        setHoverSuppressedSection(null);
      }
      return { ...prev, [key]: nextOpen };
    });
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
        aria-label="Admin workspace"
      >
        <div className="admin-brand">
          <span className="admin-brand-mark">
            <ChartNoAxesColumnIncreasing aria-hidden="true" />
          </span>
          EMS
          <button
            type="button"
            onClick={toggleSidebar}
            className="ml-auto lg:hidden"
            aria-label="Close sidebar"
          >
            <X />
          </button>
        </div>
        <p className="admin-rail-label">Admin workspace</p>
        <nav className="admin-nav" aria-label="Administration">
          {menuItems.map((item, index) => {
            const hasChildren = Boolean(item.children?.length);
            const isSectionOpen = item.key ? openSections[item.key] : false;
            const isSectionHovered = item.key ? hoveredSection === item.key : false;
            const shouldShowSubmenu =
              isSectionOpen || (isSectionHovered && hoverSuppressedSection !== item.key);
            const isItemActive =
              hasChildren && item.key === 'reports'
                ? isReportsRoute
                : location.pathname === item.path || location.pathname.startsWith(item.path + '/');
            const isLastItem = index === menuItems.length - 1;

            return (
              <div
                key={`${item.name}-${index}`}
                className={`space-y-2 ${isLastItem ? 'pb-2' : ''}`}
                onMouseEnter={() => {
                  if (item.key && hoverSuppressedSection !== item.key) {
                    setHoveredSection(item.key);
                  }
                }}
                onMouseLeave={() => {
                  if (item.key) {
                    if (hoverSuppressedSection === item.key) {
                      setHoverSuppressedSection(null);
                    }
                    setHoveredSection(null);
                  }
                }}
              >
                <div className="relative">
                  <NavLink
                    to={item.path}
                    onClick={() => {
                      setIsSidebarOpen(false);
                    }}
                    className={`admin-nav-link ${isItemActive ? 'is-active' : ''}`}
                  >
                    {item.icon}
                    <span>{item.name}</span>
                  </NavLink>
                  {hasChildren && (
                    <button
                      type="button"
                      onClick={() => toggleSection(item.key, shouldShowSubmenu)}
                      className="admin-submenu-toggle"
                      aria-expanded={shouldShowSubmenu}
                      aria-label={`Toggle ${item.name}`}
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${
                          isSectionOpen ? 'rotate-180' : 'rotate-0'
                        }`}
                      />
                    </button>
                  )}

                  {/* Desktop inline submenu removed (will render inline below) */}
                </div>
                {/* Mobile Dropdown */}
                {hasChildren && (
                  <div className={`pl-10 pr-3 space-y-1 ${shouldShowSubmenu ? 'block' : 'hidden'}`}>
                    {item.children.map(child => {
                      const isChildActive =
                        item.key === 'reports'
                          ? isReportsRoute &&
                            reportsTab === new URLSearchParams(child.path.split('?')[1]).get('tab')
                          : location.pathname === child.path;

                      return (
                        <NavLink
                          key={child.name}
                          to={child.path}
                          onClick={() => setIsSidebarOpen(false)}
                          className={`admin-nav-child ${isChildActive ? 'is-active' : ''}`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          {child.name}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <button type="button" onClick={handleLogout} className="admin-logout">
          <LogOut size={19} /> Logout
        </button>
      </aside>
    </>
  );
};

export default AdminSidebar;
