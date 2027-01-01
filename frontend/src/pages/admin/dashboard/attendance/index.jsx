import { addDays, format, parseISO, subDays } from 'date-fns';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';

import AttendanceCorrections, {
  CorrectionPendingBadge,
} from '../../../../components/attendanceCorrections';
import AttendanceSummaryCells from '../../../../components/attendanceSummaryCells';
import LocationMap from '../../../../components/locationMap';
import Modal from '../../../../components/Modal';
import Header from '../../../../components/pageHeader';
import { Button, Card, EmptyState, LoadingState, PageTabs } from '../../../../components/ui';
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
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="Attendance register"
          description="Manage and view attendance records."
          icon={<Calendar className="h-8 w-8 text-primary dark:text-primary-light" />}
        />
        <Card pad={false}>
          <Card.Header
            title="Attendance stats"
            action={
              <div className="text-right">
                <p className="text-sm font-semibold tabular-nums">
                  {format(selectedDate, 'dd/MM/yyyy')}
                </p>
                <p className="mt-0.5 flex items-center justify-end gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                  <span>{format(selectedDate, 'EEEE')}</span>
                  <span aria-hidden="true">·</span>
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    <LiveClock />
                  </span>
                </p>
              </div>
            }
          />
          <StatCard />
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-border p-4 dark:border-dark-border">
            <div className="flex items-center gap-2">
              <button
                onClick={handlePrevDay}
                className="rounded-ctl p-2 hover:bg-light-bg dark:hover:bg-dark-bg"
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
                className="rounded-ctl border border-light-border bg-light-bg px-3 py-2 text-sm text-light-text dark:border-dark-border dark:bg-dark-bg dark:text-dark-text"
              />
              <button
                onClick={handleNextDay}
                className="rounded-ctl p-2 hover:bg-light-bg dark:hover:bg-dark-bg"
                aria-label="Next day"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => fetchAttendanceSummary(selectedDate)}
              className="inline-flex items-center gap-2 rounded-ctl border border-primary px-3 py-2 text-sm font-medium text-primary"
              aria-label="Refresh attendance data"
            >
              <Clock className="h-4 w-4" /> Refresh
            </button>
          </div>
          <PageTabs
            variant="underline"
            ariaLabel="Attendance views"
            active={attendanceTab}
            onChange={setAttendanceTab}
            className="px-4"
            tabs={ATTENDANCE_VIEWS.map(([id, label]) => ({
              id,
              label:
                id === 'corrections' ? (
                  <span className="inline-flex items-center gap-2">
                    {label} <CorrectionPendingBadge />
                  </span>
                ) : (
                  label
                ),
            }))}
          />
          {attendanceTab === 'corrections' && (
            <div className="p-5">
              <AttendanceCorrections admin onChanged={() => fetchAttendanceSummary(selectedDate)} />
            </div>
          )}
          <div hidden={attendanceTab !== DEFAULT_ATTENDANCE_TAB} className="p-6 space-y-6">
            {/* Table */}
            {loading ? (
              <LoadingState label="Loading attendance data…" />
            ) : attendanceData.length > 0 ? (
              <div className="relative group/table rounded-ctl border border-light-border dark:border-dark-border overflow-hidden">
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
              <EmptyState
                icon={<Calendar />}
                title="No attendance data available"
                description="Try another date or refresh attendance data."
              />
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
        </Card>

        {/* Map Modal */}
        <Modal
          isOpen={Boolean(showMapModal && selectedLocation)}
          onClose={() => setShowMapModal(false)}
          title={`${getLocationLabel(locationType)} Location`}
          size="2xl"
        >
          <LocationMap
            checkInLocation={
              locationType === 'checkIn' || locationType === 'recessStart' ? selectedLocation : {}
            }
            checkOutLocation={
              locationType === 'checkOut' || locationType === 'recessEnd' ? selectedLocation : {}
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
                ? attendanceData.find(r => r.checkOutLocation === selectedLocation)?.checkOutTime
                : null
            }
            deviceLocation={{}}
          />
          <div className="mt-4 flex justify-end border-t border-light-border pt-3 dark:border-dark-border">
            <Button variant="secondary" onClick={() => setShowMapModal(false)}>
              Close
            </Button>
          </div>
        </Modal>
      </div>
    </div>
  );
};

const LiveClock = () => {
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useVisibleInterval(() => setCurrentTime(new Date()), 1000);

  return format(currentTime, 'HH:mm:ss');
};

export default AdminAttendance;
