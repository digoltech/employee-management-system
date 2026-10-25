// Replace image with a public asset path, e.g. '/screenshots/dashboard.webp'.
export const screenshots = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    image: '',
    alt: 'Team dashboard overview',
    caption: 'Your team, at a glance.',
    description: 'A clear starting point for the people and work that need your attention.',
  },
  {
    id: 'attendance',
    label: 'Attendance',
    image: '',
    alt: 'Employee attendance overview',
    caption: 'Every workday accounted for.',
    description: 'Follow check-ins, working hours, and attendance history in one place.',
  },
  {
    id: 'payroll',
    label: 'Payroll',
    image: '',
    alt: 'Monthly payroll overview',
    caption: 'The details behind every payday.',
    description: 'Bring salary details, attendance adjustments, and payroll records into view.',
  },
];
export const chapters = [
  {
    number: '01',
    title: 'Start with clarity.',
    text: 'A workday starts with people. Give everyone a simple way to check in, and give your team a clear view of who’s here.',
    tags: ['Employee profiles', 'Selfie & location check-in', 'Attendance history'],
    screenshot: 'attendance',
  },
  {
    number: '02',
    title: 'Keep everyone moving.',
    text: 'From a leave request to the next task, keep everyday decisions moving. Less back-and-forth. More room for the work that matters.',
    tags: ['Leave requests', 'Task tracking', 'Holiday calendars'],
    screenshot: 'dashboard',
  },
  {
    number: '03',
    title: 'Close the month with confidence.',
    text: 'When the month comes together, so should the details. Review attendance, salary adjustments, and payroll in a connected workspace.',
    tags: ['Salary management', 'Payroll overview', 'Reports'],
    screenshot: 'payroll',
  },
];
export const features = [
  {
    icon: 'users',
    title: 'People, before paperwork.',
    label: 'EMPLOYEE RECORDS',
    text: 'Keep employee profiles and essential details together. Make room for the people behind the records.',
    wide: true,
  },
  {
    icon: 'clock',
    title: 'A clearer picture of presence.',
    label: 'ATTENDANCE',
    text: 'Follow check-ins, working hours, and attendance history without piecing the day together.',
  },
  {
    icon: 'calendar',
    title: 'Time off. In the loop.',
    label: 'LEAVE & HOLIDAYS',
    text: 'Bring leave requests and holiday calendars into the everyday flow of your team.',
  },
  {
    icon: 'tasks',
    title: 'Turn plans into progress.',
    label: 'TASKS & DAILY WORK',
    text: 'Organize tasks and daily work updates so the next step stays visible.',
  },
  {
    icon: 'wallet',
    title: 'Every detail has its place.',
    label: 'PAYROLL & REPORTS',
    text: 'Review salary records, payroll details, and reports with the context you need.',
    wide: true,
  },
];
export const faqs = [
  {
    question: 'How do I access my workspace?',
    answer:
      'Select “Enter your workspace” and sign in with your assigned email or employee ID and password. Accounts are provided by your administrator.',
  },
  {
    question: 'What can administrators and employees see?',
    answer:
      'Administrators manage employees, attendance, leave, tasks, payroll, and reports. Employees have a dedicated view for their own attendance, leave, work updates, and profile.',
  },
  {
    question: 'Can employees check in from a phone?',
    answer:
      'Yes. Attendance check-in uses a fresh phone-camera selfie and location. Desktop users can use the QR handoff to complete check-in on their phone.',
  },
  {
    question: 'Which workflows does the platform bring together?',
    answer:
      'The workspace brings together employee records, attendance, leave and holidays, tasks and daily work, salary management, payroll, and reporting.',
  },
];
