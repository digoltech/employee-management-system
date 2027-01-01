import { Calendar } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';

import DateDay from '../../../../../components/dateDay';
import EmployeeDetails from '../../../../../components/employeeDetails';
import { Card, EmptyState, LoadingState } from '../../../../../components/ui';
import { useEventCallback } from '../../../../../hooks/useEventCallback';

const HolidayEmployees = ({ selectedDate }) => {
  const [holidayList, setHolidayList] = useState([]);
  const [loading, setLoading] = useState(false);

  const BASE_URL = import.meta.env.VITE_BACKEND_URL;

  // Helper function to format the date to YYYY-MM-DD
  const formatDate = date => {
    if (date instanceof Date) {
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0'); // Months are zero-based
      const year = date.getFullYear();
      return `${year}-${month}-${day}`;
    }
    return date; // Return as is if it's already formatted
  };

  const fetchHolidayList = async () => {
    setLoading(true);
    try {
      const formattedDate = formatDate(selectedDate || new Date()); // Default to today

      const response = await fetch(
        `${BASE_URL}/holidays/employees-on-holiday?date=${formattedDate}`,
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        }
      );

      if (response.status === 204) {
        // Handle No Content response
        setHolidayList([]);
        setLoading(false);
        return;
      }

      if (!response.ok) throw new Error('Failed to fetch holiday list.');

      const { holidays } = await response.json(); // Access the correct key

      // New shape: holidays = [{ employee: { _id, name, email, employeeCode },
      //                          holidays: [{ name, date, source }] }, ...]
      // Flatten into one row per (employee, holiday) pair so the table can render
      // multiple holidays for the same employee on the queried date.
      const flattened = (holidays || []).flatMap(entry => {
        const employee = entry?.employee || {};
        const entryHolidays = Array.isArray(entry?.holidays) ? entry.holidays : [];
        if (entryHolidays.length === 0) {
          return [];
        }
        return entryHolidays.map(holiday => ({
          ...employee,
          employeeId: employee._id,
          name: employee.name,
          email: employee.email,
          employeeCode: employee.employeeCode,
          holiday: {
            name: holiday?.name,
            date: holiday?.date,
            source: holiday?.source,
          },
        }));
      });

      setHolidayList(flattened);
    } catch (error) {
      console.error('Error fetching holiday list:', error);
      toast.error(error.message || 'Failed to fetch holiday list.');
    } finally {
      setLoading(false);
    }
  };

  const fetchHolidayListEvent = useEventCallback((...args) => fetchHolidayList(...args));
  useEffect(() => {
    fetchHolidayListEvent();
  }, [selectedDate, fetchHolidayListEvent]);

  return (
    <Card pad={false}>
      <Card.Header
        title={
          <span className="inline-flex items-center gap-2.5">
            <Calendar className="text-success h-5 w-5" />
            Employees on Holiday
          </span>
        }
      />
      {loading ? (
        <LoadingState label="Loading…" />
      ) : holidayList.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="admin-sticky-columns min-w-full text-left text-light-text dark:text-dark-text">
            <thead className="bg-light-bg/50 dark:bg-dark-bg/50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Employee</th>
                <th className="px-4 py-3 text-left font-semibold">Date & Day</th>
                <th className="px-4 py-2 font-medium">Holiday</th>
                <th className="px-4 py-2 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {holidayList.map((employee, index) => {
                const source = employee.holiday?.source;
                const sourceLabel =
                  source === 'fixed' ? 'Fixed' : source === 'floating' ? 'Floating' : null;
                const sourceBadgeClass =
                  source === 'fixed'
                    ? 'bg-primary/10 text-primary'
                    : source === 'floating'
                      ? 'bg-success/10 text-success'
                      : 'bg-light-bg dark:bg-dark-bg opacity-70';
                const rowKey = `${employee.employeeId || 'unknown'}-${
                  employee.holiday?.name || ''
                }-${employee.holiday?.date || ''}-${index}`;
                return (
                  <tr
                    key={rowKey}
                    className="hover:bg-light-bg/50 dark:hover:bg-dark-bg/50 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <EmployeeDetails employee={employee} />
                    </td>
                    <td className="px-4 py-3">
                      <DateDay value={employee.holiday?.date} />
                    </td>
                    <td className="px-4 py-2">{employee.holiday?.name || 'N/A'}</td>
                    <td className="px-4 py-2">
                      {sourceLabel ? (
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${sourceBadgeClass}`}
                        >
                          {sourceLabel}
                        </span>
                      ) : (
                        <span className="opacity-70 text-xs">N/A</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No employees on holiday for the selected date." />
      )}
    </Card>
  );
};

export default HolidayEmployees;
