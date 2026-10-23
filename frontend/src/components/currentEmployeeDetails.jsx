import React from 'react';

import { useAuth } from '../context/authContext';
import EmployeeDetails from './employeeDetails';

export default function CurrentEmployeeDetails() {
  const { employeeProfile, email } = useAuth();
  return <EmployeeDetails employee={employeeProfile || { email }} link={false} />;
}
