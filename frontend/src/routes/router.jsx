import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import DashboardTopbar from '../components/dashboardTopbar';
import ProtectedRoute from '../routes/protectedRoute';

const AdminSidebar = lazy(() => import('../pages/admin/dashboard/sidebar'));
const EmployeeSidebar = lazy(() => import('../pages/employee/dashboard/sidebar'));

// Employee Routes
// Admin Routes
const AdminAttendance = lazy(() => import('../pages/admin/dashboard/attendance'));
const AdminManageEmployees = lazy(() => import('../pages/admin/dashboard/employees'));
const AdminAddEmployee = lazy(() => import('../pages/admin/dashboard/employees/addEmployee'));
const AdminEmployeeProfile = lazy(
  () => import('../pages/admin/dashboard/employees/employeeProfile')
);
const AdminHolidays = lazy(() => import('../pages/admin/dashboard/holidays'));
const AdminDashboardHome = lazy(() => import('../pages/admin/dashboard/home'));
const AdminLeaveManagement = lazy(() => import('../pages/admin/dashboard/leaves'));
const AdminAssignLeaveTemplate = lazy(() => import('../pages/admin/dashboard/leaves/assign'));
const AdminPayroll = lazy(() => import('../pages/admin/dashboard/payroll'));
const AdminReports = lazy(() => import('../pages/admin/dashboard/reports'));
const AdminSalaryManagement = lazy(() => import('../pages/admin/dashboard/salaries'));
const AdminEmployeeSalaryProfile = lazy(
  () => import('../pages/admin/dashboard/salaries/employeeSalary')
);
const AdminSettings = lazy(() => import('../pages/admin/dashboard/settings'));
const AdminTasks = lazy(() => import('../pages/admin/dashboard/tasks'));
const ForgotPassword = lazy(() => import('../pages/auth/forgotPassword'));
const Login = lazy(() => import('../pages/auth/login'));
const ResetPassword = lazy(() => import('../pages/auth/resetPassword'));
const VerifyOtp = lazy(() => import('../pages/auth/verifyOtp'));
const Attendance = lazy(() => import('../pages/employee/dashboard/attendance'));
const EmployeeDailyWork = lazy(() => import('../pages/employee/dashboard/dailyWork'));
const History = lazy(() => import('../pages/employee/dashboard/history'));
const Holidays = lazy(() => import('../pages/employee/dashboard/holidays'));
const DashboardHome = lazy(() => import('../pages/employee/dashboard/home'));
const Leaves = lazy(() => import('../pages/employee/dashboard/leaves'));
const Settings = lazy(() => import('../pages/employee/dashboard/settings'));
const EmployeeTasks = lazy(() => import('../pages/employee/dashboard/tasks'));
const Home = lazy(() => import('../pages/home'));
const MobileCheckIn = lazy(() => import('../pages/mobileCheckIn'));
const Profile = lazy(() => import('../pages/profile'));

const RouteLoading = () => (
  <main className="flex min-h-[40vh] items-center justify-center px-4" aria-live="polite">
    <span className="text-sm text-gray-500">Loading page…</span>
  </main>
);

const ProtectedDashboardRoute = ({ role, sidebar: Sidebar, page: Page }) => {
  const content = (
    <Suspense fallback={<RouteLoading />}>
      <Page />
    </Suspense>
  );
  return (
    <ProtectedRoute allowedRoles={[role]}>
      {role === 'admin' ? (
        <div className="admin-workspace">
          <Sidebar />
          <div className="admin-content">
            <DashboardTopbar role={role} />
            {content}
          </div>
        </div>
      ) : (
        <div className="admin-workspace employee-workspace">
          <Sidebar />
          <div className="admin-content employee-content">
            <DashboardTopbar role={role} />
            {content}
          </div>
        </div>
      )}
    </ProtectedRoute>
  );
};

const employeeRoutes = [
  ['/employee/dashboard/profile', Profile],
  ['/employee/dashboard/home', DashboardHome],
  ['/employee/dashboard/attendance', Attendance],
  ['/employee/dashboard/history', History],
  ['/employee/dashboard/leaves', Leaves],
  ['/employee/dashboard/holidays', Holidays],
  ['/employee/dashboard/settings', Settings],
  ['/employee/dashboard/daily-work', EmployeeDailyWork],
  ['/employee/dashboard/tasks', EmployeeTasks],
];

const adminRoutes = [
  ['/admin/dashboard/profile', Profile],
  ['/admin/dashboard/home', AdminDashboardHome],
  ['/admin/dashboard/attendance', AdminAttendance],
  ['/admin/dashboard/employees', AdminManageEmployees],
  ['/admin/dashboard/employees/add', AdminAddEmployee],
  ['/admin/dashboard/employees/:id', AdminEmployeeProfile],
  ['/admin/dashboard/salaries', AdminSalaryManagement],
  ['/admin/dashboard/salaries/:id', AdminEmployeeSalaryProfile],
  ['/admin/dashboard/payroll', AdminPayroll],
  ['/admin/dashboard/leaves', AdminLeaveManagement],
  ['/admin/dashboard/leaves/assign', AdminAssignLeaveTemplate],
  ['/admin/dashboard/holidays', AdminHolidays],
  ['/admin/dashboard/settings', AdminSettings],
  ['/admin/dashboard/tasks', AdminTasks],
  ['/admin/dashboard/reports', AdminReports],
];

const AppRouter = () => {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
        {/* Public Routes */}
        <Route path="/mobile-check-in" element={<MobileCheckIn />} />
        <Route path="/" element={<Home />} />
        <Route path="/home" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/verify-otp" element={<VerifyOtp />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/unauthorized" element={<h1>Unauthorized Access</h1>} />

        {employeeRoutes.map(([path, page]) => (
          <Route
            key={path}
            path={path}
            element={
              <ProtectedDashboardRoute role="employee" sidebar={EmployeeSidebar} page={page} />
            }
          />
        ))}
        {adminRoutes.map(([path, page]) => (
          <Route
            key={path}
            path={path}
            element={<ProtectedDashboardRoute role="admin" sidebar={AdminSidebar} page={page} />}
          />
        ))}

        {/* Catch-all Route for 404 */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  );
};

export default AppRouter;
