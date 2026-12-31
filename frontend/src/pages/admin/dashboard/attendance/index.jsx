import { addDays, format, parseISO, subDays } from 'date-fns';
import { Calendar, ChevronLeft, ChevronRight, Clock, Loader2 } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { toast, ToastContainer } from 'react-toastify';

import AttendanceCorrections, {
  CorrectionPendingBadge,
} from '../../../../components/attendanceCorrections';
import AttendanceSummaryCells from '../../../../components/attendanceSummaryCells';
import LocationMap from '../../../../components/locationMap';
import Header from '../../../../components/pageHeader';
import useEnsureUrlDefaults from '../../../../hooks/useEnsureUrlDefaults';
import { useEventCallback } from '../../../../hooks/useEventCallback';
import useUrlState from '../../../../hooks/useUrlState';
import useVisibleInterval from '../../../../hooks/useVisibleInterval';
import fetchDeduplicated from '../../../../utils/fetchDeduplicated';
import StatCard from '../home/components/statCard';
import AbsentEmployees from './components/absentEmployees';
import CheckedInEmployees from './components/checkedInEmployees';
import CheckedOutEmployees from './components/checkedOutEmployees';
import HalfDayEmployees from './components/halfDayEmployees';
import HolidayEmployees from './components/holidayEmployees';
import PresentEmployees from './components/presentEmployees';

const DEFAULT_ATTENDANCE_TAB = 'attendance';
const DATE_FORMAT = 'yyyy-MM-dd';
const ATTENDANCE_VIEWS = [
  [DEFAULT_ATTENDANCE_TAB, 'Attendance records'],
  ['present', 'Present'],
  ['checked-in', 'Checked in'],
  ['checked-out', 'Checked out'],
  ['absent', 'Absent'],
  ['half-day', 'Half day'],
  ['holiday', 'On holiday'],
  ['corrections', 'Corrections'],
];

