export const getAttendanceHighlight = record => {
  if (record.status === 'holiday') return 'attendance-row-holiday';
  if (record.statusLabel === 'Absent (Early Checkout)' || record.status === 'absent-early-checkout')
    return 'attendance-row-early-checkout';
  if (record.statusLabel === 'Checkout Pending') return 'attendance-row-pending';
  if (record.halfDay === true) return 'attendance-row-half-day';
  if (record.lateCheckIn === true) return 'attendance-row-late';
  return '';
};
