import { payrollAmounts, payrollMoney } from './payrollArithmetic';

const columns = [
  ['fullDays', 'Full days', 'days'],
  ['halfDays', 'Half days', 'days'],
  ['paidLeaves', 'Paid leave days', 'days'],
  ['absentDays', 'Absent days', 'days'],
  ['unpaidLeaveDays', 'Approved unpaid leave', 'days'],
  ['shortDays', 'Short days', 'days'],
  ['pendingDays', 'Upcoming days', 'days'],
  ['beforeJoiningDays', 'Before joining', 'days'],
  ['legacyUnclassifiedDays', 'Historical days to review', 'days'],
  ['baseSalary', 'Contract salary'],
  ['dailyWage', 'Daily wage', 'rate'],
  ['workedDaysPay', 'Worked pay'],
  ['paidLeavePay', 'Paid leave pay'],
  ['overtimeAmount', 'Overtime'],
  ['extraAmount', 'Extras'],
  ['leaveEncashmentAmount', 'Leave encashment'],
  ['grossPay', 'Gross earnings'],
  ['grossLatePenalty', 'Original late penalty'],
  ['leaveOffsetAmount', 'Paid-leave offset'],
  ['penalties', 'Late penalty after offset'],
  ['loanAmount', 'Loan / advance'],
  ['professionalTax', 'Tax'],
  ['deductions', 'Total deductions'],
  ['netPayAdjustment', 'Net adjustment'],
  ['totalSalary', 'Take-home pay'],
];
const escapeHtml = value =>
  String(value).replace(
    /[&<>"']/g,
    character =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );

export const payrollReportData = (payrolls, compact = false) => {
  const metadata = compact
    ? ['Employee', 'Month/Year', 'Source']
    : ['Month/Year', 'Source', 'Employee ID', 'Name', 'Department', 'Designation'];
  const totals = Object.fromEntries(columns.map(([key]) => [key, 0]));
  const rows = payrolls.map(payroll => {
    const values = {
        ...payrollAmounts(payroll),
        legacyUnclassifiedDays: payroll.absentDays == null ? Number(payroll.unpaidDays || 0) : 0,
        grossLatePenalty: Number(payroll.penalties || 0) + Number(payroll.leaveOffsetAmount || 0),
      },
      employee = payroll.employee || {};
    const period = `${payroll.month}/${payroll.year}`;
    const source = payroll.isPreview ? 'Calculated preview' : 'Saved payroll';
    const prefix = compact
      ? [
          [
            employee.name || 'N/A',
            employee.employeeCode,
            employee.email,
            employee.department,
            employee.role,
            employee.designation,
          ]
            .filter(Boolean)
            .join('\n'),
          period,
          source,
        ]
      : [
          period,
          source,
          employee.employeeCode || 'N/A',
          employee.name || 'N/A',
          employee.department || 'N/A',
          employee.designation || 'N/A',
        ];
    const amounts = columns.map(([key, , unit]) => {
      const value = unit === 'days' ? Number(values[key] || 0) : payrollMoney(values[key]);
      if (unit !== 'rate')
        totals[key] = unit === 'days' ? totals[key] + value : payrollMoney(totals[key] + value);
      return unit === 'days' ? value : value.toFixed(2);
    });
    return [...prefix, ...amounts, payroll.status || 'unpaid'];
  });
  const totalRow = [
    ...metadata.map((_, index) => (index === 0 ? 'Total' : '')),
    ...columns.map(([key, , unit]) =>
      unit === 'rate' ? '' : unit === 'days' ? totals[key] : totals[key].toFixed(2)
    ),
    '',
  ];
  return { headers: [...metadata, ...columns.map(([, label]) => label), 'Status'], rows, totalRow };
};

export const payrollReportCsv = payrolls => {
  const { headers, rows, totalRow } = payrollReportData(payrolls);
  return [headers, ...rows, totalRow]
    .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(','))
    .join('\n');
};

export const payrollReportHtml = (payrolls, period) => {
  const { headers, rows, totalRow } = payrollReportData(payrolls, true);
  const cells = (row, tag = 'td') =>
    row.map(value => `<${tag}>${escapeHtml(value).replace(/\n/g, '<br>')}</${tag}>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Payroll ${escapeHtml(period)}</title>
    <style>@page{size:A3 landscape;margin:10mm}body{font-family:Arial,sans-serif;color:#111827;margin:0}table{width:100%;border-collapse:collapse;font-size:9px}th,td{border:1px solid #d1d5db;padding:5px;text-align:left}thead{display:table-header-group}th,tfoot{background:#f1f5f9}tr{break-inside:avoid}p{font-size:12px}</style></head>
    <body>${payrolls.some(row => row.isPreview) ? '<div style="position:fixed;top:43%;left:5%;width:90%;text-align:center;transform:rotate(-20deg);font-size:48px;font-weight:bold;color:rgba(100,116,139,.16);z-index:1000;print-color-adjust:exact">PREVIEW — NOT FOR PAYMENT</div>' : ''}<h2>Payroll Report (${escapeHtml(period)})</h2><p>Take-home pay = gross earnings − total deductions + manual adjustment. Attendance reductions are already reflected in earned pay.</p>
    <table><thead><tr>${cells(headers, 'th')}</tr></thead><tbody>${rows.map(row => `<tr>${cells(row)}</tr>`).join('')}</tbody><tfoot><tr>${cells(totalRow)}</tr></tfoot></table></body></html>`;
};
