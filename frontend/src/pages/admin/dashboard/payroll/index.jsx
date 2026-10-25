import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

// Preserve existing bookmarks while keeping a single payroll workspace.
export default function AdminPayroll() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/admin/dashboard/salaries', search }} replace />;
}
