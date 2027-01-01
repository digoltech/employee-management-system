import { CalendarDays, CheckCircle, Clock, FileText, Loader2 } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';

import HolidayTimeline from '../../../../components/holidayTimeline';
import Modal from '../../../../components/Modal';
import Header from '../../../../components/pageHeader';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  StatCard,
  StatGrid,
  Textarea,
} from '../../../../components/ui';
import { useAuth } from '../../../../context/authContext';
import { useTheme } from '../../../../context/themeContext';
import ChartJS from '../../../../utils/registerCharts';

// IST helpers ----------------------------------------------------------------
// Attendance dates from the API are UTC ISO strings. The dashboard needs the
// matching IST day, weekday, and week-of-month so the chart buckets line up
// with how employees experience the calendar.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const toIstParts = iso => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1, // 1-12
    day: ist.getUTCDate(), // 1-31
    weekday: ist.getUTCDay(), // 0 = Sun ... 6 = Sat
  };
};

const WEEK_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const computeStats = (records, monthIndex, year) => {
  // Bucket per-day working minutes for the active month, keyed by IST day-of-month.
  const minutesByDay = new Map();
  let totalWorkingMinutes = 0;
  let presentDays = 0;
  let halfDays = 0;
  let leaveDays = 0;
  let holidayDays = 0;
  let absentDays = 0;
  let workingDayCount = 0; // present + half + leave (paid) -- cap denominator

  for (const record of records) {
    const parts = toIstParts(record.date);
    if (!parts) continue;
    if (parts.month !== monthIndex || parts.year !== year) continue;

    const minutes = Number(record.totalWorkingTime || 0);
    totalWorkingMinutes += minutes;
    minutesByDay.set(parts.day, (minutesByDay.get(parts.day) || 0) + minutes);

    switch (record.status) {
      case 'full-day':
        presentDays += 1;
        workingDayCount += 1;
        break;
      case 'half-day':
        halfDays += 1;
        workingDayCount += 1;
        break;
      case 'leave':
        leaveDays += 1;
        workingDayCount += 1;
        break;
      case 'holiday':
        holidayDays += 1;
        break;
      case 'absent':
        absentDays += 1;
        break;
      default:
        break;
    }
  }

  // Daily working hours for the *current ISO week*: anchor at the most recent
  // Monday and walk forward seven days. Days outside the active month or
  // without an attendance record render as zero.
  const todayParts = toIstParts(new Date().toISOString()) || {
    year,
    month: monthIndex,
    day: 1,
    weekday: 1,
  };
  const today = new Date(Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day));
  // Day-of-week starting Monday (0..6).
  const todayDow = (todayParts.weekday + 6) % 7;
  const weekStart = new Date(today.getTime());
  weekStart.setUTCDate(weekStart.getUTCDate() - todayDow);

  const dailyHoursThisWeek = WEEK_LABELS.map((_, idx) => {
    const cursor = new Date(weekStart.getTime());
    cursor.setUTCDate(cursor.getUTCDate() + idx);
    const sameMonth = cursor.getUTCFullYear() === year && cursor.getUTCMonth() + 1 === monthIndex;
    if (!sameMonth) return 0;
    const minutes = minutesByDay.get(cursor.getUTCDate()) || 0;
    return Number((minutes / 60).toFixed(2));
  });

  const totalHoursThisWeek = Number(
    dailyHoursThisWeek.reduce((sum, hours) => sum + hours, 0).toFixed(2)
  );
  const activeDaysThisWeek = dailyHoursThisWeek.filter(h => h > 0).length;

  // Weekly buckets across the calendar month (1-7, 8-14, 15-21, 22-end).
  const daysInMonth = new Date(year, monthIndex, 0).getDate();
  const weekRanges = [
    [1, 7],
    [8, 14],
    [15, 21],
    [22, daysInMonth],
  ];
  const weeklyHours = weekRanges.map(([start, end]) => {
    let minutes = 0;
    for (let day = start; day <= end; day += 1) {
      minutes += minutesByDay.get(day) || 0;
    }
    return Number((minutes / 60).toFixed(2));
  });
  const weeklyLabels = weekRanges.map(([start, end], idx) => `Week ${idx + 1} (${start}-${end})`);

  // Attendance percentage = (present + half*0.5) / countable days, where
  // countable days = present + half + absent. Leaves/holidays are excluded
  // from both numerator and denominator so they don't penalize the score.
  const attendanceDenominator = presentDays + halfDays + absentDays;
  const monthlyAttendancePct = attendanceDenominator
    ? Math.round(((presentDays + halfDays * 0.5) / attendanceDenominator) * 100)
    : 0;

  return {
    dailyHoursThisWeek,
    weeklyHours,
    weeklyLabels,
    totalHoursThisWeek,
    activeDaysThisWeek,
    monthlyAttendancePct,
    totals: {
      presentDays,
      halfDays,
      leaveDays,
      holidayDays,
      absentDays,
      workingDayCount,
      totalWorkingMinutes,
    },
  };
};

