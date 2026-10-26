// Public landing copy and screenshot slots. Put images in frontend/public/screenshots
// and use a path such as '/screenshots/overview.webp'. Leave image empty for the placeholder.
export const hero = {
  label: 'Employee management, built around people.',
  title: ['Your team.', 'Working as one.'],
  text: 'Manage attendance, leave, tasks, and payroll in one workspace. See who’s here, what’s moving, and what needs your attention.',
  link: 'See how it works',
  audience: 'For business owners, HR teams, and the people they support.',
  previewTitle: 'A clear view of your workday.',
  previewText: 'Your team, your updates, your next step.',
  scrollLabel: 'Follow a workday, from check in to payroll.',
  modules: [
    { label: 'People', text: 'Employee profiles & details', style: 'people' },
    { label: 'Attendance', text: 'Check ins & working hours', style: 'attendance' },
    { label: 'Tasks', text: 'Assignments & progress', style: 'tasks' },
    { label: 'Leave', text: 'Requests & team availability', style: 'leave' },
    { label: 'Payroll', text: 'Salary details & breakdowns', style: 'payroll' },
    { label: 'Reports', text: 'Daily work & team updates', style: 'reports' },
  ],
};
export const actions = {
  workspace: 'Open your workspace',
  explore: 'Explore the workday',
  login: 'Log in',
  friction: 'When work is scattered',
  solution: 'With OneBranding',
};
export const story = [
  {
    id: 'opening',
    title: 'One workday. A lot of moving parts.',
    label: 'A connected view of everyday work',
    text: 'An arrival. A task update. A salary review. Each tells part of the story. OneBranding gives them a shared place in your workday.',
    phase: 0,
    sceneLabel: 'Attendance, tasks, and payroll. Connected.',
  },
  {
    id: 'how-it-works',
    title: 'The updates are there. The picture isn’t.',
    text: 'Attendance in one record. Task progress in another. Salary details somewhere else. Before you can act, you have to piece the day together.',
    label: '01 / The problem with scattered work',
    labels: [
      'Who checked in today?',
      'Where does this task stand?',
      'What went into this month’s pay?',
    ],
    phase: 1,
    sceneLabel: 'Separate records. More questions.',
  },
  {
    id: 'connection',
    title: 'Give the whole day a shared home.',
    text: 'Keep employee records and everyday workflows together. Move from checking attendance to following tasks and reviewing payroll with the details close at hand.',
    label: '02 / Bring the work together',
    steps: [
      { title: 'Start with attendance', text: 'Review check ins, working hours, and history.' },
      { title: 'Follow the work', text: 'See task status and daily reports.' },
      { title: 'Connect the month', text: 'Review attendance alongside salary details.' },
    ],
    phase: 2,
    sceneLabel: 'One workspace for the next step.',
  },
  {
    id: 'a-clearer-start',
    title: 'Know how the day is taking shape.',
    label: '03 / Attendance with context',
    text: 'See more than a check in. Follow arrivals, working hours, and attendance history to understand the day behind the record.',
    contrast: {
      problem: 'A check in answers “who arrived?” Working out the rest means looking elsewhere.',
      solution:
        'Review selfie and location check ins alongside working hours and past attendance, in one place.',
    },
    detail: 'Check ins → working hours → attendance history',
    phase: 3,
    sceneLabel: 'Attendance comes into focus',
  },
  {
    id: 'work-in-motion',
    title: 'See progress. Plan the next step.',
    label: '04 / Work you can follow',
    text: 'Give assignments and daily updates a shared place. See what’s pending, what’s in progress, and what’s complete before the next conversation.',
    contrast: {
      problem: 'When updates live apart from the task, it’s harder to know where things stand.',
      solution:
        'Follow task status and review daily work reports, so you can ask a more useful question than “any update?”',
    },
    detail: 'Pending → in progress → completed',
    phase: 4,
    sceneLabel: 'From an assignment to visible progress.',
  },
  {
    id: 'a-connected-payday',
    title: 'See what goes into every salary.',
    label: '05 / Payroll you can follow',
    text: 'Bring attendance, salary components, deductions, and adjustments into the review. Follow the breakdown behind the final amount.',
    contrast: {
      problem: 'A final amount alone doesn’t explain the attendance or adjustments behind it.',
      solution:
        'Review salary details with attendance context and an itemized payroll breakdown for the period.',
    },
    detail: 'Attendance → salary components → payroll review',
    phase: 5,
    sceneLabel: 'Attendance. Adjustments. A clearer breakdown.',
  },
  {
    id: 'outcome',
    title: 'Get to the next step with a clearer view.',
    text: 'When everyday records share a workspace, your next decision has somewhere to start. Keep the details in reach and the conversation moving.',
    label: '06 / From updates to understanding',
    benefits: [
      { title: 'Know the day.', text: 'See attendance and working hours before following up.' },
      {
        title: 'Understand the progress.',
        text: 'Use task status and daily reports to plan the next conversation.',
      },
      {
        title: 'Review the details.',
        text: 'Follow salary components with attendance context close at hand.',
      },
    ],
    phase: 6,
    sceneLabel: 'The full picture, ready for your next step.',
  },
];
export const product = {
  title: 'Take a closer look at your workday.',
  text: 'Explore the overview, attendance, and payroll views. Each brings a different part of daily work into focus.',
  features: ['People', 'Attendance', 'Leave & holidays', 'Tasks', 'Payroll', 'Reports'],
};
export const screenshots = [
  {
    id: 'overview',
    label: 'Overview',
    image: '',
    alt: 'OneBranding workspace overview',
    caption: 'Keep employee details, leave requests, and task updates within reach.',
    previewTitle: 'Start with a view of the team.',
    previewCards: ['People', 'Attendance', 'Payroll'],
    previewRows: [
      ['Employee records', 'Find profiles and team details'],
      ['Leave requests', 'Review requests and time away'],
      ['Task updates', 'See where daily work stands'],
    ],
  },
  {
    id: 'attendance',
    label: 'Attendance',
    image: '',
    alt: 'Attendance records in the OneBranding workspace',
    caption: 'Review check ins and working hours, then look back through attendance history.',
    previewTitle: 'See the day behind each check in.',
    previewCards: ['Check ins', 'Working hours', 'History'],
    previewRows: [
      ['Check ins', 'Selfie and location records'],
      ['Working hours', 'Follow the recorded workday'],
      ['Attendance history', 'Look back through past periods'],
    ],
  },
  {
    id: 'payroll',
    label: 'Payroll',
    image: '',
    alt: 'Payroll overview and salary details in OneBranding',
    caption:
      'Follow salary components, adjustments, and attendance context through the payroll review.',
    previewTitle: 'Understand the amount. See the details.',
    previewCards: ['Salary records', 'Adjustments', 'Payroll'],
    previewRows: [
      ['Salary details', 'Review employee salary components'],
      ['Attendance context', 'Understand the selected period'],
      ['Payroll breakdown', 'Follow deductions and adjustments'],
    ],
  },
];
export const closing = {
  title: 'Your next workday starts here.',
  text: 'Bring your team’s attendance, tasks, and payroll into focus. Open your workspace and pick up where the day left off.',
  note: 'Sign in with your existing OneBranding account.',
};
