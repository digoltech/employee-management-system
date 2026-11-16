export const buildPayrollRangeQuery = ({ from, to }) => ({
  startMonth: Number(from.slice(5, 7)),
  startYear: Number(from.slice(0, 4)),
  endMonth: Number(to.slice(5, 7)),
  endYear: Number(to.slice(0, 4)),
  all: 'true',
  includePreview: 'true',
});

export const payrollMonthRange = (from, to) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(from) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(to))
    return { error: 'Select both payroll months.' };
  if (from > to) return { error: 'From Month must be before or equal to To Month.' };
  const [fromYear, fromMonth] = from.split('-').map(Number);
  const [toYear, toMonth] = to.split('-').map(Number);
  if ((toYear - fromYear) * 12 + toMonth - fromMonth >= 120)
    return { error: 'Select a range of up to 120 months.' };
  return {
    from: `${from}-01`,
    to: `${to}-${String(new Date(toYear, toMonth, 0).getDate()).padStart(2, '0')}`,
  };
};

export const matchesEmployeeSelection = (employeeId, selectedIds) =>
  selectedIds.length === 0 || selectedIds.includes(employeeId);

export const mergePayrollRows = (saved, previews) => {
  const rows = {};
  previews.forEach(row => {
    rows[row.employee?._id || row.employee] = row;
  });
  saved.forEach(row => {
    rows[row.employee?._id || row.employee] = row;
  });
  return rows;
};

export const payrollAdjustments = (row, form) => {
  const changes = {};
  for (const field of [
    'overtimeHours',
    'loanAmount',
    'extraAmount',
  ]) {
    if (Number(form[field] || 0) !== Number(row[field] || 0))
      changes[field] = Number(form[field] || 0);
  }
  if (Number(form.penalties || 0) !== Number(row.penalties || 0) + Number(row.leaveOffsetAmount || 0))
    changes.penalties = Number(form.penalties || 0);
  if ('leaveOffsetDays' in form || 'leaveOffsetTemplate' in form) {
    changes.leaveOffsetDays = Number(form.leaveOffsetDays || 0);
    changes.leaveOffsetTemplate = form.leaveOffsetTemplate || null;
  }
  if (form.netPay !== '' && form.netPay != null) changes.netPay = Number(form.netPay);
  return changes;
};

export const filterPayrollRecords = (payrolls, employees, filters) => {
  const query = filters.searchQuery.trim().toLowerCase();
  return payrolls.filter(payroll => {
    const employeeId = payroll.employee?._id || payroll.employee;
    if (!matchesEmployeeSelection(employeeId, filters.selectedEmployeeIds)) return false;
    const employee =
      typeof payroll.employee === 'object'
        ? payroll.employee
        : employees.find(item => item._id === employeeId);
    if (!employee) return false;
    if (filters.department !== 'all' && employee.department !== filters.department) return false;
    if (filters.status !== 'all' && payroll.status !== filters.status) return false;
    if (!query) return true;
    return [
      employee.name,
      employee.email,
      employee.employeeCode,
      employee.department,
      employee.designation,
    ].some(value =>
      String(value || '')
        .toLowerCase()
        .includes(query)
    );
  });
};
