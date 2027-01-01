import { Calendar, CheckSquare, UserX } from 'lucide-react';
import React from 'react';

import { EmptyState as BaseEmptyState } from '../../../../../components/ui';

const EmptyState = ({ tab = 'attendance', searchDate }) => {
  const Icon = tab === 'late' ? CheckSquare : tab === 'absent' ? UserX : Calendar;

  let message;
  if (searchDate) {
    if (tab === 'late') {
      message = 'No late check-ins match your search criteria.';
    } else if (tab === 'absent') {
      message = 'No absent days match your search criteria.';
    } else {
      message = 'No records match your search criteria.';
    }
  } else if (tab === 'late') {
    message = 'No late check-ins for the selected month and year.';
  } else if (tab === 'absent') {
    message = 'No absent days for the selected month and year.';
  } else {
    message = 'No records available for the selected month and year.';
  }

  return <BaseEmptyState icon={<Icon />} title={message} className="py-12" />;
};

export default EmptyState;
