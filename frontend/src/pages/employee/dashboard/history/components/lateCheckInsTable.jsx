import { ArrowDown, ArrowUp } from 'lucide-react';
import React, { useEffect, useRef } from 'react';

import CurrentEmployeeDetails from '../../../../../components/currentEmployeeDetails';
import DateDay from '../../../../../components/dateDay';

const LateCheckInsTable = ({ filteredLateCheckIns, sortConfig, handleSort, formatLateBy }) => {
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

  // The Late Check-in records store both `actualCheckInTime` and
  // `predefinedCheckInTime` as ISO timestamps in UTC. Render them in IST so
  // the times match what employees and admins see across the rest of the app
  // (matches the IST formatters used by the admin reports).
  const formatIstTime = value => {
    if (!value || value === 'N/A') return '-';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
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
              <th className="text-left py-4 px-6">Predefined Check-in</th>
              <th
                className="text-left py-4 px-6 cursor-pointer"
                onClick={() => handleSort('actualCheckInTime')}
              >
                Actual Check-in {renderSortIcon('actualCheckInTime')}
              </th>
              <th
                className="text-left py-4 px-6 cursor-pointer"
                onClick={() => handleSort('lateByMinutes')}
              >
                Late By {renderSortIcon('lateByMinutes')}
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredLateCheckIns.map(record => (
              <tr
                key={record._id}
                className="hover:bg-light-bg dark:hover:bg-dark-bg transition-colors border-b border-light-border dark:border-dark-border"
              >
                <td className="px-4 py-3">
                  <CurrentEmployeeDetails />
                </td>
                <td className="px-4 py-3">
                  <DateDay value={record.date} />
                </td>
                <td className="py-4 px-6">{formatIstTime(record.predefinedCheckInTime)}</td>
                <td className="py-4 px-6">{formatIstTime(record.actualCheckInTime)}</td>
                <td className="py-4 px-6 text-warning">{formatLateBy(record.lateByMinutes)}</td>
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

export default LateCheckInsTable;
