import { ArrowDown, ArrowUp } from 'lucide-react';
import React, { useEffect, useRef } from 'react';

import CurrentEmployeeDetails from '../../../../../components/currentEmployeeDetails';
import DateDay from '../../../../../components/dateDay';

const AbsentTable = ({
  filteredAbsentDays,
  sortConfig,
  handleSort,
  onRequestCorrection,
  employeeDetails = <CurrentEmployeeDetails />,
}) => {
  const tableScrollRef = useRef(null);
  const scrollIntervalRef = useRef(null);

  const stopAutoScroll = () => {
    if (scrollIntervalRef.current) {
      clearInterval(scrollIntervalRef.current);
      scrollIntervalRef.current = null;
    }
  };

  const startAutoScroll = direction => {
    if (!tableScrollRef.current) return;
    stopAutoScroll();
    const step = direction === 'left' ? -18 : 18;
    scrollIntervalRef.current = setInterval(() => {
      tableScrollRef.current?.scrollBy({ left: step, behavior: 'auto' });
    }, 16);
  };

  useEffect(() => () => stopAutoScroll(), []);

  const renderSortIcon = key => {
    if (sortConfig.key !== key) return null;
    return sortConfig.direction === 'ascending' ? (
      <ArrowUp className="h-4 w-4 inline ml-1" />
    ) : (
      <ArrowDown className="h-4 w-4 inline ml-1" />
    );
  };

  return (
    <div className="relative group/table">
      <div ref={tableScrollRef} className="overflow-x-auto">
        <table className="min-w-full text-light-text dark:text-dark-text">
          <thead className="text-light-text dark:text-dark-text">
            <tr className="border-b border-light-border dark:border-dark-border">
              <th className="px-4 py-3 text-left font-semibold">Employee</th>
              <th className="text-left py-4 px-6 cursor-pointer" onClick={() => handleSort('date')}>
                Date & Day {renderSortIcon('date')}
              </th>
              <th className="text-left py-4 px-6">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredAbsentDays.map(record => (
              <tr
                key={record.dateKey || record.date}
                className="hover:bg-light-bg dark:hover:bg-dark-bg transition-colors border-b border-light-border dark:border-dark-border"
              >
                <td className="px-4 py-3">{employeeDetails}</td>
                <td className="px-4 py-3">
                  <DateDay value={record.date} />
                </td>
                <td className="py-4 px-6">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      record.status === 'current-day'
                        ? 'bg-primary/10 text-primary'
                        : 'bg-danger/10 text-danger'
                    }`}
                  >
                    {record.status === 'current-day' ? 'Current day' : 'Absent'}
                  </span>
                  {record.status === 'current-day' ? (
                    <span className="ml-3 text-sm text-light-text/70 dark:text-dark-text/70">
                      Attendance is still in progress
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="ml-3 min-h-11 rounded border px-3"
                      onClick={() => onRequestCorrection(record.date)}
                    >
                      Request correction
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div
        className="absolute left-0 top-0 bottom-0 z-10 w-12 cursor-w-resize"
        onMouseEnter={() => startAutoScroll('left')}
        onMouseLeave={stopAutoScroll}
        aria-hidden="true"
      />
      <div
        className="absolute right-0 top-0 bottom-0 z-10 w-12 cursor-e-resize"
        onMouseEnter={() => startAutoScroll('right')}
        onMouseLeave={stopAutoScroll}
        aria-hidden="true"
      />
    </div>
  );
};

export default AbsentTable;