const DashboardHome = () => {
  const lineChartRef = useRef(null);
  const barChartRef = useRef(null);
  const lineChartInstanceRef = useRef(null);
  const barChartInstanceRef = useRef(null);
  const { theme } = useTheme();
  const { setIsProfileComplete } = useAuth();

  const BASE_URL = import.meta.env.VITE_BACKEND_URL;
  const employeeId = localStorage.getItem('_id');

  const now = useMemo(() => new Date(), []);
  const monthIndex = now.getMonth() + 1;
  const year = now.getFullYear();

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // Bumped by the retry action so the attendance effect can refetch without
  // changing the fetch itself.
  const [reloadKey, setReloadKey] = useState(0);

  const IST_OFFSET_MINUTES = 330;
  const toIstInputDate = dateValue => {
    if (!dateValue) return '';
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return '';
    const shifted = new Date(date.getTime() + IST_OFFSET_MINUTES * 60 * 1000);
    return shifted.toISOString().split('T')[0];
  };

  // Profile completion wizard states
  const [, setProfileLoading] = useState(true);
  const [showCompletionModal, setShowCompletionModal] = useState(false);
  const [profileForm, setProfileForm] = useState({
    bankName: '',
    branchName: '',
    bankAccountNumber: '',
    ifscCode: '',
    aadharNumber: '',
    panNumber: '',
    dateofBirth: '',
    address: '',
    state: '',
    city: '',
    district: '',
    pinCode: '',
  });
  const [profileErrors, setProfileErrors] = useState({});
  const [submittingProfile, setSubmittingProfile] = useState(false);

  useEffect(() => {
    const checkProfileCompletion = async () => {
      if (!employeeId) return;
      try {
        const response = await fetch(`${BASE_URL}/employee/my-profile`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        });
        if (!response.ok) throw new Error('Failed to fetch profile');
        const data = await response.json();
        const emp = data.employee || {};

        const currentData = {
          bankName: emp.bankName || '',
          branchName: emp.branchName || '',
          bankAccountNumber: emp.bankAccountNumber || '',
          ifscCode: emp.ifscCode || '',
          aadharNumber: emp.aadharNumber || '',
          panNumber: emp.panNumber || '',
          dateofBirth: emp.dateofBirth ? toIstInputDate(emp.dateofBirth) : '',
          address: emp.address || '',
          state: emp.state || '',
          city: emp.city || '',
          district: emp.district || '',
          pinCode: emp.pinCode || '',
        };
        setProfileForm(currentData);

        // Wizard displays if any of the optional details are blank
        const isMissing =
          !currentData.bankName.trim() ||
          !currentData.branchName.trim() ||
          !currentData.bankAccountNumber.trim() ||
          !currentData.ifscCode.trim() ||
          !currentData.aadharNumber.trim() ||
          !currentData.panNumber.trim() ||
          !currentData.dateofBirth.trim() ||
          !currentData.address.trim() ||
          !currentData.state.trim() ||
          !currentData.city.trim() ||
          !currentData.district.trim() ||
          !currentData.pinCode.trim();

        if (isMissing) {
          setShowCompletionModal(true);
        }
      } catch (err) {
        console.error('Error checking profile completion:', err);
      } finally {
        setProfileLoading(false);
      }
    };
    checkProfileCompletion();
  }, [BASE_URL, employeeId]);

  const validateProfileForm = () => {
    const errors = {};
    if (!profileForm.bankName.trim()) errors.bankName = 'Bank name is required';
    if (!profileForm.branchName.trim()) errors.branchName = 'Branch name is required';

    const acc = profileForm.bankAccountNumber.trim();
    if (!acc) {
      errors.bankAccountNumber = 'Bank account number is required';
    } else if (!/^[0-9]{8,20}$/.test(acc)) {
      errors.bankAccountNumber = 'Account number must be 8-20 digits';
    }

    const ifsc = profileForm.ifscCode.trim().toUpperCase();
    if (!ifsc) {
      errors.ifscCode = 'IFSC code is required';
    } else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
      errors.ifscCode = 'IFSC format should be like HDFC0001234';
    }

    const aadhar = profileForm.aadharNumber.trim();
    if (!aadhar) {
      errors.aadharNumber = 'Aadhar number is required';
    } else if (!/^[0-9]{12}$/.test(aadhar)) {
      errors.aadharNumber = 'Aadhar number must be exactly 12 digits';
    }

    const pan = profileForm.panNumber.trim().toUpperCase();
    if (!pan) {
      errors.panNumber = 'PAN number is required';
    } else if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
      errors.panNumber = 'PAN format should be ABCDE1234F';
    }

    const dob = profileForm.dateofBirth.trim();
    if (!dob) {
      errors.dateofBirth = 'Date of birth is required';
    } else {
      const dobDate = new Date(dob);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (Number.isNaN(dobDate.getTime()) || dobDate >= today) {
        errors.dateofBirth = 'Date of birth must be in the past';
      }
    }

    if (!profileForm.address.trim()) errors.address = 'Address is required';
    if (!profileForm.state.trim()) errors.state = 'State is required';
    if (!profileForm.city.trim()) errors.city = 'City is required';
    if (!profileForm.district.trim()) errors.district = 'District is required';

    const pin = profileForm.pinCode.trim();
    if (!pin) {
      errors.pinCode = 'PIN code is required';
    } else if (!/^[0-9]{6}$/.test(pin)) {
      errors.pinCode = 'PIN code must be exactly 6 digits';
    }

    setProfileErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const validateSingleField = (field, value) => {
    const trimmed = String(value || '').trim();
    if (!trimmed) {
      const fieldLabels = {
        bankName: 'Bank name',
        branchName: 'Branch name',
        bankAccountNumber: 'Bank account number',
        ifscCode: 'IFSC code',
        aadharNumber: 'Aadhar number',
        panNumber: 'PAN number',
        dateofBirth: 'Date of birth',
        address: 'Address',
        state: 'State',
        city: 'City',
        district: 'District',
        pinCode: 'PIN code',
      };
      return `${fieldLabels[field] || field} is required`;
    }
    switch (field) {
      case 'bankAccountNumber':
        return /^[0-9]{8,20}$/.test(trimmed) ? '' : 'Account number must be 8-20 digits';
      case 'ifscCode':
        return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(trimmed.toUpperCase())
          ? ''
          : 'IFSC format should be like HDFC0001234';
      case 'aadharNumber':
        return /^[0-9]{12}$/.test(trimmed) ? '' : 'Aadhar number must be exactly 12 digits';
      case 'panNumber':
        return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(trimmed.toUpperCase())
          ? ''
          : 'PAN format should be ABCDE1234F';
      case 'dateofBirth': {
        const dobDate = new Date(trimmed);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return Number.isNaN(dobDate.getTime()) || dobDate >= today
          ? 'Date of birth must be in the past'
          : '';
      }
      case 'pinCode':
        return /^[0-9]{6}$/.test(trimmed) ? '' : 'PIN code must be exactly 6 digits';
      default:
        return '';
    }
  };

  const handleFieldChange = (field, value) => {
    let sanitizedValue = value;
    if (field === 'pinCode' || field === 'bankAccountNumber' || field === 'aadharNumber') {
      sanitizedValue = value.replace(/\D/g, '');
    } else if (field === 'panNumber' || field === 'ifscCode') {
      sanitizedValue = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    }

    setProfileForm(prev => {
      const next = { ...prev, [field]: sanitizedValue };
      const err = validateSingleField(field, sanitizedValue);
      setProfileErrors(prevErrs => ({ ...prevErrs, [field]: err }));
      return next;
    });
  };

  const handleProfileSubmit = async e => {
    e.preventDefault();
    if (!validateProfileForm()) return;

    setSubmittingProfile(true);
    try {
      const response = await fetch(`${BASE_URL}/employee/update/${employeeId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          bankName: profileForm.bankName.trim(),
          branchName: profileForm.branchName.trim(),
          bankAccountNumber: profileForm.bankAccountNumber.trim(),
          ifscCode: profileForm.ifscCode.trim().toUpperCase(),
          aadharNumber: profileForm.aadharNumber.trim(),
          panNumber: profileForm.panNumber.trim().toUpperCase(),
          dateofBirth: profileForm.dateofBirth.trim(),
          address: profileForm.address.trim(),
          state: profileForm.state.trim(),
          city: profileForm.city.trim(),
          district: profileForm.district.trim(),
          pinCode: profileForm.pinCode.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Failed to update profile details');
      }

      toast.success('Profile details updated successfully');
      setIsProfileComplete(true);
      setShowCompletionModal(false);
    } catch (err) {
      console.error('Error updating profile details:', err);
      toast.error(err.message || 'Error updating profile details');
    } finally {
      setSubmittingProfile(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const fetchMonthlyAttendance = async () => {
      if (!employeeId) return;
      setLoading(true);
      try {
        const response = await fetch(
          `${BASE_URL}/attendance-summary/monthly?employeeId=${employeeId}&month=${monthIndex}&year=${year}`,
          {
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.message || 'Failed to fetch monthly attendance');
        }
        if (cancelled) return;
        setRecords(Array.isArray(data.records) ? data.records : []);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        console.error('Error fetching monthly attendance:', err);
        setError(err.message || 'Failed to fetch monthly attendance');
        toast.error(err.message || 'Failed to fetch monthly attendance');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchMonthlyAttendance();
    return () => {
      cancelled = true;
    };
  }, [BASE_URL, employeeId, monthIndex, year, reloadKey]);

  const stats = useMemo(() => computeStats(records, monthIndex, year), [records, monthIndex, year]);

  useEffect(() => {
    const textColor = theme === 'dark' ? '#E5E7EB' : '#1F2937';
    const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)';

    if (lineChartInstanceRef.current) {
      lineChartInstanceRef.current.destroy();
      lineChartInstanceRef.current = null;
    }
    if (barChartInstanceRef.current) {
      barChartInstanceRef.current.destroy();
      barChartInstanceRef.current = null;
    }

    if (lineChartRef.current) {
      lineChartInstanceRef.current = new ChartJS(lineChartRef.current, {
        type: 'line',
        data: {
          labels: WEEK_LABELS,
          datasets: [
            {
              label: 'Daily Working Hours',
              data: stats.dailyHoursThisWeek,
              borderColor: '#1565c0',
              backgroundColor: 'rgba(21, 101, 192, 0.3)',
              tension: 0.4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: textColor } } },
          scales: {
            x: { ticks: { color: textColor }, grid: { color: gridColor } },
            y: {
              ticks: { color: textColor },
              grid: { color: gridColor },
              beginAtZero: true,
            },
          },
        },
      });
    }

    if (barChartRef.current) {
      barChartInstanceRef.current = new ChartJS(barChartRef.current, {
        type: 'bar',
        data: {
          labels: stats.weeklyLabels,
          datasets: [
            {
              label: 'Hours Worked',
              data: stats.weeklyHours,
              backgroundColor: '#22C55E',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: textColor } } },
          scales: {
            x: { ticks: { color: textColor }, grid: { color: gridColor } },
            y: {
              ticks: { color: textColor },
              grid: { color: gridColor },
              beginAtZero: true,
            },
          },
        },
      });
    }

    return () => {
      if (lineChartInstanceRef.current) {
        lineChartInstanceRef.current.destroy();
        lineChartInstanceRef.current = null;
      }
      if (barChartInstanceRef.current) {
        barChartInstanceRef.current.destroy();
        barChartInstanceRef.current = null;
      }
    };
  }, [theme, stats]);

  const showLoading = loading && records.length === 0;
  const showError = Boolean(error) && !loading;
  const showEmpty = !loading && !error && records.length === 0;

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="Your work overview"
          description="Daily working, weekly hours worked, and attendance metrics."
          icon={<FileText className="w-8 h-8" />}
        />

        {/* Metrics */}
        <StatGrid>
          <StatCard
            label="Total Hours Worked This Week"
            value={
              loading ? (
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              ) : (
                `${stats.totalHoursThisWeek} hrs`
              )
            }
            icon={<Clock />}
            tone="success"
          />
          <StatCard
            label="Active Days This Week"
            value={
              loading ? (
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              ) : (
                `${stats.activeDaysThisWeek} ${stats.activeDaysThisWeek === 1 ? 'Day' : 'Days'}`
              )
            }
            icon={<CalendarDays />}
            tone="warning"
          />
          <StatCard
            label="Monthly Attendance"
            value={
              loading ? (
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              ) : (
                `${stats.monthlyAttendancePct}%`
              )
            }
            icon={<CheckCircle />}
            tone="danger"
          />
        </StatGrid>

        {/* Charts */}
        {showLoading ? (
          <Card>
            <LoadingState label="Loading attendance records…" />
          </Card>
        ) : showError ? (
          <Card>
            <ErrorState
              title="Couldn't load your attendance"
              description={error}
              action={
                <Button variant="secondary" onClick={() => setReloadKey(key => key + 1)}>
                  Retry
                </Button>
              }
            />
          </Card>
        ) : showEmpty ? (
          <Card>
            <EmptyState
              icon={<CalendarDays />}
              title="No attendance records yet"
              description="There is no attendance data for the selected month."
            />
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <Card.Header title="Daily Working Hours" sub="Hours worked per day this week" />
              <div className="relative h-[280px]">
                <canvas ref={lineChartRef}></canvas>
              </div>
            </Card>

            <Card>
              <Card.Header title="Weekly Hours Worked" sub="Hours worked per week this month" />
              <div className="relative h-[280px]">
                <canvas ref={barChartRef}></canvas>
              </div>
            </Card>
          </div>
        )}

        <HolidayTimeline />
      </div>

      <Modal
        isOpen={showCompletionModal}
        onClose={() => setShowCompletionModal(false)}
        title="Complete Your Profile"
        size="2xl"
      >
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Please fill in your personal, banking, and identity details to complete your onboarding
          process. This is a one-time setup.
        </p>

        <form onSubmit={handleProfileSubmit} className="mt-6 space-y-6">
          {/* Personal Details Section */}
          <div>
            <h3 className="border-b border-light-border pb-2 text-[13.5px] font-semibold text-primary dark:border-dark-border">
              Personal & Contact Details
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field
                label="Date of Birth"
                required
                htmlFor="profile-dob"
                error={profileErrors.dateofBirth}
              >
                <Input
                  id="profile-dob"
                  type="date"
                  value={profileForm.dateofBirth}
                  onChange={e => handleFieldChange('dateofBirth', e.target.value)}
                  max={new Date().toISOString().split('T')[0]}
                  invalid={Boolean(profileErrors.dateofBirth)}
                />
              </Field>

              <Field label="PIN Code" required htmlFor="profile-pin" error={profileErrors.pinCode}>
                <Input
                  id="profile-pin"
                  type="text"
                  value={profileForm.pinCode}
                  onChange={e => handleFieldChange('pinCode', e.target.value)}
                  placeholder="6 digits"
                  maxLength={6}
                  invalid={Boolean(profileErrors.pinCode)}
                />
              </Field>

              <Field
                label="Address"
                required
                htmlFor="profile-address"
                error={profileErrors.address}
                className="md:col-span-2"
              >
                <Textarea
                  id="profile-address"
                  value={profileForm.address}
                  onChange={e => handleFieldChange('address', e.target.value)}
                  placeholder="Your permanent address"
                  rows={2}
                  className="resize-none"
                  invalid={Boolean(profileErrors.address)}
                />
              </Field>

              <Field label="City" required htmlFor="profile-city" error={profileErrors.city}>
                <Input
                  id="profile-city"
                  type="text"
                  value={profileForm.city}
                  onChange={e => handleFieldChange('city', e.target.value)}
                  placeholder="City"
                  invalid={Boolean(profileErrors.city)}
                />
              </Field>

              <Field
                label="District"
                required
                htmlFor="profile-district"
                error={profileErrors.district}
              >
                <Input
                  id="profile-district"
                  type="text"
                  value={profileForm.district}
                  onChange={e => handleFieldChange('district', e.target.value)}
                  placeholder="District"
                  invalid={Boolean(profileErrors.district)}
                />
              </Field>

              <Field label="State" required htmlFor="profile-state" error={profileErrors.state}>
                <Input
                  id="profile-state"
                  type="text"
                  value={profileForm.state}
                  onChange={e => handleFieldChange('state', e.target.value)}
                  placeholder="State"
                  invalid={Boolean(profileErrors.state)}
                />
              </Field>
            </div>
          </div>

          {/* Bank Info Section */}
          <div>
            <h3 className="border-b border-light-border pb-2 text-[13.5px] font-semibold text-primary dark:border-dark-border">
              Bank Details
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field
                label="Bank Name"
                required
                htmlFor="profile-bank-name"
                error={profileErrors.bankName}
              >
                <Input
                  id="profile-bank-name"
                  type="text"
                  value={profileForm.bankName}
                  onChange={e => handleFieldChange('bankName', e.target.value)}
                  placeholder="e.g. State Bank of India"
                  invalid={Boolean(profileErrors.bankName)}
                />
              </Field>

              <Field
                label="Branch Name"
                required
                htmlFor="profile-branch-name"
                error={profileErrors.branchName}
              >
                <Input
                  id="profile-branch-name"
                  type="text"
                  value={profileForm.branchName}
                  onChange={e => handleFieldChange('branchName', e.target.value)}
                  placeholder="e.g. Main Branch"
                  invalid={Boolean(profileErrors.branchName)}
                />
              </Field>

              <Field
                label="Bank Account Number"
                required
                htmlFor="profile-account-number"
                error={profileErrors.bankAccountNumber}
              >
                <Input
                  id="profile-account-number"
                  type="text"
                  value={profileForm.bankAccountNumber}
                  onChange={e => handleFieldChange('bankAccountNumber', e.target.value)}
                  placeholder="8-20 digits"
                  maxLength={20}
                  invalid={Boolean(profileErrors.bankAccountNumber)}
                />
              </Field>

              <Field
                label="IFSC Code"
                required
                htmlFor="profile-ifsc"
                error={profileErrors.ifscCode}
              >
                <Input
                  id="profile-ifsc"
                  type="text"
                  value={profileForm.ifscCode}
                  onChange={e => handleFieldChange('ifscCode', e.target.value)}
                  placeholder="e.g. SBIN0001234"
                  maxLength={11}
                  invalid={Boolean(profileErrors.ifscCode)}
                />
              </Field>
            </div>
          </div>

          {/* Identity & Compliance Section */}
          <div>
            <h3 className="border-b border-light-border pb-2 text-[13.5px] font-semibold text-primary dark:border-dark-border">
              Identity & Compliance Details
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field
                label="Aadhar Number"
                required
                htmlFor="profile-aadhar"
                error={profileErrors.aadharNumber}
              >
                <Input
                  id="profile-aadhar"
                  type="text"
                  value={profileForm.aadharNumber}
                  onChange={e => handleFieldChange('aadharNumber', e.target.value)}
                  placeholder="12 digit number"
                  maxLength={12}
                  invalid={Boolean(profileErrors.aadharNumber)}
                />
              </Field>

              <Field
                label="PAN Number"
                required
                htmlFor="profile-pan"
                error={profileErrors.panNumber}
              >
                <Input
                  id="profile-pan"
                  type="text"
                  value={profileForm.panNumber}
                  onChange={e => handleFieldChange('panNumber', e.target.value)}
                  placeholder="e.g. ABCDE1234F"
                  maxLength={10}
                  invalid={Boolean(profileErrors.panNumber)}
                />
              </Field>
            </div>
          </div>

          {/* Form Actions */}
          <div className="flex justify-end border-t border-light-border pt-4 dark:border-dark-border">
            <Button
              type="submit"
              variant="primary"
              loading={submittingProfile}
              className="min-w-[120px]"
            >
              Save Details
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default DashboardHome;
