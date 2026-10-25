export const isEmployeeEligible = (employee) =>
  Boolean(
    employee &&
      employee.role === 'employee' &&
      employee.isActive !== false &&
      !['relieved', 'deleting'].includes(employee.employmentStatus)
  );