const AdminAttendance = () => {
  useEnsureUrlDefaults({ tab: DEFAULT_ATTENDANCE_TAB, date: format(new Date(), DATE_FORMAT) });
  const latestRequest = useRef(0);
  const [_summary, setSummary] = useState(null);
  const [_summaryError, setSummaryError] = useState(false);
  const [attendanceData, setAttendanceData] = useState([]);
  const [attendanceTab, setAttendanceTab] = useUrlState('tab', DEFAULT_ATTENDANCE_TAB, {
    validate: value => ATTENDANCE_VIEWS.some(([id]) => id === value),
  });
  const [dateString, setDateString] = useUrlState('date', format(new Date(), DATE_FORMAT), {
    validate: value =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISO(value).getTime()),
  });
  const selectedDate = parseISO(dateString);
  const setSelectedDate = date => setDateString(format(date, DATE_FORMAT));
  const [loading, setLoading] = useState(false);
  const [hoveredRow, setHoveredRow] = useState(null);
  const [showMapModal, setShowMapModal] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [locationType, setLocationType] = useState('');
  const attendanceTableScrollRef = useRef(null);
  const attendanceScrollIntervalRef = useRef(null);

  const BASE_URL = import.meta.env.VITE_BACKEND_URL;

  const fetchAttendanceSummary = async date => {
    const request = ++latestRequest.current;
    setLoading(true);
    setSummaryError(false);
    setSummary(null);
    try {
      const formattedDate = format(date, DATE_FORMAT);
      const response = await fetchDeduplicated(
        `${BASE_URL}/attendance-summary/date?date=${formattedDate}`,
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        }
      );

      if (!response.ok) throw new Error('Failed to fetch attendance data.');

      const data = await response.json();
      if (request !== latestRequest.current) return;
      setSummary(data);
      const uniqueData = Array.from(
        new Map(data.summary.map(item => [item.employeeEmail, item])).values()
      );

      const computeRealtimeStatus = rec => rec?.displayStatus || rec?.currentStatus || 'Unknown';

      // Filter: show the live attendance view, including explicit leave rows
      const filteredData = uniqueData.filter(item => {
        const status = computeRealtimeStatus(item);
        // show if checked-in now or evaluated as not Absent
        if (item.hasCheckInPunch && !item.hasCheckOutPunch) return true;
        return status !== 'Absent';
      });

      // Attach realtime status for rendering
      const withRealtime = filteredData.map(item => ({
        ...item,
        realtimeStatus: computeRealtimeStatus(item),
      }));
      setAttendanceData(withRealtime);
      toast.success('Attendance data fetched successfully.');
    } catch (error) {
      if (request !== latestRequest.current) return;
      setSummaryError(true);
      setAttendanceData([]);
      console.error('Error fetching attendance data:', error);
      toast.error(error.message || 'Failed to fetch attendance data.');
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchAttendanceSummary(selectedDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateString]);

  // Listen for global attendance updates (dispatched after quick actions elsewhere)
  const fetchAttendanceSummaryEvent = useEventCallback((...args) =>
    fetchAttendanceSummary(...args)
  );
  useEffect(() => {
    const handler = () => {
      // Always refresh the current view when an attendance update occurs elsewhere
      fetchAttendanceSummaryEvent(selectedDate);
    };
    window.addEventListener('attendanceUpdated', handler);
    return () => window.removeEventListener('attendanceUpdated', handler);
  }, [selectedDate, fetchAttendanceSummaryEvent]);

  const getLocationLabel = type => {
    const labels = {
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      recessStart: 'Break Start',
      recessEnd: 'Break End',
    };
    return labels[type] || 'Attendance';
  };

  const handlePrevDay = () => {
    const newDate = subDays(selectedDate, 1);
    setSelectedDate(newDate);
  };

  const handleNextDay = () => {
    const newDate = addDays(selectedDate, 1);
    setSelectedDate(newDate);
  };

  const handleLocationClick = (location, type) => {
    if (location && Object.keys(location).length > 0) {
      setSelectedLocation(location);
      setLocationType(type);
      setShowMapModal(true);
    }
  };

  const stopAttendanceTableAutoScroll = () => {
    if (attendanceScrollIntervalRef.current) {
      clearInterval(attendanceScrollIntervalRef.current);
      attendanceScrollIntervalRef.current = null;
    }
  };

  const startAttendanceTableAutoScroll = direction => {
    if (!attendanceTableScrollRef.current) return;
    stopAttendanceTableAutoScroll();
    const step = direction === 'left' ? -18 : 18;
    attendanceScrollIntervalRef.current = setInterval(() => {
      attendanceTableScrollRef.current?.scrollBy({ left: step, behavior: 'auto' });
    }, 16);
  };

  useEffect(() => () => stopAttendanceTableAutoScroll(), []);

  return (
    <div className="min-h-screen px-4 py-4 sm:px-6 sm:py-6 lg:ml-16 bg-light-bg dark:bg-dark-bg">
      <div className="max-w-7xl mx-auto">
        <Header
          title="Attendance register"
          description="Manage and view attendance records."
          icon={<Calendar className="w-8 h-8 text-primary" />}
        />
        <div className="bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-xl shadow-xl backdrop-blur-sm">
          {/* Header Section */}
          <div className="p-6 border-b border-light-border dark:border-dark-border">
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-primary/10 rounded-lg">
                    <Calendar className="w-6 h-6 text-primary" />
                  </div>
                  <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">
                    Attendance Stats
                  </h1>
                </div>
                <div className="text-right text-light-text dark:text-dark-text">
                  <p className="text-sm font-semibold">{format(selectedDate, 'dd/MM/yyyy')}</p>
                  <p className="mt-1 flex items-center justify-end gap-2 text-xs text-light-text/70 dark:text-dark-text/70">
                    <span>{format(selectedDate, 'EEEE')}</span>
                    <span aria-hidden="true">·</span>
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="font-mono">
                      <LiveClock />
                    </span>
                  </p>
                </div>
              </div>

              {/* StatCard Component */}
              <StatCard />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-border p-4 dark:border-dark-border">
            <div className="flex items-center gap-2">
              <button
                onClick={handlePrevDay}
                className="rounded-lg p-2 hover:bg-light-bg dark:hover:bg-dark-bg"
                aria-label="Previous day"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <input
                type="date"
                aria-label="Attendance date"
                value={format(selectedDate, DATE_FORMAT)}
                onChange={event => {
                  const newDate = parseISO(event.target.value);
                  if (Number.isNaN(newDate.getTime())) return;
                  setSelectedDate(newDate);
                }}
                className="rounded-lg border border-light-border bg-light-bg px-3 py-2 text-sm text-light-text dark:border-dark-border dark:bg-dark-bg dark:text-dark-text"
              />
              <button
                onClick={handleNextDay}
                className="rounded-lg p-2 hover:bg-light-bg dark:hover:bg-dark-bg"
                aria-label="Next day"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => fetchAttendanceSummary(selectedDate)}
              className="inline-flex items-center gap-2 rounded-lg border border-primary px-3 py-2 text-sm font-medium text-primary"
              aria-label="Refresh attendance data"
            >
              <Clock className="h-4 w-4" /> Refresh
            </button>
          </div>
          <div
            className="flex gap-1 overflow-x-auto border-b border-light-border px-4 pt-2 dark:border-dark-border"
            role="tablist"
            aria-label="Attendance views"
          >
            {ATTENDANCE_VIEWS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={attendanceTab === id}
                onClick={() => setAttendanceTab(id)}
                className={`shrink-0 whitespace-nowrap rounded-t-lg px-4 py-3 text-sm font-medium transition-colors ${attendanceTab === id ? 'border-b-2 border-primary bg-primary/10 text-primary' : 'text-light-text/70 hover:bg-light-bg dark:text-dark-text/70 dark:hover:bg-dark-bg'}`}
              >
                {label}
                {id === 'corrections' ? <CorrectionPendingBadge /> : null}
              </button>
            ))}
          </div>
          {attendanceTab === 'corrections' && (
            <div className="p-5">
              <AttendanceCorrections admin onChanged={() => fetchAttendanceSummary(selectedDate)} />
            </div>
          )}
          <div hidden={attendanceTab !== DEFAULT_ATTENDANCE_TAB} className="p-6 space-y-6">
            {/* Table */}
            {loading ? (
              <div className="flex justify-center items-center py-12">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                <span className="ml-3 text-light-text dark:text-dark-text">
                  Loading attendance data...
                </span>
              </div>
            ) : attendanceData.length > 0 ? (
              <div className="relative group/table rounded-lg border border-light-border dark:border-dark-border overflow-hidden">
                <div ref={attendanceTableScrollRef} className="overflow-x-auto">
                  <table className="admin-sticky-columns min-w-full text-sm text-left">
                    <thead className="bg-light-bg/50 dark:bg-dark-bg/50 text-light-text dark:text-dark-text">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold">Employee</th>
                        <th className="px-4 py-3 text-left font-semibold">Day & status</th>
                        <th className="px-4 py-3 text-left font-semibold">Check-in data</th>
                        <th className="px-4 py-3 text-left font-semibold">Breaks</th>
                        <th className="px-4 py-3 text-left font-semibold">
                          Checkout & worked time
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-border dark:divide-dark-border">
                      {attendanceData.map((record, index) => (
                        <tr
                          key={record._id}
                          className={`transition-all duration-200 ${
                            record.lateCheckIn ? 'bg-warning/20' : ''
                          } ${hoveredRow === index ? 'bg-light-bg/50 dark:bg-dark-bg/50' : 'hover:bg-light-bg/30 dark:hover:bg-dark-bg/30'}`}
                          onMouseEnter={() => setHoveredRow(index)}
                          onMouseLeave={() => setHoveredRow(null)}
                        >
                          <AttendanceSummaryCells
                            record={record}
                            selectedDate={selectedDate}
                            onLocationClick={handleLocationClick}
                          />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div
                  className="absolute left-0 top-0 bottom-0 z-10 w-12 cursor-w-resize"
                  onMouseEnter={() => startAttendanceTableAutoScroll('left')}
                  onMouseLeave={stopAttendanceTableAutoScroll}
                  aria-hidden="true"
                />
                <div
                  className="absolute right-0 top-0 bottom-0 z-10 w-12 cursor-e-resize"
                  onMouseEnter={() => startAttendanceTableAutoScroll('right')}
                  onMouseLeave={stopAttendanceTableAutoScroll}
                  aria-hidden="true"
                />
              </div>
            ) : (
              <div className="text-center py-12 text-light-text dark:text-dark-text opacity-70">
                <Calendar className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p className="text-lg">No attendance data available for the selected date.</p>
              </div>
            )}
          </div>
          {attendanceTab !== DEFAULT_ATTENDANCE_TAB && attendanceTab !== 'corrections' ? (
            <div role="tabpanel" className="p-4">
              {attendanceTab === 'present' && (
                <PresentEmployees startDate={selectedDate} endDate={selectedDate} />
              )}
              {attendanceTab === 'checked-in' && <CheckedInEmployees selectedDate={selectedDate} />}
              {attendanceTab === 'checked-out' && (
                <CheckedOutEmployees selectedDate={selectedDate} />
              )}
              {attendanceTab === 'absent' && (
                <AbsentEmployees startDate={selectedDate} endDate={selectedDate} />
              )}
              {attendanceTab === 'half-day' && (
                <HalfDayEmployees startDate={selectedDate} endDate={selectedDate} />
              )}
              {attendanceTab === 'holiday' && <HolidayEmployees selectedDate={selectedDate} />}
            </div>
          ) : null}
        </div>

        {/* Map Modal */}
        {showMapModal && selectedLocation && (
          <div className="admin-overlay fixed inset-0 bg-black/50 flex items-center justify-center z-[60]">
            <div className="bg-light-bg dark:bg-dark-bg rounded-2xl p-6 w-full max-w-3xl">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold text-light-text dark:text-dark-text">
                  {getLocationLabel(locationType)} Location
                </h2>
                <button
                  onClick={() => setShowMapModal(false)}
                  className="text-light-text dark:text-dark-text opacity-70 hover:text-primary"
                  aria-label="Close map modal"
                >
                  ✕
                </button>
              </div>
              <LocationMap
                checkInLocation={
                  locationType === 'checkIn' || locationType === 'recessStart'
                    ? selectedLocation
                    : {}
                }
                checkOutLocation={
                  locationType === 'checkOut' || locationType === 'recessEnd'
                    ? selectedLocation
                    : {}
                }
                isLocationPermissionGranted={true}
                requestLocation={() => {}}
                checkInTime={
                  locationType === 'checkIn'
                    ? attendanceData.find(r => r.checkInLocation === selectedLocation)?.checkInTime
                    : null
                }
                checkOutTime={
                  locationType === 'checkOut'
                    ? attendanceData.find(r => r.checkOutLocation === selectedLocation)
                        ?.checkOutTime
                    : null
                }
                deviceLocation={{}}
              />
            </div>
          </div>
        )}
      </div>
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

const LiveClock = () => {
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useVisibleInterval(() => setCurrentTime(new Date()), 1000);

  return format(currentTime, 'HH:mm:ss');
};

export default AdminAttendance;
