import { AlertTriangle, CheckSquare, UserX } from 'lucide-react';
import React from 'react';

const Tabs = ({ activeTab, setActiveTab }) => {
  const baseClass =
    'shrink-0 pb-4 px-3 sm:px-4 font-semibold transition-all flex items-center gap-2';
  const activeClass = 'text-warning border-b-2 border-warning';
  const inactiveClass = 'text-light-text dark:text-dark-text hover:text-warning';

  return (
    <div className="mb-6 flex max-w-full gap-2 overflow-x-auto border-b border-light-border dark:border-dark-border sm:gap-4">
      <button
        onClick={() => setActiveTab('attendance')}
        className={`${baseClass} ${activeTab === 'attendance' ? activeClass : inactiveClass}`}
      >
        <CheckSquare className="w-5 h-5" />
        Attendance Records
      </button>
      <button
        onClick={() => setActiveTab('late')}
        className={`${baseClass} ${activeTab === 'late' ? activeClass : inactiveClass}`}
      >
        <AlertTriangle className="w-5 h-5" />
        Late Check-ins
      </button>
      <button
        onClick={() => setActiveTab('corrections')}
        className={baseClass + ' ' + (activeTab === 'corrections' ? activeClass : inactiveClass)}
      >
        Corrections
      </button>
      <button
        onClick={() => setActiveTab('absent')}
        className={`${baseClass} ${activeTab === 'absent' ? activeClass : inactiveClass}`}
      >
        <UserX className="w-5 h-5" />
        Absent Days
      </button>
    </div>
  );
};

export default Tabs;
