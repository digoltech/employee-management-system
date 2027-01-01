import { XCircle } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';

import EmployeeDetails from '../../../../../components/employeeDetails';
import { Card, EmptyState, LoadingState } from '../../../../../components/ui';

const AbsentEmployees = ({ startDate, endDate }) => {
  const [absentList, setAbsentList] = useState([]);
  const [loading, setLoading] = useState(false);

  const BASE_URL = import.meta.env.VITE_BACKEND_URL;

  // Helper function to format the date to DD-MM-YYYY for API requests
  const formatDate = date => {
    if (date instanceof Date) {
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0'); // Months are zero-based
      const year = date.getFullYear();
      return `${day}-${month}-${year}`;
    }
    return date; // If the date is already formatted, return as is
  };

  const fetchAbsentList = async () => {
    setLoading(true);
    try {
      const formattedStartDate = formatDate(startDate);
      const formattedEndDate = formatDate(endDate);

      const response = await fetch(
        `${BASE_URL}/attendance-summary/absentee-list?startDate=${formattedStartDate}&endDate=${formattedEndDate}`,
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        }
      );

      if (!response.ok) throw new Error('Failed to fetch absent list.');

      const { absentEmployees } = await response.json(); // Access the correct key

      setAbsentList(absentEmployees || []);
    } catch (error) {
      console.error('Error fetching absent list:', error);
      toast.error(error.message || 'Failed to fetch absent list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (startDate && endDate) {
      fetchAbsentList();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate]);

  return (
    <Card pad={false}>
      <Card.Header
        title={
          <span className="inline-flex items-center gap-2.5">
            <XCircle className="text-danger h-5 w-5" />
            Absent Employees
          </span>
        }
      />
      {loading ? (
        <LoadingState label="Loading…" />
      ) : absentList.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="admin-sticky-columns min-w-full text-left text-light-text dark:text-dark-text">
            <thead className="bg-light-bg/50 dark:bg-dark-bg/50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Employee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {absentList.map(employee => (
                <tr
                  key={employee._id}
                  className="hover:bg-light-bg/50 dark:hover:bg-dark-bg/50 transition-colors"
                >
                  <td className="px-4 py-3">
                    <EmployeeDetails employee={employee} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No employees absent for the selected dates." />
      )}
    </Card>
  );
};

export default AbsentEmployees;
