import { Clock, Loader2 } from 'lucide-react';
import React, { useState } from 'react';
import { toast, ToastContainer } from 'react-toastify';

import DateDay from '../../../../../components/dateDay';
import EmployeeDetails from '../../../../../components/employeeDetails';
import useVisibleInterval from '../../../../../hooks/useVisibleInterval';
import fetchDeduplicated from '../../../../../utils/fetchDeduplicated';

const CheckedInEmployees = ({ selectedDate }) => {
  const [checkedInList, setCheckedInList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now());

  const BASE_URL = import.meta.env.VITE_BACKEND_URL;

  const formatDate = date => {
    if (date instanceof Date) {
      return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    }
    return date;
  };

  const formatTime = timeString => {
    if (!timeString || timeString === 'N/A') return 'N/A';
    try {
      return new Date(timeString).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return 'N/A';
    }
  };

  const fetchCheckedInList = async () => {
    setLoading(true);
    try {
      const formattedDate = formatDate(selectedDate);
      const response = await fetchDeduplicated(
        `${BASE_URL}/attendance-summary/date?date=${formattedDate}`,
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        }
      );

      if (!response.ok) throw new Error('Failed to fetch attendance data.');

      const data = await response.json();
      const summary = data.summary || [];

      // Filter for checked-in employees:
      // - hasCheckInPunch=true (original checkInTime exists before masking)
      // - hasCheckOutPunch=false (no checkout yet, still in office)
      // - resolvedStatus is not leave/holiday. We intentionally do not
      //   exclude "absent" here because the backend can mark a currently
      //   checked-in employee as absent until they cross the minimum work
      //   threshold.
      const checkedIn = summary
        .filter(
          emp =>
            emp.hasCheckInPunch &&
            !emp.hasCheckOutPunch &&
            !['leave', 'holiday'].includes(emp.resolvedStatus)
        )
        .map(emp => ({ ...emp, fetchedAt: Date.now() }));

      setCheckedInList(checkedIn);
    } catch (error) {
      console.error('Error fetching checked-in list:', error);
      toast.error(error.message || 'Failed to fetch checked-in list.');
    } finally {
      setLoading(false);
    }
  };

  useVisibleInterval(
    fetchCheckedInList,
    selectedDate ? 30000 : null,
    Boolean(selectedDate),
    selectedDate
  );

  useVisibleInterval(() => setNow(Date.now()), 1000);

  const getRemainingToPresentSeconds = employee => {
    const threshold = Number(employee.fullDayThresholdMinutes || 420);
    const remainingMinutes = Number(employee.remainingToPresentMinutes ?? threshold);
    const elapsedSeconds =
      employee.presenceStatus === 'In Recess'
        ? 0
        : Math.max(Math.floor((now - employee.fetchedAt) / 1000), 0);
    return Math.max(remainingMinutes * 60 - elapsedSeconds, 0);
  };

  const getRemainingToHalfSeconds = employee => {
    const threshold = Number(employee.halfDayThresholdMinutes || employee.halfDayThreshold || 240);
    const remainingMinutes = Math.max(threshold - Number(employee.totalWorkTime || 0), 0);
    const elapsedSeconds =
      employee.presenceStatus === 'In Recess'
        ? 0
        : Math.max(Math.floor((now - employee.fetchedAt) / 1000), 0);
    return Math.max(remainingMinutes * 60 - elapsedSeconds, 0);
  };

  const formatRemainingStatus = employee => {
    const credit = employee.payrollCreditStatus || employee.resolvedStatus;
    const label =
      credit === 'full-day' ? 'Present' : credit === 'half-day' ? 'Half day' : 'Checked in';
    if (employee.presenceStatus === 'In Recess') return label + ' · On break';
    if (credit === 'full-day') return 'Present · Server confirmed';
    const seconds =
      credit === 'half-day'
        ? getRemainingToPresentSeconds(employee)
        : getRemainingToHalfSeconds(employee);
    if (seconds <= 0) return label + ' · Awaiting attendance refresh';
    const h = Math.floor(seconds / 3600),
      m = Math.floor((seconds % 3600) / 60),
      sec = seconds % 60;
    return label + ' · Est. ' + h + 'h ' + m + 'm ' + sec + 's to next threshold';
  };

  return (
    <div className="bg-light-card dark:bg-dark-card rounded-lg p-6 border border-light-border dark:border-dark-border shadow-lg">
      <div className="flex items-center gap-4 mb-4">
        <Clock className="text-primary w-6 h-6" />
        <h2 className="text-lg font-semibold text-light-text dark:text-dark-text">
          Checked In Employees
        </h2>
      </div>
      {loading ? (
        <div className="flex justify-center items-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <span className="ml-3 text-light-text dark:text-dark-text">Loading...</span>
        </div>
      ) : checkedInList.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="admin-sticky-columns min-w-full text-left text-light-text dark:text-dark-text">
            <thead className="bg-light-bg/50 dark:bg-dark-bg/50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Employee</th>
                <th className="px-4 py-3 text-left font-semibold">Date & Day</th>
                <th className="px-4 py-2 font-medium">Check-in Time</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {checkedInList.map(employee => (
                <tr
                  key={`${employee.employeeId}_${employee.date}`}
                  className="hover:bg-light-bg/50 dark:hover:bg-dark-bg/50 transition-colors"
                >
                  <td className="px-4 py-3">
                    <EmployeeDetails employee={employee} />
                  </td>
                  <td className="px-4 py-3">
                    <DateDay value={employee.date || selectedDate} />
                  </td>
                  <td className="px-4 py-2">{formatTime(employee.originalCheckInTime)}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`px-2 py-1 rounded-full text-xs font-medium ${
                        employee.payrollCreditStatus === 'full-day'
                          ? 'bg-green-100 text-green-700'
                          : employee.payrollCreditStatus === 'half-day'
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {formatRemainingStatus(employee)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-light-text dark:text-dark-text opacity-70">
          No employees checked in for the selected date.
        </p>
      )}
      <ToastContainer
        toastClassName="bg-light-card dark:bg-dark-card text-light-text dark:text-dark-text ring-1 ring-light-border dark:ring-dark-border"
        position="top-right"
        pauseOnHover={false}
        limit={1}
        closeOnClick={true}
        autoClose={1000}
      />
    </div>
  );
};

export default CheckedInEmployees;
