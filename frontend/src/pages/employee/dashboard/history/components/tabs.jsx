import { AlertTriangle, CheckSquare, UserX } from 'lucide-react';
import React from 'react';

import PageTabs from '../../../../../components/ui/PageTabs';

const Tabs = ({ activeTab, setActiveTab }) => (
  <PageTabs
    variant="underline"
    active={activeTab}
    onChange={setActiveTab}
    ariaLabel="Attendance history sections"
    className="mb-5"
    tabs={[
      { id: 'attendance', label: 'Attendance Records', icon: <CheckSquare className="h-4 w-4" /> },
      { id: 'late', label: 'Late Check-ins', icon: <AlertTriangle className="h-4 w-4" /> },
      { id: 'corrections', label: 'Corrections' },
      { id: 'absent', label: 'Absent Days', icon: <UserX className="h-4 w-4" /> },
    ]}
  />
);

export default Tabs;
