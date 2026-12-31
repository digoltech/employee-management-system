import { ArrowDown, ArrowUp } from 'lucide-react';
import React, { useEffect, useRef } from 'react';

import AttendanceSummaryCells from '../../../../../components/attendanceSummaryCells';
import CurrentEmployeeDetails from '../../../../../components/currentEmployeeDetails';

const AttendanceTable = ({
  filteredRecords,
  onRequestCorrection,
  sortConfig,
  handleSort,
  onLocationClick,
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
              <th className="px-4 py-3 text-left font-semibold">
                <button
                  type="button"
                  onClick={() => handleSort('date')}
                  className="min-h-11 text-left hover:text-primary"
                >
                  Day & status {renderSortIcon('date')}
                </button>
              </th>
              <th className="px-4 py-3 text-left font-semibold">
                <button
                  type="button"
                  onClick={() => handleSort('checkInTime')}
                  className="min-h-11 text-left hover:text-primary"
                >
                  Check-in data {renderSortIcon('checkInTime')}
                </button>
              </th>
              <th className="px-4 py-3 text-left font-semibold">Breaks</th>
              <th className="px-4 py-3 text-left font-semibold">
                <div className="flex flex-col items-start">
                  <button
                    type="button"
                    onClick={() => handleSort('checkOutTime')}
                    className="min-h-11 text-left hover:text-primary"
                  >
                    Checkout & worked time {renderSortIcon('checkOutTime')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSort('totalWorkingTime')}
                    className="text-xs font-normal text-primary hover:underline"
                  >
                    Sort by worked time {renderSortIcon('totalWorkingTime')}
                  </button>
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredRecords.map(record => (
              <tr
                key={record._id}
                className="hover:bg-light-bg dark:hover:bg-dark-bg transition-colors border-b border-light-border dark:border-dark-border"
              >
                <AttendanceSummaryCells
                  record={record}
                  onLocationClick={onLocationClick}
                  employeeDetails={employeeDetails}
                  dayAction={
                    <button
                      type="button"
                      onClick={() => onRequestCorrection(record.date)}
                      className="min-h-11 rounded border px-3 text-xs"
                    >
                      Request correction
                    </button>
                  }
                />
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

export default AttendanceTable;
