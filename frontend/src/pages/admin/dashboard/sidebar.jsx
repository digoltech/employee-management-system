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
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';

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

const AdminSidebar = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(readInitialOpen);
  const [openSections, setOpenSections] = useState({ reports: false });
  const [hoveredSection, setHoveredSection] = useState(null);
  const [hoverSuppressedSection, setHoverSuppressedSection] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useAuth();
  const railRef = useRef(null);
  const wasMobileDrawer = useRef(false);

  const isReportsRoute = location.pathname.startsWith('/admin/dashboard/reports');
  const reportsTab = new URLSearchParams(location.search).get('tab') || 'attendance';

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
    if (isSidebarOpen && isMobileViewport()) {
      wasMobileDrawer.current = true;
      const frame = requestAnimationFrame(() => railRef.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
    if (!isSidebarOpen && wasMobileDrawer.current) wasMobileDrawer.current = false;
    return undefined;
  }, [isSidebarOpen]);

  const menuItems = [
    {
      name: 'Home',
      icon: <HomeIcon />,
      path: '/admin/dashboard/home',
    },
    {
      name: 'Attendance',
      icon: <BarChart2 />,
      path: '/admin/dashboard/attendance',
    },
    {
      name: 'Manage Employees',
      icon: <Users />,
      path: '/admin/dashboard/employees',
    },
    {
      name: 'Payroll Management',
      icon: <BadgeDollarSign />,
      path: '/admin/dashboard/salaries',
    },
    {
      name: 'Leave Management',
      icon: <FileText />,
      path: '/admin/dashboard/leaves',
    },
    {
      name: 'Tasks',
      icon: <ClipboardList />,
      path: '/admin/dashboard/tasks',
    },
    {
      name: 'Manage Holidays',
      icon: <CalendarFold />,
      path: '/admin/dashboard/holidays',
    },
    {
      name: 'Reports',
      icon: <FileText />,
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
      icon: <Settings />,
      path: '/admin/dashboard/settings',
    },
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const closeRail = () => setIsSidebarOpen(false);
  // Navigating closes the mobile drawer but leaves the desktop rail docked.
  const closeDrawerOnNavigate = () => {
    if (isMobileViewport()) setIsSidebarOpen(false);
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
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] lg:hidden"
          onClick={closeRail}
          aria-hidden="true"
        />
      )}
      <aside
        ref={railRef}
        id="workspace-rail"
        tabIndex={-1}
        className={`admin-rail ${isSidebarOpen ? 'is-open' : ''}`}
        aria-label="Admin workspace"
      >
        <div className="admin-brand">
          <span className="admin-brand-mark">
            <ChartNoAxesColumnIncreasing aria-hidden="true" />
          </span>
          <span>EMS</span>
          <button
            type="button"
            onClick={closeRail}
            className="admin-rail-close"
            aria-label="Close sidebar"
            title="Close sidebar"
          >
            <X aria-hidden="true" />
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
                className={`space-y-1 ${isLastItem ? 'pb-2' : ''}`}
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
                    onClick={closeDrawerOnNavigate}
                    className={`admin-nav-link ${isItemActive ? 'is-active' : ''}`}
                  >
                    {item.icon}
                    <span className="truncate">{item.name}</span>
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
                        className={`h-4 w-4 transition-transform ${
                          isSectionOpen ? 'rotate-180' : 'rotate-0'
                        }`}
                      />
                    </button>
                  )}
                </div>
                {hasChildren && (
                  <div className={`pl-9 pr-2 space-y-1 ${shouldShowSubmenu ? 'block' : 'hidden'}`}>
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
                          onClick={closeDrawerOnNavigate}
                          className={`admin-nav-child ${isChildActive ? 'is-active' : ''}`}
                        >
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                          <span className="truncate">{child.name}</span>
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
