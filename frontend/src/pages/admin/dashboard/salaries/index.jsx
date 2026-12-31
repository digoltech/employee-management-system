/* eslint-disable unused-imports/no-unused-vars */

/* eslint-disable react-hooks/exhaustive-deps */
import {
  Calculator,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Filter,
  Search,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';

import DateDay from '../../../../components/dateDay';
import EmployeeDetails from '../../../../components/employeeDetails';
import Header from '../../../../components/pageHeader';
import PayrollDetails, { PayrollSummary } from '../../../../components/payrollDetails';
import PayrollOverview from '../../../../components/payrollOverview';
import PayrollTable from '../../../../components/payrollTable';
import { useTheme } from '../../../../context/themeContext';
import useEnsureUrlDefaults from '../../../../hooks/useEnsureUrlDefaults';
import useUrlState from '../../../../hooks/useUrlState';
import {
  editPayrollForm,
  payrollDraft,
  payrollFormValues,
} from '../../../../utils/payrollArithmetic';
import { payrollReportCsv, payrollReportHtml } from '../../../../utils/payrollReport';
import {
  buildPayrollRangeQuery,
  filterPayrollRecords,
  matchesEmployeeSelection,
  mergePayrollRows,
  payrollAdjustments,
  payrollMonthRange,
} from '../salaryFilters';

// String constants used across the file (avoid sonarjs/no-duplicate-string).
const LEAVE_ENCASHMENT_LABEL = 'Leave Encashment';
const getCurrentIstMonthYear = () => {
  const now = new Date(Date.now() + 330 * 60 * 1000);
  return { month: now.getUTCMonth() + 1, year: now.getUTCFullYear() };
};

const timeToMinutes = time => {
  if (!time) return '';
  const [hours = 0, minutes = 0] = String(time).split(':').map(Number);
  return String(hours * 60 + minutes);
};

const minutesToTime = value => {
  if (value === '') return '';
  const totalMinutes = Math.max(0, Number(value || 0));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

const getLeaveDisplayName = record => {
  if (!record) return '—';
  if (record.leaveMode === 'template') {
    const mainName = record.templateName || 'Template Leave';
    if (Array.isArray(record.additionalTemplates) && record.additionalTemplates.length > 0) {
      const additionalNames = record.additionalTemplates.map(t => t.templateName).join(', ');
      return `${mainName}, ${additionalNames}`;
    }
    return mainName;
  }
  if (record.leaveMode === 'special') {
    if (!record.leaveCategory) return 'Special/Document Leave';
    if (record.leaveCategory === 'special_other') return 'Other';
    return record.leaveCategory
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }
  return '—';
};

// eslint-disable-next-line sonarjs/cognitive-complexity
const AdminSalaryManagement = () => {
  const currentPeriod = getCurrentIstMonthYear();
  useEnsureUrlDefaults({
    period: 'month',
    month: currentPeriod.month,
    year: currentPeriod.year,
    view: 'summary',
  });
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const { theme } = useTheme();
  const [employees, setEmployees] = useState([]);
  const [salaries, setSalaries] = useState([]);
  const [payrolls, setPayrolls] = useState([]);
  const [rangePayrolls, setRangePayrolls] = useState([]);
  const [previewPayrolls, setPreviewPayrolls] = useState([]);
  const [loanAdvances, setLoanAdvances] = useState([]);
  const [extraAllowances, setExtraAllowances] = useState([]);
  const [extraDetails, setExtraDetails] = useState(null);
  const [loanDetails, setLoanDetails] = useState(null);
  const [paidLeaveDetails, setPaidLeaveDetails] = useState(null);
  const [loanFilterMode] = useUrlState('loanPeriod', 'all', {
    validate: value => ['all', 'month'].includes(value),
  });
  const [loanFilterMonth, setLoanFilterMonth] = useUrlState(
    'loanMonth',
    new Date().getMonth() + 1,
    { parse: Number, validate: value => Number.isInteger(value) && value >= 1 && value <= 12 }
  );
  const [loanFilterYear, setLoanFilterYear] = useUrlState('loanYear', new Date().getFullYear(), {
    parse: Number,
    validate: value => Number.isInteger(value) && value >= 2000 && value <= 2100,
  });
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [pendingPayrollAction, setPendingPayrollAction] = useState(null);
  const [isPayrollActionPending, setIsPayrollActionPending] = useState(false);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [isPanelMounted, setIsPanelMounted] = useState(false);
  const [isPanelVisible, setIsPanelVisible] = useState(false);
  const [isPanelLoading, setIsPanelLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useUrlState('search', '', {
    replace: true,
    resetPage: true,
  });
  const [sortOrder, setSortOrder] = useUrlState('sort', 'name', { resetPage: true });
  const [statusFilter, setStatusFilter] = useUrlState('status', 'all', {
    validate: value => ['all', 'paid', 'unpaid'].includes(value),
    resetPage: true,
  });
  const [departmentFilter, setDepartmentFilter] = useUrlState('department', 'all', {
    resetPage: true,
  });
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [month] = useUrlState('month', getCurrentIstMonthYear().month, {
    parse: Number,
    validate: value => Number.isInteger(value) && value >= 1 && value <= 12,
  });
  const [year] = useUrlState('year', getCurrentIstMonthYear().year, {
    parse: Number,
    validate: value => Number.isInteger(value) && value >= 2000 && value <= 2100,
  });
  const [periodMode] = useUrlState('period', 'month', {
    validate: value => ['month', 'range'].includes(value),
  });
  const defaultRangeMonth = (() => {
    const current = getCurrentIstMonthYear();
    return String(current.year) + '-' + String(current.month).padStart(2, '0');
  })();
  const [fromDate, setFromDate] = useUrlState('from', defaultRangeMonth, { resetPage: true });
  const [toDate, setToDate] = useUrlState('to', defaultRangeMonth, { resetPage: true });
  const [detailTarget, setDetailTarget] = useState(null);
  const rangeRequestRef = useRef(0);
  const payrollRequestRef = useRef(0);
  const previewRequestRef = useRef(0);
  const [isMonthLoading, setIsMonthLoading] = useState(false);
  const panelRequestRef = useRef(0);
  const periodSelection = payrollMonthRange(fromDate, toDate);
  const openBreakdown = (row, component) => setDetailTarget({ ...row, component });
  const [appliedRange, setAppliedRange] = useState(null);
  const [isRangeLoading, setIsRangeLoading] = useState(false);
  const [selectedExportEmployees, setSelectedExportEmployees] = useState([]);
  const [isEmployeeDropdownOpen, setIsEmployeeDropdownOpen] = useState(false);
  const reportFromDate = appliedRange?.from || `${year}-${String(month).padStart(2, '0')}-01`;
  const reportToDate =
    appliedRange?.to ||
    `${year}-${String(month).padStart(2, '0')}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
  const [currentPage, setCurrentPage] = useUrlState('page', 1, {
    parse: Number,
    validate: value => Number.isInteger(value) && value > 0,
  });
  const [settingsPanel, setSettingsPanel] = useUrlState('panel', null, {
    validate: value =>
      value === null || ['penalties', 'overtime', 'loans', 'extras', 'paidLeaves'].includes(value),
  });
  const [payrollView, setPayrollView] = useUrlState('view', 'summary', {
    validate: value => ['summary', 'detailed'].includes(value),
  });
  const [overtimeSettings, setOvertimeSettings] = useState({
    rateBasis: 'fixed',
    hourlyRate: 100,
    dailyWageMultiplier: 1,
    bufferMinutes: '00:15',
  });
  const [penaltySettings, setPenaltySettings] = useState({
    enabled: true,
    chargeMode: 'per_occurrence',
    blockSize: 3,
    blockDayFraction: 0.5,
    allowedDays: 3,
    method: 'fixed',
    fixedPenaltyPerDay: 0,
    dailyWageMultiplier: 0.5,
    graceTime: '00:20',
  });
  const [loanForm, setLoanForm] = useState({
    employeeId: '',
    reference: '',
    amount: '',
    type: 'loan',
    installmentType: 'monthly',
    monthlyInstallment: '',
    tenureMonths: '',
    transactionDate: '',
    comment: '',
  });
  const [loanEditId, setLoanEditId] = useState(null);
  const [extraSettings, setExtraSettings] = useState({
    defaultExtra: 0,
  });
  const [extraForm, setExtraForm] = useState({
    employeeId: '',
    reference: '',
    amount: '',
    transactionDate: '',
    comment: '',
  });
  const [extraEditId, setExtraEditId] = useState(null);
  const [formState, setFormState] = useState({
    fullDays: 0,
    halfDays: 0,
    paidLeaves: 0,
    overtimeHours: 0,
    penalties: 0,
    loanAmount: 0,
    extraAmount: 0,
    netPay: '',
    status: 'unpaid',
    leaveOffsetDays: 0,
    leaveOffsetTemplate: '',
  });
  const [snapshotTab, setSnapshotTab] = useState('overview');
  const [isSavingMonthSetting, setIsSavingMonthSetting] = useState(false);
  const [payslipSettings, setPayslipSettings] = useState({
    logoData: '',
    signatureData: '',
  });
  const [isSavingPayslipSettings, setIsSavingPayslipSettings] = useState(false);
  const salaryTableScrollRef = useRef(null);
  const employeeDropdownRef = useRef(null);
  const salaryScrollIntervalRef = useRef(null);
  const panelCloseTimeoutRef = useRef(null);
  const settingsPanelCloseTimeoutRef = useRef(null);
  const payrollDrawerRef = useRef(null);

  useEffect(() => {
    if (!isPanelMounted) return;
    const origin = document.activeElement;
    const focusTimer = setTimeout(() => payrollDrawerRef.current?.focus(), 0);
    const onKey = event => {
      if (document.querySelector('dialog[open]') || pendingPayrollAction || settingsPanel) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closePanel();
      }
      if (event.key === 'Tab') {
        const controls = Array.from(
          payrollDrawerRef.current?.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href], [tabindex="0"]'
          ) || []
        ).filter(element => element.getClientRects().length);
        const first = controls[0],
          last = controls[controls.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === payrollDrawerRef.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
      if (origin?.isConnected) origin.focus();
    };
  }, [isPanelMounted, pendingPayrollAction, settingsPanel]);
  const hasLoadedMonthYearRef = useRef(false);
  const [isSettingsPanelMounted, setIsSettingsPanelMounted] = useState(false);
  const [isSettingsPanelVisible, setIsSettingsPanelVisible] = useState(false);
  const [isSettingsContentVisible, setIsSettingsContentVisible] = useState(false);
  const [lateCheckInCounts, setLateCheckInCounts] = useState({});
  const HOURS_PER_DAY = 8;
  const IST_OFFSET_MINUTES = 330;
  const toIstInputDate = (date = new Date()) => {
    const shifted = new Date(date.getTime() + IST_OFFSET_MINUTES * 60 * 1000);
    return shifted.toISOString().slice(0, 10);
  };
  const toIstDate = dateValue =>
    new Date(new Date(dateValue).getTime() + IST_OFFSET_MINUTES * 60 * 1000);
  const BASE_URL = import.meta.env.VITE_BACKEND_URL;
  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` }),
    []
  );
  const snapshotMonth = selectedEmployee?.payroll?.month || month;
  const snapshotYear = selectedEmployee?.payroll?.year || year;
  const isSelectedMonthClosed = useMemo(() => {
    const { month: currentMonth, year: currentYear } = getCurrentIstMonthYear();

    if (snapshotYear < currentYear) return true;
    if (snapshotYear > currentYear) return false;
    return snapshotMonth < currentMonth;
  }, [snapshotMonth, snapshotYear]);
  const isSelectedMonthFuture = useMemo(() => {
    const current = getCurrentIstMonthYear();
    return (
      snapshotYear > current.year ||
      (snapshotYear === current.year && snapshotMonth > current.month)
    );
  }, [snapshotMonth, snapshotYear]);
  const selectedMonthLabel = useMemo(
    () => new Date(snapshotYear, snapshotMonth - 1, 1).toLocaleString('default', { month: 'long' }),
    [snapshotMonth, snapshotYear]
  );
  const isPayrollPaidLocked = selectedEmployee?.payroll?.status === 'paid';
  const toIstMonthYear = date => {
    const shifted = new Date(date.getTime() + 330 * 60 * 1000);
    return {
      month: shifted.getUTCMonth() + 1,
      year: shifted.getUTCFullYear(),
    };
  };
  const getJoinedYearMonth = employee => {
    const joinedValue = employee?.joinedDate || employee?.dateOfJoining || employee?.createdAt;

    if (joinedValue instanceof Date) {
      if (Number.isNaN(joinedValue.getTime())) return null;
      return toIstMonthYear(joinedValue);
    }

    const raw = String(joinedValue).trim();
    if (!raw) return null;

    const ddMmYyyy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (ddMmYyyy) {
      return {
        month: Number(ddMmYyyy[2]),
        year: Number(ddMmYyyy[3]),
      };
    }

    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    return toIstMonthYear(parsed);
  };
  const isEmployeeEligibleForSelectedMonth = employee => {
    const joined = getJoinedYearMonth(employee);
    if (!joined) return true;

    const joinedMonth = joined.month;
    const joinedYear = joined.year;
    if (year > joinedYear) return true;
    if (year < joinedYear) return false;
    return month >= joinedMonth;
  };

  const fetchEmployees = async () => {
    try {
      const response = await fetch(`${BASE_URL}/employee/all?page=1&limit=1000`, {
        headers: authHeaders,
      });
      if (!response.ok) throw new Error('Failed to fetch employees.');
      const data = await response.json();
      setEmployees(data.employees || []);
    } catch (error) {
      console.error('Error fetching employees:', error);
      toast.error(error.message || 'Failed to fetch employees.');
    }
  };

  const stopSalaryTableAutoScroll = () => {
    if (salaryScrollIntervalRef.current) {
      clearInterval(salaryScrollIntervalRef.current);
      salaryScrollIntervalRef.current = null;
    }
  };

  const startSalaryTableAutoScroll = direction => {
    if (!salaryTableScrollRef.current) return;
    stopSalaryTableAutoScroll();
    const step = direction === 'left' ? -18 : 18;
    salaryScrollIntervalRef.current = setInterval(() => {
      salaryTableScrollRef.current?.scrollBy({ left: step, behavior: 'auto' });
    }, 16);
  };

  useEffect(
    () => () => {
      stopSalaryTableAutoScroll();
      if (panelCloseTimeoutRef.current) {
        clearTimeout(panelCloseTimeoutRef.current);
      }
      if (settingsPanelCloseTimeoutRef.current) {
        clearTimeout(settingsPanelCloseTimeoutRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!settingsPanel) {
      setIsSettingsPanelVisible(false);
      setIsSettingsContentVisible(false);
      if (settingsPanelCloseTimeoutRef.current) {
        clearTimeout(settingsPanelCloseTimeoutRef.current);
      }
      settingsPanelCloseTimeoutRef.current = setTimeout(() => {
        setIsSettingsPanelMounted(false);
        settingsPanelCloseTimeoutRef.current = null;
      }, 300);
      return undefined;
    }

    if (settingsPanelCloseTimeoutRef.current) {
      clearTimeout(settingsPanelCloseTimeoutRef.current);
      settingsPanelCloseTimeoutRef.current = null;
    }

    setIsSettingsPanelMounted(true);
    setIsSettingsPanelVisible(false);
    setIsSettingsContentVisible(false);
    const openTimeoutId = setTimeout(() => setIsSettingsPanelVisible(true), 20);
    const contentTimeoutId = setTimeout(() => setIsSettingsContentVisible(true), 120);

    return () => {
      clearTimeout(openTimeoutId);
      clearTimeout(contentTimeoutId);
    };
  }, [settingsPanel]);

  const fetchSalaries = async () => {
    try {
      const response = await fetch(`${BASE_URL}/salary`, { headers: authHeaders });
      if (!response.ok) throw new Error('Failed to fetch salaries.');
      const data = await response.json();
      setSalaries(data.salaries || []);
    } catch (error) {
      console.error('Error fetching salaries:', error);
      toast.error(error.message || 'Failed to fetch salaries.');
    }
  };

  const fetchPayrolls = async () => {
    const request = ++payrollRequestRef.current;
    try {
      const query = new URLSearchParams({ month, year, all: 'true' });
      const response = await fetch(`${BASE_URL}/payroll?${query.toString()}`, {
        headers: authHeaders,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const message = data?.message || 'Failed to fetch payrolls.';
        throw new Error(message);
      }
      if (request === payrollRequestRef.current) setPayrolls(data.payrolls || []);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch payrolls.');
    }
  };

  const fetchRangePayrolls = async range => {
    if (!range) return;
    const request = ++rangeRequestRef.current;
    setIsRangeLoading(true);
    try {
      const query = new URLSearchParams(buildPayrollRangeQuery(range));
      const response = await fetch(`${BASE_URL}/payroll?${query.toString()}`, {
        headers: authHeaders,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || 'Failed to fetch payroll range.');
      if (request === rangeRequestRef.current) setRangePayrolls(data.payrolls || []);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch payroll range.');
    } finally {
      if (request === rangeRequestRef.current) setIsRangeLoading(false);
    }
  };

  const fetchPayrollPreview = async () => {
    const request = ++previewRequestRef.current;
    try {
      const query = new URLSearchParams({ month, year });
      const response = await fetch(`${BASE_URL}/payroll/preview?${query.toString()}`, {
        headers: authHeaders,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const message = data?.message || 'Failed to fetch payroll preview.';
        throw new Error(message);
      }
      if (request === previewRequestRef.current) setPreviewPayrolls(data.payrolls || []);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch payroll preview.');
    }
  };

  const refreshPayrollData = () =>
    Promise.all([fetchPayrollPreview(), fetchPayrolls(), fetchRangePayrolls(appliedRange)]);

  const fetchLateCheckInCounts = async () => {
    try {
      const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      const query = new URLSearchParams({ startDate, endDate });
      const response = await fetch(`${BASE_URL}/late-checkins/find?${query.toString()}`, {
        headers: authHeaders,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const message = data?.message || 'Failed to fetch late check-ins.';
        throw new Error(message);
      }

      const counts = {};
      (data?.lateCheckIns || []).forEach(record => {
        const employeeId = record.employee?._id || record.employee;
        if (!employeeId) return;
        counts[employeeId] = (counts[employeeId] || 0) + 1;
      });
      setLateCheckInCounts(counts);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch late check-ins.');
    }
  };

  const fetchLoanAdvances = async () => {
    try {
      const response = await fetch(`${BASE_URL}/loan-advances`, {
        headers: authHeaders,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const message = data?.message || 'Failed to fetch loan advances.';
        throw new Error(message);
      }
      setLoanAdvances(data.loanAdvances || []);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch loan advances.');
    }
  };

  const fetchExtraAllowances = async () => {
    try {
      // Page loads are read-only; generated allowances are saved by payroll processing.
      const response = await fetch(`${BASE_URL}/extra-allowances?status=active`, {
        headers: authHeaders,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const message = data?.message || 'Failed to fetch extra allowances.';
        throw new Error(message);
      }
      setExtraAllowances(data.extraAllowances || data.allowances || []);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch extra allowances.');
    }
  };

  const fetchPayslipSettings = async () => {
    try {
      const response = await fetch(`${BASE_URL}/admin/payslip-settings`, {
        headers: authHeaders,
      });
      if (!response.ok) throw new Error('Failed to fetch payslip settings.');
      const data = await response.json();
      setPayslipSettings({
        logoData: data.settings?.logoData || '',
        signatureData: data.settings?.signatureData || '',
      });
    } catch (error) {
      toast.error(error.message || 'Failed to fetch payslip settings.');
    }
  };

  const fetchPayrollSettings = async () => {
    try {
      const response = await fetch(`${BASE_URL}/admin/payroll-settings`, {
        headers: authHeaders,
      });
      if (!response.ok) throw new Error('Failed to fetch payroll settings.');
      const data = await response.json();
      const settings = data.settings || {};

      setOvertimeSettings(prev => ({
        rateBasis: settings.overtime?.rateBasis ?? prev.rateBasis,
        hourlyRate: Number(settings.overtime?.hourlyRate ?? prev.hourlyRate),
        dailyWageMultiplier: Number(
          settings.overtime?.dailyWageMultiplier ?? prev.dailyWageMultiplier
        ),
        bufferMinutes: settings.overtime?.bufferMinutes ?? prev.bufferMinutes,
      }));
      setPenaltySettings(prev => ({
        enabled: settings.penalties?.enabled ?? prev.enabled,
        chargeMode: settings.penalties?.chargeMode || 'per_occurrence',
        blockSize: Number(settings.penalties?.blockSize ?? 3),
        blockDayFraction: Number(settings.penalties?.blockDayFraction ?? 0.5),
        allowedDays: Number(settings.penalties?.allowedDays ?? prev.allowedDays),
        method: settings.penalties?.method ?? prev.method,
        fixedPenaltyPerDay: Number(
          settings.penalties?.fixedPenaltyPerDay ?? prev.fixedPenaltyPerDay
        ),
        dailyWageMultiplier: Number(
          settings.penalties?.dailyWageMultiplier ?? prev.dailyWageMultiplier
        ),
        graceTime: settings.penalties?.graceTime ?? prev.graceTime,
      }));
      setExtraSettings(prev => ({
        defaultExtra: Number(settings.extras?.defaultExtra ?? prev.defaultExtra),
      }));
    } catch (error) {
      toast.error(error.message || 'Failed to fetch payroll settings.');
    }
  };

  useEffect(() => {
    if (periodMode === 'month') {
      rangeRequestRef.current++;
      setAppliedRange(null);
      setRangePayrolls([]);
      setIsRangeLoading(false);
      return;
    }
    if (periodSelection.error) return;
    setRangePayrolls([]);
    setAppliedRange({ from: periodSelection.from, to: periodSelection.to });
  }, [periodMode, fromDate, toDate]);

  useEffect(() => {
    if (appliedRange) fetchRangePayrolls(appliedRange);
  }, [appliedRange]);

  useEffect(() => {
    if (!isEmployeeDropdownOpen) return undefined;
    const closeDropdown = event => {
      if (
        event.key === 'Escape' ||
        (event.type === 'pointerdown' && !employeeDropdownRef.current?.contains(event.target))
      ) {
        setIsEmployeeDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeDropdown);
    document.addEventListener('keydown', closeDropdown);
    return () => {
      document.removeEventListener('pointerdown', closeDropdown);
      document.removeEventListener('keydown', closeDropdown);
    };
  }, [isEmployeeDropdownOpen]);

  useEffect(() => {
    let active = true;

    const loadDashboard = async () => {
      setIsLoading(true);
      try {
        await Promise.all([
          fetchEmployees(),
          fetchSalaries(),
          fetchPayrolls(),
          fetchPayslipSettings(),
          fetchPayrollSettings(),
          fetchLoanAdvances(),
          fetchExtraAllowances(),
          fetchPayrollPreview(),
          fetchLateCheckInCounts(),
        ]);
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loanForm.employeeId && employees.length > 0) {
      setLoanForm(prev => ({ ...prev, employeeId: employees[0]._id }));
    }
    if (!extraForm.employeeId && employees.length > 0) {
      setExtraForm(prev => ({ ...prev, employeeId: employees[0]._id }));
    }
    if (!loanForm.transactionDate) {
      setLoanForm(prev => ({ ...prev, transactionDate: toIstInputDate() }));
    }
    if (!extraForm.transactionDate) {
      setExtraForm(prev => ({ ...prev, transactionDate: toIstInputDate() }));
    }
  }, [employees, loanForm.employeeId, extraForm.employeeId]);

  useEffect(() => {
    if (!hasLoadedMonthYearRef.current) {
      hasLoadedMonthYearRef.current = true;
      return;
    }

    let active = true;
    setIsMonthLoading(true);
    Promise.all([fetchPayrolls(), fetchPayrollPreview()]).finally(() => {
      if (active) setIsMonthLoading(false);
    });
    return () => {
      active = false;
    };
  }, [month, year]);

  useEffect(() => {
    const refreshExtraAllowancesData = () => {
      fetchExtraAllowances();
    };

    const onAttendanceUpdated = () => {
      refreshExtraAllowancesData();
    };

    const onStorageUpdate = event => {
      if (event.key === 'attendanceUpdated') {
        refreshExtraAllowancesData();
      }
    };

    window.addEventListener('attendanceUpdated', onAttendanceUpdated);
    window.addEventListener('storage', onStorageUpdate);

    return () => {
      window.removeEventListener('attendanceUpdated', onAttendanceUpdated);
      window.removeEventListener('storage', onStorageUpdate);
    };
  }, [month, year]);

  const toMonthIndex = (yearValue, monthValue) => yearValue * 12 + (monthValue - 1);

  const isInSelectedMonth = dateValue => {
    if (!dateValue) return false;
    const parsed = toIstDate(dateValue);
    if (Number.isNaN(parsed.getTime())) return false;
    return parsed.getMonth() + 1 === month && parsed.getFullYear() === year;
  };

  const isInMonthYear = (dateValue, targetMonth, targetYear) => {
    if (!dateValue) return false;
    const parsed = toIstDate(dateValue);
    if (Number.isNaN(parsed.getTime())) return false;
    return parsed.getMonth() + 1 === targetMonth && parsed.getFullYear() === targetYear;
  };

  const doesLeaveOverlapSelectedMonth = leave => {
    if (!leave?.startDate || !leave?.endDate) return false;
    const leaveStart = new Date(leave.startDate);
    const leaveEnd = new Date(leave.endDate);
    if (Number.isNaN(leaveStart.getTime()) || Number.isNaN(leaveEnd.getTime())) return false;

    const monthStart = new Date(year, month - 1, 1, 0, 0, 0, 0);
    const monthEnd = new Date(year, month, 0, 23, 59, 59, 999);
    return leaveStart <= monthEnd && leaveEnd >= monthStart;
  };

  const getExtrasForEmployee = employeeId =>
    extraAllowances.filter(record => {
      const recordEmployeeId = record.employee?._id || record.employee;
      if (!recordEmployeeId || recordEmployeeId !== employeeId) return false;
      if (
        record?.reference === LEAVE_ENCASHMENT_LABEL ||
        record?.breakdown?.kind === 'leave-encashment'
      ) {
        return false;
      }
      return isInSelectedMonth(record.transactionDate);
    });

  const getExtraAmountForEmployee = employeeId =>
    getExtrasForEmployee(employeeId).reduce((sum, record) => sum + Number(record.amount || 0), 0);

  const getLeaveEncashmentRecordsForEmployee = employeeId =>
    extraAllowances.filter(record => {
      const recordEmployeeId = record.employee?._id || record.employee;
      if (!recordEmployeeId || recordEmployeeId !== employeeId) return false;
      if (
        !(
          record?.reference === LEAVE_ENCASHMENT_LABEL ||
          record?.breakdown?.kind === 'leave-encashment'
        )
      ) {
        return false;
      }
      return isInSelectedMonth(record.transactionDate);
    });

  const getRecordMonthLabel = record => {
    if (!record?.transactionDate) return 'Current Month';
    const parsed = toIstDate(record.transactionDate);
    if (Number.isNaN(parsed.getTime())) return 'Current Month';
    return parsed.toLocaleDateString('en-IN', {
      month: 'short',
      year: 'numeric',
    });
  };

  const getExtraSourceLabel = record => {
    if (record?.reference === 'Compensation') return 'Sunday Compensation';
    if (
      record?.reference === LEAVE_ENCASHMENT_LABEL ||
      record?.breakdown?.kind === 'leave-encashment'
    ) {
      return LEAVE_ENCASHMENT_LABEL;
    }
    return record?.reference?.trim() || 'Manual Extra';
  };

  const getExtraSourcePeriodLabel = record => {
    const monthLabel = getRecordMonthLabel(record);
    if (record?.reference === 'Compensation') return `Sunday · ${monthLabel}`;
    if (
      record?.reference === LEAVE_ENCASHMENT_LABEL ||
      record?.breakdown?.kind === 'leave-encashment'
    ) {
      return `Encashment · ${monthLabel}`;
    }
    return `Manual · ${monthLabel}`;
  };

  const getExtraSourceSummary = records => {
    const summary = {
      sundayCompensation: { amount: 0, count: 0, records: [] },
      manual: { amount: 0, count: 0, byType: {} },
    };

    (records || []).forEach(record => {
      const amount = Number(record?.amount || 0);
      if (record?.reference === 'Compensation') {
        summary.sundayCompensation.amount += amount;
        summary.sundayCompensation.count += 1;
        summary.sundayCompensation.records.push(record);
        return;
      }

      const manualType = record?.reference?.trim() || 'Manual Extra';
      summary.manual.amount += amount;
      summary.manual.count += 1;
      summary.manual.byType[manualType] = summary.manual.byType[manualType] || {
        amount: 0,
        count: 0,
        records: [],
      };
      summary.manual.byType[manualType].amount += amount;
      summary.manual.byType[manualType].count += 1;
      summary.manual.byType[manualType].records.push(record);
    });

    return summary;
  };

  const getLeaveEncashmentSummary = records => {
    const summary = {
      amount: 0,
      count: 0,
      days: 0,
      ratePerDay: 0,
      records: [],
    };

    (records || []).forEach(record => {
      const amount = Number(record?.amount || 0);
      summary.amount += amount;
      summary.count += 1;
      summary.records.push(record);
      summary.days += Number(record?.breakdown?.encashmentDays || 0);
      if (!summary.ratePerDay) {
        summary.ratePerDay = Number(record?.breakdown?.ratePerDay || 0);
      }
    });

    if (!summary.ratePerDay && summary.days) {
      summary.ratePerDay = summary.amount / summary.days;
    }

    return summary;
  };

  const getLoansForEmployee = employeeId =>
    loanAdvances.filter(record => {
      const recordEmployeeId = record.employee?._id || record.employee;
      if (!recordEmployeeId || recordEmployeeId !== employeeId) return false;
      if (loanFilterMode === 'all') return true;
      return isInMonthYear(record.transactionDate, loanFilterMonth, loanFilterYear);
    });

  const getLoanScheduleStatus = (record, monthValue, yearValue) => {
    if (record?.status === 'cancelled') return 'cancelled';
    if (!record?.transactionDate) return record?.status || 'active';
    const transactionDate = toIstDate(record.transactionDate);
    if (Number.isNaN(transactionDate.getTime())) return record?.status || 'active';

    const targetIndex = toMonthIndex(yearValue, monthValue);
    const startIndex = toMonthIndex(
      transactionDate.getUTCFullYear(),
      transactionDate.getUTCMonth() + 1
    );

    if (record.type === 'advance') {
      return targetIndex > startIndex ? 'completed' : 'active';
    }

    if (record.type !== 'loan') return record?.status || 'active';
    if (targetIndex < startIndex) return 'active';

    const totalAmount = Number(record.amount || 0);
    const monthlyInstallment = Number(record.monthlyInstallment || 0);
    const installmentMonths = record.tenureMonths
      ? Number(record.tenureMonths)
      : totalAmount && monthlyInstallment
        ? Math.ceil(totalAmount / monthlyInstallment)
        : 0;
    if (!installmentMonths) return 'active';

    const lastIndex = startIndex + installmentMonths - 1;
    return targetIndex > lastIndex ? 'completed' : 'active';
  };

  const mergedPayrollMap = useMemo(
    () => mergePayrollRows(payrolls, previewPayrolls),
    [payrolls, previewPayrolls]
  );

  const fetchLatestPayrollForEmployee = async (employeeId, period = { month, year }) => {
    const response = await fetch(
      `${BASE_URL}/payroll/employee/${employeeId}?month=${period.month}&year=${period.year}`,
      { headers: authHeaders }
    );
    if (!response.ok) throw new Error('Failed to fetch latest employee payroll.');
    const data = await response.json();
    return (data.payrolls || [])[0] || null;
  };

  const openPanel = async (employee, event, row) => {
    event?.stopPropagation();
    const request = ++panelRequestRef.current;
    if (panelCloseTimeoutRef.current) clearTimeout(panelCloseTimeoutRef.current);
    const payroll = row || { ...mergedPayrollMap[employee._id], month, year };
    const savedPayroll = payroll.isPreview ? null : payroll;
    const apply = value => {
      setSelectedEmployee({ ...employee, payroll: { ...value, savedPayroll } });
      setFormState(payrollFormValues(value));
    };
    apply(payroll);
    setSnapshotTab('overview');
    setIsPanelMounted(true);
    setIsPanelVisible(false);
    setIsPanelLoading(true);
    setIsPanelOpen(true);
    requestAnimationFrame(() => setIsPanelVisible(true));
    try {
      let latest;
      if (payroll.status !== 'paid') {
        const query = new URLSearchParams({
          month: payroll.month,
          year: payroll.year,
          employeeId: employee._id,
        });
        const response = await fetch(`${BASE_URL}/payroll/preview?${query}`, {
          headers: authHeaders,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Unable to recalculate payroll.');
        const calculation = data.payrolls?.[0];
        if (!calculation) throw new Error('No current payroll calculation is available.');
        latest = { ...calculation, recalculateFromSource: true };
      } else latest = await fetchLatestPayrollForEmployee(employee._id, payroll);
      if (request === panelRequestRef.current) apply(latest || payroll);
    } catch (error) {
      if (request === panelRequestRef.current) toast.error(error.message);
    } finally {
      if (request === panelRequestRef.current) setIsPanelLoading(false);
    }
  };

  const openExtrasPanel = (employee, event) => {
    if (event) event.stopPropagation();
    setExtraForm(prev => ({ ...prev, employeeId: employee._id }));
    setSettingsPanel('extras');
  };

  const openPaidLeavesPanel = (employee, event) => {
    if (event) event.stopPropagation();
    setPaidLeaveDetails({
      employeeId: employee._id,
      employee,
      payroll: mergedPayrollMap[employee._id] || employee?.payroll || null,
      paidLeaves: 0,
      dailyWage: 0,
      paidLeavesGross: 0,
      leaveRecords: [],
      encashmentRecords: [],
      encashmentSummary: { amount: 0, count: 0, days: 0, ratePerDay: 0, records: [] },
    });
    setSettingsPanel('paidLeaves');
  };

  const openLoansPanel = (employee, event) => {
    if (event) event.stopPropagation();
    setLoanForm(prev => ({ ...prev, employeeId: employee._id }));
    setSettingsPanel('loans');
  };

  const editLoanAdvance = record => {
    setLoanEditId(record._id);
    setLoanForm({
      employeeId: record.employee?._id || record.employee || '',
      reference: record.reference || '',
      amount: record.amount ?? '',
      type: record.type || 'loan',
      installmentType: record.installmentType || 'monthly',
      monthlyInstallment: record.monthlyInstallment ?? '',
      tenureMonths: record.tenureMonths ?? '',
      transactionDate: record.transactionDate
        ? toIstInputDate(new Date(record.transactionDate))
        : '',
      comment: record.comment || '',
    });
    setSettingsPanel('loans');
  };

  const editExtraAllowance = record => {
    setExtraEditId(record._id);
    setExtraForm({
      employeeId: record.employee?._id || record.employee || '',
      reference: record.reference || '',
      amount: record.amount ?? '',
      transactionDate: record.transactionDate
        ? toIstInputDate(new Date(record.transactionDate))
        : '',
      comment: record.comment || '',
    });
    setSettingsPanel('extras');
  };

  const cancelPayrollRecord = async (type, record) => {
    const endpoint = type === 'loan' ? 'loan-advances' : 'extra-allowances';
    try {
      const response = await fetch(`${BASE_URL}/${endpoint}/${record._id}`, {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.message || 'Failed to cancel payroll item.');
      toast.success('Payroll item cancelled.');
      if (type === 'loan') await fetchLoanAdvances();
      else await fetchExtraAllowances();
      await refreshPayrollData();
    } catch (error) {
      toast.error(error.message || 'Failed to cancel payroll item.');
    }
  };

  const openAttendanceMasterForEmployee = employee => {
    if (!employee?._id) return;
    const today = new Date();
    const selectedMonthStart = new Date(year, month - 1, 1);
    const selectedMonthEnd = new Date(year, month, 0);
    const isCurrentSelectedMonth = today.getFullYear() === year && today.getMonth() + 1 === month;
    const formatDateInput = date => toIstInputDate(date);

    const params = new URLSearchParams({
      tab: 'attendance-master',
      employee: employee._id,
      attendanceFrom: formatDateInput(selectedMonthStart),
      attendanceTo: formatDateInput(isCurrentSelectedMonth ? today : selectedMonthEnd),
    });

    navigate(`/admin/dashboard/reports?${params.toString()}`);
  };

  const closePanel = () => {
    panelRequestRef.current++;
    setPendingPayrollAction(null);
    setIsPanelOpen(false);
    setIsPanelVisible(false);
    setIsPanelLoading(false);
    if (panelCloseTimeoutRef.current) {
      clearTimeout(panelCloseTimeoutRef.current);
    }
    panelCloseTimeoutRef.current = setTimeout(() => {
      setIsPanelMounted(false);
      setSelectedEmployee(null);
      panelCloseTimeoutRef.current = null;
    }, 300);
  };

  // eslint-disable-next-line sonarjs/cognitive-complexity
  const saveSettingsPanel = async () => {
    if (!settingsPanel) return;

    if (settingsPanel === 'loans') {
      if (!loanForm.employeeId || !loanForm.reference || loanForm.amount === '') {
        toast.error('Please fill employee, reference, and amount.');
        return;
      }

      if (loanForm.type === 'loan') {
        if (loanForm.installmentType === 'monthly' && loanForm.monthlyInstallment === '') {
          toast.error('Please enter monthly installment.');
          return;
        }

        if (loanForm.installmentType === 'tenure' && loanForm.tenureMonths === '') {
          toast.error('Please enter tenure months.');
          return;
        }
      }

      try {
        const response = await fetch(
          loanEditId ? `${BASE_URL}/loan-advances/${loanEditId}` : `${BASE_URL}/loan-advances`,
          {
            method: loanEditId ? 'PUT' : 'POST',
            headers: {
              ...authHeaders,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              ...(loanEditId
                ? { employee: loanForm.employeeId }
                : { employeeId: loanForm.employeeId }),
              reference: loanForm.reference,
              amount: Number(loanForm.amount),
              type: loanForm.type,
              installmentType: loanForm.type === 'loan' ? loanForm.installmentType : null,
              monthlyInstallment:
                loanForm.type === 'loan' && loanForm.installmentType === 'monthly'
                  ? Number(loanForm.monthlyInstallment || 0)
                  : null,
              tenureMonths:
                loanForm.type === 'loan' && loanForm.installmentType === 'tenure'
                  ? Number(loanForm.tenureMonths || 0)
                  : null,
              transactionDate: loanForm.transactionDate,
              comment: loanForm.comment,
            }),
          }
        );

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data?.message || 'Failed to save loan/advance.');
        }

        toast.success('Loan/advance saved.');
        await fetchLoanAdvances();
        await refreshPayrollData();
        setSettingsPanel(null);
        setLoanEditId(null);
        setLoanForm(prev => ({
          employeeId: prev.employeeId,
          reference: '',
          amount: '',
          type: 'loan',
          installmentType: 'monthly',
          monthlyInstallment: '',
          tenureMonths: '',
          transactionDate: toIstInputDate(),
          comment: '',
        }));
      } catch (error) {
        toast.error(error.message || 'Failed to save loan/advance.');
      }

      return;
    }

    if (settingsPanel === 'extras') {
      if (!extraForm.employeeId || !extraForm.reference || extraForm.amount === '') {
        toast.error('Please fill employee, reference, and amount.');
        return;
      }

      try {
        const response = await fetch(
          extraEditId
            ? `${BASE_URL}/extra-allowances/${extraEditId}`
            : `${BASE_URL}/extra-allowances`,
          {
            method: extraEditId ? 'PUT' : 'POST',
            headers: {
              ...authHeaders,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              ...(extraEditId
                ? { employee: extraForm.employeeId }
                : { employeeId: extraForm.employeeId }),
              reference: extraForm.reference,
              amount: Number(extraForm.amount),
              transactionDate: extraForm.transactionDate,
              comment: extraForm.comment,
            }),
          }
        );

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data?.message || 'Failed to save extra allowance.');
        }

        toast.success('Extra allowance saved.');
        await fetchExtraAllowances();
        await refreshPayrollData();
        setSettingsPanel(null);
        setExtraEditId(null);
        setExtraForm(prev => ({
          employeeId: prev.employeeId,
          reference: '',
          amount: '',
          transactionDate: toIstInputDate(),
          comment: '',
        }));
      } catch (error) {
        toast.error(error.message || 'Failed to save extra allowance.');
      }

      return;
    }

    const payload =
      settingsPanel === 'overtime'
        ? { overtime: overtimeSettings }
        : settingsPanel === 'penalties'
          ? { penalties: penaltySettings }
          : {};

    try {
      const response = await fetch(`${BASE_URL}/admin/payroll-settings`, {
        method: 'PATCH',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error('Failed to update payroll settings.');
      await fetchPayrollSettings();
      await refreshPayrollData();
      setSettingsPanel(null);
      toast.success('Settings saved.');
    } catch (error) {
      toast.error(error.message || 'Failed to update payroll settings.');
    }
  };

  const getPayrollsForExport = async () => {
    if (appliedRange) return filteredRangePayrolls;
    const query = new URLSearchParams({ month, year, all: 'true', includePreview: 'true' });
    const response = await fetch(`${BASE_URL}/payroll?${query.toString()}`, {
      headers: authHeaders,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Failed to fetch payrolls for export.');
    return filterPayrollRecords(data.payrolls || [], employees, {
      selectedEmployeeIds: selectedExportEmployees,
      searchQuery,
      department: departmentFilter,
      status: statusFilter,
    });
  };

  const exportPayrollCsv = async () => {
    try {
      const rows = await getPayrollsForExport();
      if (!rows.length) {
        toast.info('No payroll records found for the selected period.');
        return;
      }
      const blob = new Blob([payrollReportCsv(rows)], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `payroll-report-${reportFromDate}_to_${reportToDate}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(error.message || 'Failed to export CSV.');
    }
  };

  const exportPayrollPdf = async () => {
    const popup = window.open('', '_blank');
    try {
      if (!popup) throw new Error('Allow pop-ups to open the payroll report.');
      const rows = await getPayrollsForExport();
      if (!rows.length) {
        popup.close();
        toast.info('No payroll records found for the selected period.');
        return;
      }
      popup.document.open();
      popup.document.write(payrollReportHtml(rows, `${reportFromDate} to ${reportToDate}`));
      popup.document.close();
      popup.print();
    } catch (error) {
      popup?.close();
      toast.error(error.message || 'Failed to export PDF.');
    }
  };
  useEffect(() => {
    if (settingsPanel !== 'extras') {
      setExtraDetails(null);
      return;
    }
    if (!extraForm.employeeId) {
      setExtraDetails(null);
      return;
    }
    const records = getExtrasForEmployee(extraForm.employeeId);
    const total = records.reduce((sum, record) => sum + Number(record.amount || 0), 0);
    const employee = employees.find(item => item._id === extraForm.employeeId) || null;
    setExtraDetails({ employee, records, total, count: records.length });
  }, [settingsPanel, extraForm.employeeId, extraAllowances, month, year, employees]);

  useEffect(() => {
    if (settingsPanel !== 'paidLeaves') {
      setPaidLeaveDetails(null);
      return;
    }
    if (!paidLeaveDetails?.employeeId) {
      setPaidLeaveDetails(null);
      return;
    }

    let active = true;

    const syncPaidLeaveDetails = async () => {
      try {
        const employee = employees.find(item => item._id === paidLeaveDetails.employeeId) || null;
        const payroll = mergedPayrollMap[paidLeaveDetails.employeeId] || employee?.payroll || null;
        const dailyWage = Number(payroll?.dailyWage || 0);

        const [leaveResponse] = await Promise.all([
          fetch(`${BASE_URL}/leaves/employee-leaves/${paidLeaveDetails.employeeId}`, {
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          }),
        ]);

        const leaveData = leaveResponse.ok
          ? await leaveResponse.json().catch(() => ({}))
          : { leaves: [] };
        const approvedLeaves = (leaveData.leaves || [])
          .filter(leave => leave?.status === 'approved')
          .filter(doesLeaveOverlapSelectedMonth)
          .filter(leave => Number(leave.paidDays || 0) > 0 || Boolean(leave.isPaidLeave));

        const paidLeaves = approvedLeaves.reduce(
          (sum, leave) => sum + Number(leave.paidDays || 0),
          0
        );
        const paidLeavesGross = paidLeaves * dailyWage;
        const encashmentRecords = getLeaveEncashmentRecordsForEmployee(paidLeaveDetails.employeeId);
        const encashmentSummary = getLeaveEncashmentSummary(encashmentRecords);

        if (!active) return;

        setPaidLeaveDetails({
          employeeId: paidLeaveDetails.employeeId,
          employee,
          payroll,
          paidLeaves,
          dailyWage,
          paidLeavesGross,
          leaveRecords: approvedLeaves,
          encashmentRecords,
          encashmentSummary,
        });
      } catch (error) {
        if (!active) return;
        toast.error(error.message || 'Failed to load paid leave summary.');
      }
    };

    syncPaidLeaveDetails();

    return () => {
      active = false;
    };
  }, [
    settingsPanel,
    paidLeaveDetails?.employeeId,
    mergedPayrollMap,
    extraAllowances,
    month,
    year,
    employees,
  ]);

  useEffect(() => {
    if (settingsPanel !== 'loans') {
      setLoanDetails(null);
      return;
    }
    if (!loanForm.employeeId) {
      setLoanDetails(null);
      return;
    }
    const records = getLoansForEmployee(loanForm.employeeId);
    const total = records.reduce((sum, record) => sum + Number(record.amount || 0), 0);
    const employee = employees.find(item => item._id === loanForm.employeeId) || null;
    setLoanDetails({ employee, records, total, count: records.length });
  }, [settingsPanel, loanForm.employeeId, loanAdvances, month, year, employees]);

  const getPayrollActionBody = () => ({
    month: snapshotMonth,
    year: snapshotYear,
    ...payrollAdjustments(selectedEmployee?.payroll || {}, formState),
    recalculateFromSource: selectedEmployee?.payroll?.recalculateFromSource === true,
  });
  const openSnapshotBreakdown = (row, component) =>
    openBreakdown(
      {
        ...row,
        draft: !isPayrollPaidLocked,
        isPreview: !isPayrollPaidLocked,
        draftAdjustments: {
          ...getPayrollActionBody(),
          overtimeHours: Number(formState.overtimeHours || 0),
          penalties: Number(formState.penalties || 0),
          loanAmount: Number(formState.loanAmount || 0),
          extraAmount: Number(formState.extraAmount || 0),
          netPay: formState.netPay === '' ? undefined : Number(formState.netPay),
        },
      },
      component
    );

  const setEmployeeMonthOvertime = async enabled => {
    if (!selectedEmployee || isPayrollPaidLocked) return;
    setIsSavingMonthSetting(true);
    try {
      const response = await fetch(`${BASE_URL}/payroll/month-setting/${selectedEmployee._id}`, {
        method: 'PATCH',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: snapshotMonth,
          year: snapshotYear,
          overtimeEnabled: enabled,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to save overtime setting.');
      const query = new URLSearchParams({
        month: snapshotMonth,
        year: snapshotYear,
        employeeId: selectedEmployee._id,
      });
      const preview = await fetch(`${BASE_URL}/payroll/preview?${query}`, { headers: authHeaders });
      const previewData = await preview.json();
      if (!preview.ok) throw new Error(previewData.message || 'Unable to refresh payroll.');
      const calculation = previewData.payrolls?.[0];
      if (calculation) {
        setSelectedEmployee(prev => ({
          ...prev,
          payroll: { ...calculation, recalculateFromSource: true },
        }));
        setFormState(payrollFormValues(calculation));
      }
      await fetchPayrollPreview();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setIsSavingMonthSetting(false);
    }
  };

  const processPayroll = async () => {
    if (!selectedEmployee) return;
    try {
      const response = await fetch(`${BASE_URL}/payroll/process/${selectedEmployee._id}`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...getPayrollActionBody(),
          status: formState.status,
          confirmEarlyProcessing: !isSelectedMonthClosed,
        }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data?.message || 'Failed to process payroll.');
      }
      const data = await response.json();
      toast.success('Payroll processed successfully.');
      if (data.payroll.month === month && data.payroll.year === year)
        setPayrolls(prev => {
          const updated = prev.filter(item => item._id !== data.payroll._id);
          return [data.payroll, ...updated];
        });
      let savedForReview = data.payroll;
      if (data.payroll.status !== 'paid') {
        const query = new URLSearchParams({
          month: snapshotMonth,
          year: snapshotYear,
          employeeId: selectedEmployee._id,
        });
        const refresh = await fetch(`${BASE_URL}/payroll/preview?${query}`, {
          headers: authHeaders,
        });
        if (refresh.ok) {
          const current = (await refresh.json()).payrolls?.[0];
          if (current)
            savedForReview = { ...data.payroll, leaveOffsetOptions: current.leaveOffsetOptions };
        }
      }
      setSelectedEmployee(prev => (prev ? { ...prev, payroll: savedForReview } : prev));
      setFormState(payrollFormValues(data.payroll));
      await fetchExtraAllowances();
      if (appliedRange) await fetchRangePayrolls(appliedRange);
    } catch (error) {
      toast.error(error.message || 'Failed to process payroll.');
    }
  };

  const generatePayslip = async (format = 'compact', print = false) => {
    const payrollId = selectedEmployee?.payroll?._id;
    const payslipWindow = window.open('', '_blank');
    try {
      if (!payslipWindow) throw new Error('Allow pop-ups to open the payslip preview.');
      const response = await fetch(`${BASE_URL}/payroll/payslip/preview/${selectedEmployee._id}`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...getPayrollActionBody(), format, confirmPreview: true }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.message || 'Failed to generate payslip.');
      }
      const data = await response.json();
      if (payslipWindow) {
        payslipWindow.document.open();
        payslipWindow.document.write(data.payslipHtml || '');
        payslipWindow.document.close();
        if (print)
          setTimeout(() => {
            payslipWindow.focus();
            payslipWindow.print();
          }, 300);
      }
    } catch (error) {
      payslipWindow?.close();
      toast.error(error.message || 'Failed to generate payslip.');
    }
  };

  const requestPayrollAction = async action => {
    if (isSelectedMonthFuture || isPayrollActionPending) return;
    if (action === 'process' && isPayrollPaidLocked) return;
    if (action === 'process' && !isSelectedMonthClosed) {
      setPendingPayrollAction(action);
      return;
    }
    setIsPayrollActionPending(true);
    try {
      if (action === 'process') await processPayroll();
      else await generatePayslip(action === 'full' ? 'full' : 'compact', action === 'print');
    } finally {
      setIsPayrollActionPending(false);
    }
  };

  const confirmPayrollAction = async () => {
    const action = pendingPayrollAction;
    setPendingPayrollAction(null);
    if (!action) return;
    setIsPayrollActionPending(true);
    try {
      if (action === 'process') await processPayroll();
      else await generatePayslip(action === 'full' ? 'full' : 'compact', action === 'print');
    } finally {
      setIsPayrollActionPending(false);
    }
  };

  const savePayslipSettings = async () => {
    try {
      setIsSavingPayslipSettings(true);
      const response = await fetch(`${BASE_URL}/admin/payslip-settings`, {
        method: 'PATCH',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          logoData: payslipSettings.logoData,
          signatureData: payslipSettings.signatureData,
        }),
      });
      if (!response.ok) throw new Error('Failed to update payslip settings.');
      const data = await response.json();
      setPayslipSettings({
        logoData: data.settings?.logoData || '',
        signatureData: data.settings?.signatureData || '',
      });
      toast.success('Payslip settings saved.');
    } catch (error) {
      toast.error(error.message || 'Failed to update payslip settings.');
    } finally {
      setIsSavingPayslipSettings(false);
    }
  };

  const handleFileToDataUrl = (file, onLoad) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoad(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const removeWhiteBackground = (dataUrl, threshold = 240) =>
    new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          if (r > threshold && g > threshold && b > threshold) {
            data[i + 3] = 0;
          }
        }
        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });

  const handleLogoChange = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    handleFileToDataUrl(file, dataUrl => {
      setPayslipSettings(prev => ({ ...prev, logoData: dataUrl }));
    });
  };

  const handleSignatureChange = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    handleFileToDataUrl(file, async dataUrl => {
      const processed = await removeWhiteBackground(dataUrl);
      setPayslipSettings(prev => ({ ...prev, signatureData: processed }));
    });
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const departmentOptions = useMemo(() => {
    const uniqueDepartments = new Set();
    employees.forEach(employee => {
      if (employee.department) uniqueDepartments.add(employee.department);
    });
    return Array.from(uniqueDepartments).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  const eligibleEmployees = employees.filter(isEmployeeEligibleForSelectedMonth);
  const filteredEmployees = eligibleEmployees
    .filter(employee => {
      if (!matchesEmployeeSelection(employee._id, selectedExportEmployees)) return false;
      if (!normalizedQuery) return true;
      return (
        employee.name.toLowerCase().includes(normalizedQuery) ||
        employee.email.toLowerCase().includes(normalizedQuery) ||
        (employee.employeeCode || '').toLowerCase().includes(normalizedQuery) ||
        (employee.department || '').toLowerCase().includes(normalizedQuery) ||
        (employee.designation || '').toLowerCase().includes(normalizedQuery)
      );
    })
    .filter(employee => {
      if (departmentFilter === 'all') return true;
      return employee.department === departmentFilter;
    })
    .filter(employee => {
      const payrollStatus = mergedPayrollMap[employee._id]?.status || 'unpaid';
      return statusFilter === 'all' || payrollStatus === statusFilter;
    })
    .sort((a, b) => {
      if (sortOrder === 'name') return a.name.localeCompare(b.name);
      if (sortOrder === 'email') return a.email.localeCompare(b.email);
      return 0;
    });

  const filteredRangePayrolls = filterPayrollRecords(rangePayrolls, employees, {
    selectedEmployeeIds: selectedExportEmployees,
    searchQuery,
    department: departmentFilter,
    status: statusFilter,
  });

  const EMPLOYEES_PER_PAGE = 15;
  const resultCount = appliedRange ? filteredRangePayrolls.length : filteredEmployees.length;
  const totalPages = Math.max(1, Math.ceil(resultCount / EMPLOYEES_PER_PAGE));
  const startIndex = (currentPage - 1) * EMPLOYEES_PER_PAGE;
  const pagedEmployees = filteredEmployees.slice(startIndex, startIndex + EMPLOYEES_PER_PAGE);
  const pagedRangePayrolls = filteredRangePayrolls.slice(
    startIndex,
    startIndex + EMPLOYEES_PER_PAGE
  );

  useEffect(() => {
    if (!isLoading && !isMonthLoading && !isRangeLoading) {
      setCurrentPage(prev => Math.min(prev, totalPages));
    }
  }, [totalPages, isLoading, isMonthLoading, isRangeLoading]);

  const headerFont = { fontFamily: '"Plus Jakarta Sans", "Segoe UI", sans-serif' };
  const parseBufferMinutes = value => {
    if (typeof value !== 'string') return 0;
    const [hours, minutes] = value.split(':').map(part => Number(part || 0));
    return Math.max(0, hours * 60 + minutes);
  };
  const formatBufferMinutes = value => {
    const totalMinutes = Math.max(0, Number(value || 0));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  };

  // eslint-disable-next-line sonarjs/cognitive-complexity
  const renderPanelContent = (showClose = false) => {
    if (isPanelLoading) {
      return <PanelSkeleton showClose={showClose} />;
    }

    const payroll = selectedEmployee?.payroll;
    const draft = payrollDraft(payroll || {}, formState, overtimeSettings);
    const {
      dailyWage = 0,
      fullDays = 0,
      halfDays = 0,
      paidLeaves = 0,
      absentDays = 0,
      unpaidLeaveDays = 0,
      shortDays = 0,
      pendingDays = 0,
      beforeJoiningDays = 0,
      overtimeHours = 0,
      overtimeRate,
      overtimeAmount,
      extraAmount = 0,
      leaveEncashmentAmount = 0,
      professionalTax = 0,
      grossPay,
      deductions,
    } = draft;
    const paidLeavesGross = draft.paidLeavePay;
    const manualPenalty = Number(draft.penalties || 0);
    const manualLoanAmount = Number(draft.loanAmount || 0);
    const calculatedNetSalary = draft.calculatedNetPay;
    const totalSalary = draft.totalSalary;
    return (
      <div className="space-y-6">
        <div className="sticky -top-6 bg-light-bg dark:bg-dark-bg z-10 pt-6 pb-4 -mx-6 px-6 border-b border-light-border dark:border-dark-border flex items-start justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] font-medium text-light-text/55 dark:text-dark-text/55 mb-1">
              Payroll Snapshot
            </p>
            <h2
              id="payroll-snapshot-title"
              className="text-2xl font-bold text-light-text dark:text-dark-text tracking-tight"
            >
              {selectedEmployee?.name || 'Select Employee'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-sm text-light-text/60 dark:text-dark-text/60">
              <span>{selectedEmployee?.email}</span>
              {selectedEmployee?.employeeCode && (
                <>
                  <span className="text-light-text/30 dark:text-dark-text/30">•</span>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-light-bg dark:bg-dark-bg border border-light-border/60 dark:border-dark-border/60">
                    {selectedEmployee.employeeCode}
                  </span>
                </>
              )}
            </div>

            {/* Status Select Badge */}
            <div className="flex items-center gap-2.5 mt-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-light-text/50 dark:text-dark-text/50">
                Status:
              </span>
              <select
                value={formState.status}
                aria-label="Payroll payment status"
                disabled={isPayrollPaidLocked}
                onChange={e => setFormState(prev => ({ ...prev, status: e.target.value }))}
                className={`min-h-11 px-3 py-1 text-xs rounded-full border bg-white dark:bg-dark-card font-semibold transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                  formState.status === 'paid'
                    ? 'border-green-200 text-green-700 bg-green-50/50 dark:bg-green-950/20 dark:text-green-400 dark:border-green-900/50'
                    : 'border-amber-200 text-amber-700 bg-amber-50/50 dark:bg-amber-950/20 dark:text-amber-400 dark:border-amber-900/50'
                }`}
              >
                <option value="unpaid">Unpaid</option>
                <option value="paid">Paid</option>
              </select>
            </div>
          </div>
          {showClose ? (
            <button
              onClick={closePanel}
              className="min-h-11 min-w-11 p-1.5 rounded-lg hover:bg-light-bg dark:hover:bg-dark-bg text-light-text/60 dark:text-dark-text/60 hover:text-light-text dark:hover:text-dark-text transition-colors border border-transparent hover:border-light-border dark:hover:border-dark-border"
              aria-label="Close payroll panel"
            >
              <X className="w-5 h-5" />
            </button>
          ) : null}
        </div>

        {payroll?.status !== 'paid' && !payroll?.isPreview ? (
          <div className="rounded-lg border border-amber-300 p-4 text-sm space-y-3">
            <p>
              These are saved amounts. If attendance, penalties, loans, or advances have changed,
              load the latest calculation and review it before processing.
            </p>
            <button
              type="button"
              className="underline cursor-pointer"
              onClick={event => openPanel(selectedEmployee, event, payroll, true)}
            >
              Load latest calculation
            </button>
          </div>
        ) : null}
        {payroll?.recalculateFromSource ? (
          <p role="status" className="rounded-lg border border-amber-300 p-4 text-sm">
            <strong className="block">Recalculated preview · not saved</strong>
            The table still shows the saved payroll. This review uses current attendance and
            adjustments; saving payroll will replace the saved figures with this calculation.
            {payroll.savedPayroll &&
            Number(payroll.savedPayroll.fullDays || 0) !== Number(payroll.fullDays || 0) ? (
              <span className="mt-2 block font-medium">
                Full days: saved {Number(payroll.savedPayroll.fullDays || 0)} · preview{' '}
                {Number(payroll.fullDays || 0)}
              </span>
            ) : null}
          </p>
        ) : null}
        <nav
          aria-label="Payroll review sections"
          className="grid grid-cols-3 gap-2 rounded-xl border border-light-border dark:border-dark-border p-1"
        >
          {[
            ['overview', 'Overview'],
            ['attendance', 'Attendance & leave'],
            ['adjustments', 'Adjustments'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSnapshotTab(key)}
              aria-current={snapshotTab === key ? 'page' : undefined}
              className={`min-h-11 rounded-lg px-2 text-sm font-medium ${snapshotTab === key ? 'bg-primary text-white' : 'hover:bg-primary/10'}`}
            >
              {label}
            </button>
          ))}
        </nav>
        {snapshotTab === 'overview' ? (
          <PayrollSummary
            row={{ ...draft, employee: selectedEmployee, month: snapshotMonth, year: snapshotYear }}
            onOpen={openSnapshotBreakdown}
          />
        ) : null}
        {snapshotTab === 'attendance' ? (
          <section className="space-y-3" aria-label="Attendance and leave days">
            <p className="text-sm text-light-text/70 dark:text-dark-text/70">
              Select a count to see dated evidence. Only missed check-ins and admin-marked absences
              appear under Absent.
            </p>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['fullDays', 'Full days'],
                ['halfDays', 'Half days'],
                ['paidLeaves', 'Paid leave'],
                ['absentDays', 'Absent days'],
                ['unpaidLeaveDays', 'Approved unpaid leave'],
                ['shortDays', 'Short days'],
                ['pendingDays', 'Upcoming days'],
                ['beforeJoiningDays', 'Before joining'],
                ['checkoutPendingDays', 'Checkout pending · full-day pay'],
              ].map(([field, label]) => (
                <button
                  key={field}
                  type="button"
                  disabled={
                    field === 'absentDays' && payroll?.absentDays == null && !payroll?.unpaidDays
                  }
                  className="rounded-xl border border-light-border dark:border-dark-border p-4 text-left hover:border-primary"
                  onClick={() =>
                    openSnapshotBreakdown(
                      {
                        ...draft,
                        employee: selectedEmployee,
                        month: snapshotMonth,
                        year: snapshotYear,
                      },
                      field
                    )
                  }
                >
                  <span className="block text-xs text-light-text/65 dark:text-dark-text/65">
                    {label}
                  </span>
                  <strong className="mt-1 block text-xl tabular-nums">
                    {field === 'absentDays' && payroll?.absentDays == null
                      ? 'See evidence'
                      : Number(draft[field] || 0)}
                  </strong>
                </button>
              ))}
            </div>
            {payroll?.absentDays == null && Number(payroll?.unpaidDays || 0) > 0 ? (
              <button
                type="button"
                className="text-sm text-amber-700 dark:text-amber-300 underline"
                onClick={() =>
                  openSnapshotBreakdown(
                    {
                      ...draft,
                      employee: selectedEmployee,
                      month: snapshotMonth,
                      year: snapshotYear,
                    },
                    'legacyUnclassifiedDays'
                  )
                }
              >
                Review remaining historical unclassified days from this older saved payroll.
              </button>
            ) : null}
          </section>
        ) : null}
        {snapshotTab === 'adjustments' ? (
          <div className="space-y-5">
            <section
              className="rounded-xl border border-light-border dark:border-dark-border p-4 space-y-4"
              aria-label="Payroll month settings"
            >
              {isPayrollPaidLocked ? (
                <p className="text-sm">
                  Paid payroll is locked. Saved overtime: ₹
                  {Number(payroll?.overtimeAmount || 0).toFixed(2)}.
                </p>
              ) : (
                <label className="flex items-center justify-between gap-4 text-sm font-semibold">
                  Overtime for this employee and month
                  <input
                    type="checkbox"
                    checked={Boolean(payroll?.overtimeEnabled)}
                    disabled={isPayrollPaidLocked || isSavingMonthSetting}
                    onChange={event => setEmployeeMonthOvertime(event.target.checked)}
                    className="h-5 w-5 accent-primary"
                  />
                </label>
              )}
              {!isPayrollPaidLocked ? (
                <p className="text-xs text-light-text/65 dark:text-dark-text/65">
                  Off means zero overtime hours and pay. Turning it on loads a fresh calculation
                  using the configured rate and buffer.
                </p>
              ) : null}
            </section>
            <section
              className="rounded-xl border border-light-border dark:border-dark-border p-4 space-y-3"
              aria-label="Late check-in leave offset"
            >
              <h3 className="font-semibold">Late check-in deduction</h3>
              <p className="text-sm">
                Original penalty ₹{Number(draft.grossLatePenalty || 0).toFixed(2)} − paid-leave
                offset ₹{Number(draft.leaveOffsetAmount || 0).toFixed(2)} ={' '}
                <strong>₹{manualPenalty.toFixed(2)} deducted</strong>
              </p>
              <p className="text-xs">
                {Number(formState.leaveOffsetDays || 0)} full paid-leave day(s) selected. The leave
                balance changes when payroll is saved.
              </p>
              {(payroll?.leaveOffsetOptions || []).length > 0 ? (
                <label className="block text-sm">
                  Paid-leave balance
                  <select
                    value={formState.leaveOffsetTemplate || ''}
                    disabled={isPayrollPaidLocked || Number(formState.leaveOffsetDays || 0) > 0}
                    onChange={event =>
                      setFormState(prev => ({ ...prev, leaveOffsetTemplate: event.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-2"
                  >
                    <option value="">Choose a leave balance</option>
                    {(payroll.leaveOffsetOptions || []).map(option => (
                      <option key={option.templateId} value={option.templateId}>
                        {option.name} · {option.availableDays} day(s) remaining
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {formState.leaveOffsetTemplate ? (
                <p className="text-xs">
                  Balance after save:{' '}
                  {Math.max(
                    0,
                    Number(
                      (payroll?.leaveOffsetOptions || []).find(
                        option => option.templateId === formState.leaveOffsetTemplate
                      )?.maximumSelectableDays || 0
                    ) - Number(formState.leaveOffsetDays || 0)
                  )}{' '}
                  day(s)
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={
                    isPayrollPaidLocked ||
                    !formState.leaveOffsetTemplate ||
                    Number(draft.grossLatePenalty || 0) - Number(draft.leaveOffsetAmount || 0) <
                      Math.round(Number(dailyWage || 0) * 100) / 100 ||
                    Number(
                      (payroll?.leaveOffsetOptions || []).find(
                        option => option.templateId === formState.leaveOffsetTemplate
                      )?.maximumSelectableDays || 0
                    ) <= Number(formState.leaveOffsetDays || 0)
                  }
                  onClick={() =>
                    setFormState(prev => ({
                      ...prev,
                      leaveOffsetDays: Number(prev.leaveOffsetDays || 0) + 1,
                    }))
                  }
                  className="min-h-11 rounded-lg border border-primary px-3 text-sm font-medium text-primary disabled:opacity-50"
                >
                  Use 1 paid-leave day against late penalty
                </button>
                {Number(formState.leaveOffsetDays || 0) > 0 ? (
                  <button
                    type="button"
                    disabled={isPayrollPaidLocked}
                    onClick={() =>
                      setFormState(prev => ({
                        ...prev,
                        leaveOffsetDays: Number(prev.leaveOffsetDays || 0) - 1,
                      }))
                    }
                    className="min-h-11 rounded-lg border px-3 text-sm"
                  >
                    Remove 1 day
                  </button>
                ) : null}
              </div>
            </section>

            {/* 5. Payslip Branding Accordion */}
            <details className="group border border-light-border dark:border-dark-border rounded-xl bg-light-card/40 dark:bg-dark-card/40 transition-all duration-300">
              <summary className="flex items-center justify-between p-3.5 cursor-pointer select-none font-semibold text-sm text-light-text/80 dark:text-dark-text/80 hover:bg-light-bg/50 dark:hover:bg-dark-bg/50 rounded-xl focus:outline-none">
                <div className="flex items-center gap-2.5">
                  <Calculator className="w-4 h-4 text-primary" />
                  <span>Payslip Branding Assets</span>
                </div>
                <ChevronDown className="w-4.5 h-4.5 text-light-text/55 dark:text-dark-text/55 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div className="p-4 border-t border-light-border dark:border-dark-border space-y-4 bg-light-card/10 dark:bg-dark-card/10 rounded-b-xl">
                <p className="text-xs text-light-text/60 dark:text-dark-text/60 leading-relaxed">
                  These assets apply globally to all generated payslips.
                </p>

                <div className="space-y-2.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-light-text/60 dark:text-dark-text/60">
                    Company Logo
                  </label>
                  {payslipSettings.logoData ? (
                    <div className="flex items-center justify-between gap-3 p-2 border border-light-border dark:border-dark-border rounded-lg bg-white/50 dark:bg-black/10">
                      <img
                        src={payslipSettings.logoData}
                        alt="Company logo preview"
                        className="h-10 max-w-[140px] rounded bg-white object-contain p-1 border"
                      />
                      <button
                        type="button"
                        onClick={() => setPayslipSettings(prev => ({ ...prev, logoData: '' }))}
                        className="text-xs font-bold text-red-500 hover:text-red-600 transition-colors"
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoChange}
                    className="w-full text-xs text-light-text/60 dark:text-dark-text/60 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 file:cursor-pointer"
                  />
                </div>

                <div className="space-y-2.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-light-text/60 dark:text-dark-text/60">
                    Authorized Signature
                  </label>
                  {payslipSettings.signatureData ? (
                    <div className="flex items-center justify-between gap-3 p-2 border border-light-border dark:border-dark-border rounded-lg bg-white/50 dark:bg-black/10">
                      <img
                        src={payslipSettings.signatureData}
                        alt="Signature preview"
                        className="h-10 max-w-[140px] rounded bg-white object-contain p-1 border"
                      />
                      <button
                        type="button"
                        onClick={() => setPayslipSettings(prev => ({ ...prev, signatureData: '' }))}
                        className="text-xs font-bold text-red-500 hover:text-red-600 transition-colors"
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSignatureChange}
                    className="w-full text-xs text-light-text/60 dark:text-dark-text/60 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 file:cursor-pointer"
                  />
                </div>

                <button
                  type="button"
                  onClick={savePayslipSettings}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white dark:bg-dark-card border border-light-border dark:border-dark-border text-sm font-semibold hover:bg-light-bg/50 dark:hover:bg-dark-bg/50 transition-colors shadow-sm"
                  disabled={isSavingPayslipSettings}
                >
                  {isSavingPayslipSettings ? 'Saving...' : 'Save Payslip Branding'}
                </button>
              </div>
            </details>

            {/* Manual overrides are optional; source amounts remain the default. */}
            <details className="space-y-2.5 rounded-xl border border-light-border dark:border-dark-border p-4">
              <summary className="min-h-7 cursor-pointer text-sm font-semibold">
                Manual adjustments{' '}
                <span className="font-normal text-light-text/60 dark:text-dark-text/60">
                  · optional
                </span>
              </summary>
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-light-border/80 dark:border-dark-border/80 p-4 md:grid-cols-3">
                {[
                  ['overtimeHours', 'Overtime Hours', '0.01'],
                  ['penalties', 'Gross Late Penalty', '0.01'],
                  ['loanAmount', 'Loan / Advance Deduction', '0.01'],
                  ['extraAmount', 'Extra Amount', '0.01'],
                  ['netPay', 'Net Pay Override', '0.01'],
                ].map(([field, label, step]) => (
                  <label
                    key={field}
                    className="text-sm font-medium text-light-text dark:text-dark-text"
                  >
                    {label}
                    <input
                      type="number"
                      min="0"
                      step={step}
                      value={formState[field]}
                      disabled={
                        isPayrollPaidLocked ||
                        (field === 'overtimeHours' && !payroll?.overtimeEnabled)
                      }
                      onChange={event =>
                        setFormState(prev =>
                          editPayrollForm(prev, field, event.target.value, payroll)
                        )
                      }
                      className="mt-2 w-full rounded-lg border border-light-border bg-light-card px-3 py-2 dark:border-dark-border dark:bg-dark-card disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-light-text/60 dark:text-dark-text/60">
                These financial adjustments stay unsaved until payroll is saved. Correct attendance
                in Attendance Master. Leave Net Pay Override empty to use the calculated result.
              </p>
              <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
                <div className="mb-3 space-y-2 border-b border-primary/15 pb-3 font-mono text-xs">
                  <div className="flex items-center justify-between gap-4">
                    <span>Full days</span>
                    <span>
                      {fullDays} x ₹{dailyWage.toFixed(2)} = ₹{(fullDays * dailyWage).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span>Half days</span>
                    <span>
                      {halfDays} x ₹{(dailyWage * 0.5).toFixed(2)} = ₹
                      {(halfDays * dailyWage * 0.5).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span>Paid leaves</span>
                    <span>
                      {paidLeaves} x ₹{dailyWage.toFixed(2)} = ₹{paidLeavesGross.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-success">
                    <span>Overtime</span>
                    <span>
                      {overtimeHours.toFixed(2)} hrs x ₹{overtimeRate.toFixed(2)} = ₹
                      {overtimeAmount.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-success">
                    <span>Extras</span>
                    <span>+ ₹{extraAmount.toFixed(2)}</span>
                  </div>
                  {leaveEncashmentAmount > 0 ? (
                    <div className="flex items-center justify-between gap-4 text-success">
                      <span>Leave encashment</span>
                      <span>+ ₹{leaveEncashmentAmount.toFixed(2)}</span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-4 text-light-text/60 dark:text-dark-text/60">
                    <span>Absent / unpaid leave / short / upcoming / before joining</span>
                    <span>
                      {absentDays} / {unpaidLeaveDays} / {shortDays} / {pendingDays} /{' '}
                      {beforeJoiningDays}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-danger">
                    <span>Penalties + loan/advance</span>
                    <span>
                      - ₹{manualPenalty.toFixed(2)} - ₹{manualLoanAmount.toFixed(2)}
                    </span>
                  </div>
                  {professionalTax > 0 && (
                    <div className="flex items-center justify-between gap-4 text-danger">
                      <span>Professional tax</span>
                      <span>- ₹{professionalTax.toFixed(2)}</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span>Gross earnings</span>
                  <span>₹{grossPay.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Total deductions</span>
                  <span>₹{deductions.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between font-semibold">
                  <span>Calculated take-home pay</span>
                  <span className="text-primary">₹{calculatedNetSalary.toFixed(2)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-light-text/60 dark:text-dark-text/60">
                  <span>Take-home pay after manual adjustment</span>
                  <span>₹{totalSalary.toFixed(2)}</span>
                </div>
              </div>
            </details>
          </div>
        ) : null}

        {/* 7. Action Buttons */}
        <div className="mt-8 flex flex-col gap-3">
          <button
            onClick={() => requestPayrollAction('process')}
            disabled={isSelectedMonthFuture || isPayrollPaidLocked || isPayrollActionPending}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-bold transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Calculator className="w-4 h-4" />
            {isPayrollActionPending
              ? 'Saving payroll…'
              : formState.status === 'paid'
                ? 'Save payroll & mark paid'
                : 'Save payroll as unpaid'}
          </button>
          {isPayrollPaidLocked ? (
            <p className="text-xs text-center font-medium text-light-text/50 dark:text-dark-text/50">
              Payroll is locked for this month because the status is paid.
            </p>
          ) : null}
          {isSelectedMonthFuture ? (
            <p className="text-xs text-center font-medium text-light-text/50 dark:text-dark-text/50">
              Payroll cannot be processed before {selectedMonthLabel} {snapshotYear} starts.
            </p>
          ) : !isSelectedMonthClosed ? (
            <p className="text-xs text-center font-medium text-light-text/50 dark:text-dark-text/50">
              Early payroll uses the attendance and adjustments currently recorded. Review the
              amounts before confirming.
            </p>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-1">
            <button
              onClick={() => requestPayrollAction('compact')}
              disabled={isSelectedMonthFuture || isPayrollActionPending}
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-white dark:bg-dark-card border border-light-border dark:border-dark-border text-sm font-semibold hover:bg-light-bg/50 dark:hover:bg-dark-bg/50 transition-colors shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Compact preview
            </button>
            <button
              onClick={() => requestPayrollAction('full')}
              disabled={isSelectedMonthFuture || isPayrollActionPending}
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-white dark:bg-dark-card border border-light-border dark:border-dark-border text-sm font-semibold hover:bg-light-bg/50 dark:hover:bg-dark-bg/50 transition-colors shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Full preview
            </button>
            <button
              onClick={() => requestPayrollAction('print')}
              disabled={isSelectedMonthFuture || isPayrollActionPending}
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-white dark:bg-dark-card border border-light-border dark:border-dark-border text-sm font-semibold hover:bg-light-bg/50 dark:hover:bg-dark-bg/50 transition-colors shadow-sm"
            >
              <Download className="w-4 h-4" />
              Print / Save PDF
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (isLoading) {
    return (
      <>
        <SalaryDashboardSkeleton />
        <ToastContainer
          theme={theme}
          position="top-right"
          pauseOnHover={false}
          limit={1}
          autoClose={2000}
        />
      </>
    );
  }

  return (
    <div
      className="min-h-screen px-4 py-4 sm:px-6 sm:py-6 lg:ml-16 bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text"
      style={headerFont}
    >
      <div className="max-w-7xl mx-auto">
        <Header
          title="Payroll"
          description="Choose a period, review earnings and deductions, then save payroll or view a payslip."
          icon={<Calculator className="w-8 h-8 text-primary" />}
        />

        <div className="rounded-2xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-4 mb-6 relative z-30">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-sm">
                  Period
                  <select
                    aria-label="Payroll period mode"
                    value={periodMode}
                    onChange={event => {
                      const nextMode = event.target.value;
                      setSearchParams(previous => {
                        const next = new URLSearchParams(previous);
                        next.set('period', nextMode);
                        next.delete('page');
                        if (nextMode === 'range') {
                          if (!next.has('from')) next.set('from', fromDate);
                          if (!next.has('to')) next.set('to', toDate);
                        }
                        return next;
                      });
                    }}
                    className="min-h-11 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card px-3"
                  >
                    <option value="month">Month</option>
                    <option value="range">Month range</option>
                  </select>
                </label>
                {periodMode === 'month' ? (
                  <label className="flex flex-col gap-1 text-sm">
                    Payroll month
                    <input
                      type="month"
                      aria-label="Payroll month"
                      value={String(year) + '-' + String(month).padStart(2, '0')}
                      onChange={event => {
                        if (!event.target.value) return;
                        const [selectedYear, selectedMonth] = event.target.value
                          .split('-')
                          .map(Number);
                        panelRequestRef.current++;
                        setSearchParams(previous => {
                          const next = new URLSearchParams(previous);
                          next.set('year', String(selectedYear));
                          next.set('month', String(selectedMonth));
                          next.delete('page');
                          return next;
                        });
                        setSelectedEmployee(null);
                        setIsPanelOpen(false);
                      }}
                      className="min-h-11 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card px-3"
                    />
                  </label>
                ) : (
                  <>
                    <label className="flex flex-col gap-1 text-sm">
                      From Month
                      <input
                        type="month"
                        aria-label="From Month"
                        value={fromDate}
                        onChange={event => setFromDate(event.target.value)}
                        className="min-h-11 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card px-3"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      To Month
                      <input
                        type="month"
                        aria-label="To Month"
                        value={toDate}
                        onChange={event => setToDate(event.target.value)}
                        className="min-h-11 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card px-3"
                      />
                    </label>
                  </>
                )}
                {periodMode === 'range' && periodSelection.error ? (
                  <p role="alert" className="w-full text-sm text-red-600 dark:text-red-300">
                    {periodSelection.error} Showing the last valid selection.
                  </p>
                ) : null}
              </div>
              <div className="flex flex-col relative" ref={employeeDropdownRef}>
                <label className="text-xs uppercase tracking-[0.2em] text-light-text/60 dark:text-dark-text/60">
                  Employees
                </label>
                <button
                  type="button"
                  onClick={() => setIsEmployeeDropdownOpen(prev => !prev)}
                  aria-expanded={isEmployeeDropdownOpen}
                  aria-controls="salary-employee-filter-options"
                  className="px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-white/90 dark:bg-dark-card flex items-center justify-between gap-2 min-w-[180px]"
                >
                  <span className="text-sm">
                    {selectedExportEmployees.length === 0
                      ? 'All Employees'
                      : `${selectedExportEmployees.length} selected`}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${isEmployeeDropdownOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isEmployeeDropdownOpen && (
                  <div
                    id="salary-employee-filter-options"
                    className="absolute top-full left-0 mt-2 w-64 max-h-60 overflow-y-auto rounded-lg border border-light-border dark:border-dark-border bg-white dark:bg-dark-card shadow-lg z-50 p-2 space-y-1"
                  >
                    <label className="flex items-center gap-2 px-2 py-1.5 hover:bg-light-bg/70 dark:hover:bg-dark-bg/70 rounded-md cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={
                          employees.length > 0 &&
                          selectedExportEmployees.length === employees.length
                        }
                        onChange={e => {
                          if (e.target.checked) {
                            setSelectedExportEmployees(employees.map(emp => emp._id));
                          } else {
                            setSelectedExportEmployees([]);
                          }
                        }}
                        className="rounded text-primary focus:ring-primary border-light-border dark:border-dark-border"
                      />
                      <span>Select All</span>
                    </label>
                    <hr className="border-light-border/70 dark:border-dark-border/70 my-1" />
                    {employees.map(emp => (
                      <label
                        key={emp._id}
                        className="flex items-center gap-2 px-2 py-1.5 hover:bg-light-bg/70 dark:hover:bg-dark-bg/70 rounded-md cursor-pointer text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={selectedExportEmployees.includes(emp._id)}
                          onChange={e => {
                            if (e.target.checked) {
                              setSelectedExportEmployees(prev => [...prev, emp._id]);
                            } else {
                              setSelectedExportEmployees(prev => prev.filter(id => id !== emp._id));
                            }
                          }}
                          className="rounded text-primary focus:ring-primary border-light-border dark:border-dark-border"
                        />
                        <span className="truncate">
                          {emp.name} {emp.employeeCode ? `(${emp.employeeCode})` : ''}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={exportPayrollCsv}
                className="px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-white/90 dark:bg-dark-card"
              >
                Export CSV
              </button>
              <button
                onClick={exportPayrollPdf}
                className="px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-white/90 dark:bg-dark-card"
              >
                Export PDF
              </button>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex-1 relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-light-text dark:text-dark-text" />
              <input
                type="text"
                placeholder="Search by name, email, ID, or role..."
                className="w-full pl-12 pr-4 py-2.5 bg-light-bg dark:bg-dark-bg rounded-lg border border-light-border dark:border-dark-border focus:border-primary/50 focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-light-text/50 dark:placeholder:text-dark-text/50 text-light-text dark:text-dark-text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                aria-label="Search employees"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-light-border dark:border-dark-border bg-white/90 dark:bg-dark-card"
                aria-label="Filter by payroll status"
              >
                <option value="all">All Status</option>
                <option value="paid">Paid</option>
                <option value="unpaid">Unpaid</option>
              </select>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsFilterOpen(prev => !prev)}
                  className="px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-white/90 dark:bg-dark-card flex items-center gap-2"
                  aria-label="Open filters"
                >
                  <Filter className="w-4 h-4" />
                  {departmentFilter === 'all' ? 'Filters' : `Department: ${departmentFilter}`}
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${isFilterOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isFilterOpen && (
                  <div className="absolute right-0 mt-2 w-56 rounded-lg border border-light-border dark:border-dark-border bg-white dark:bg-dark-card shadow-lg z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setDepartmentFilter('all');
                        setIsFilterOpen(false);
                      }}
                      className={`w-full px-4 py-2 text-left text-sm hover:bg-light-bg/70 dark:hover:bg-dark-bg/70 ${departmentFilter === 'all' ? 'bg-light-bg/70 dark:bg-dark-bg/70' : ''}`}
                    >
                      All Departments
                    </button>
                    {departmentOptions.map(department => (
                      <button
                        key={department}
                        type="button"
                        onClick={() => {
                          setDepartmentFilter(department);
                          setIsFilterOpen(false);
                        }}
                        className={`w-full px-4 py-2 text-left text-sm hover:bg-light-bg/70 dark:hover:bg-dark-bg/70 ${departmentFilter === department ? 'bg-light-bg/70 dark:bg-dark-bg/70' : ''}`}
                      >
                        {department}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {appliedRange && (
          <div className="mb-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
            Showing saved payroll and calculated previews from {appliedRange.from} to{' '}
            {appliedRange.to}. Each row opens its own payroll month.
          </div>
        )}

        <PayrollOverview
          rows={
            appliedRange
              ? filteredRangePayrolls
              : filteredEmployees.map(employee => ({
                  ...mergedPayrollMap[employee._id],
                  employee,
                  month,
                  year,
                }))
          }
          loading={isMonthLoading || isRangeLoading}
        />
        <section
          aria-label="Payroll workspace"
          className="mb-4 rounded-xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold">Employee payroll</h2>
              <p className="mt-1 text-sm text-light-text/65 dark:text-dark-text/65">
                Select an amount for its explanation. Review payroll before saving.
              </p>
            </div>
            <div
              role="group"
              aria-label="Payroll table view"
              className="inline-flex rounded-lg border border-light-border dark:border-dark-border p-1"
            >
              {['summary', 'detailed'].map(view => (
                <button
                  key={view}
                  type="button"
                  aria-pressed={payrollView === view}
                  onClick={() => setPayrollView(view)}
                  className={`min-h-11 rounded-md px-4 text-sm font-medium cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${payrollView === view ? 'bg-primary text-white' : 'hover:bg-light-bg dark:hover:bg-dark-bg'}`}
                >
                  {view === 'summary' ? 'Summary' : 'All components'}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-light-border dark:border-dark-border pt-3 text-sm">
            <span className="mr-1 text-light-text/60 dark:text-dark-text/60">Manage:</span>
            {[
              ['penalties', 'Late check-in rules'],
              ['overtime', 'Overtime rules'],
              ['loans', 'Loans & advances'],
              ['extras', 'Extras'],
              ['paidLeaves', 'Leave balances'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSettingsPanel(key)}
                className="min-h-11 cursor-pointer rounded-lg border border-light-border dark:border-dark-border px-3 hover:text-primary"
              >
                {label}
              </button>
            ))}
          </div>
        </section>
        <div className="relative group/table">
          <div
            ref={salaryTableScrollRef}
            className="overflow-x-auto rounded-xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
          >
            <PayrollTable
              view={payrollView}
              loading={isMonthLoading || isRangeLoading}
              rows={
                appliedRange
                  ? pagedRangePayrolls
                  : pagedEmployees.map(employee => ({
                      ...mergedPayrollMap[employee._id],
                      employee,
                      month,
                      year,
                    }))
              }
              employees={employees}
              onBreakdown={openBreakdown}
              onSnapshot={openPanel}
              onSettings={setSettingsPanel}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-sm text-light-text/70 dark:text-dark-text/70">
          <div>
            {isRangeLoading
              ? 'Loading payroll range...'
              : resultCount > 0
                ? `Showing ${startIndex + 1}-${Math.min(
                    startIndex + EMPLOYEES_PER_PAGE,
                    resultCount
                  )} of ${resultCount}`
                : 'Showing 0 results'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-3 py-2 rounded-lg border border-light-border dark:border-dark-border bg-white/90 dark:bg-dark-card disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <span className="px-2">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-2 rounded-lg border border-light-border dark:border-dark-border bg-white/90 dark:bg-dark-card disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {isPanelMounted && selectedEmployee && (
        <div
          className={`admin-overlay fixed inset-0 z-50 bg-black/40 transition-opacity duration-300 ${isPanelVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
          onClick={closePanel}
          role="presentation"
        >
          <div
            ref={payrollDrawerRef}
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="payroll-snapshot-title"
            className={`absolute right-0 top-0 h-full w-full max-w-xl bg-light-bg dark:bg-dark-bg p-6 shadow-2xl overflow-y-auto transform-gpu transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${isPanelVisible ? 'translate-x-0' : 'translate-x-full'}`}
            onClick={event => event.stopPropagation()}
            role="dialog"
          >
            {renderPanelContent(true)}
          </div>
        </div>
      )}

      {pendingPayrollAction && selectedEmployee && (
        <div
          className="admin-overlay fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
          role="presentation"
          onClick={() => setPendingPayrollAction(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="early-payroll-confirmation-title"
            className="w-full max-w-md rounded-2xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-6 shadow-2xl"
            onClick={event => event.stopPropagation()}
          >
            <h2 id="early-payroll-confirmation-title" className="text-lg font-bold">
              {pendingPayrollAction === 'process'
                ? 'Process payroll before month end?'
                : selectedEmployee.payroll?._id
                  ? 'Generate payslip before month end?'
                  : 'Generate payslip before processing?'}
            </h2>
            <p className="mt-3 text-sm text-light-text/70 dark:text-dark-text/70">
              {selectedEmployee.name} · {selectedMonthLabel} {snapshotYear}
            </p>
            <p className="mt-3 text-sm text-light-text/70 dark:text-dark-text/70">
              {pendingPayrollAction === 'process'
                ? 'This saves payroll using attendance, leave, and adjustments recorded so far. Remaining working days may appear as unpaid. If the status is Paid, it will be locked and the payslip may be emailed. Review the salary before continuing.'
                : selectedEmployee.payroll?._id
                  ? 'This month has not ended. The saved payslip may change if payroll is updated later. Continue to generate it?'
                  : 'Payroll has not been processed. This creates a draft preview using the current salary details without saving payroll or marking it paid.'}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingPayrollAction(null)}
                className="rounded-lg border border-light-border dark:border-dark-border px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmPayrollAction}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white"
              >
                {pendingPayrollAction === 'process'
                  ? 'Confirm Processing'
                  : selectedEmployee.payroll?._id
                    ? 'Generate Payslip'
                    : 'Generate Preview'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isSettingsPanelMounted && settingsPanel && (
        <div
          className="admin-overlay fixed inset-0 z-50 bg-black/40"
          style={{
            opacity: isSettingsPanelVisible ? 1 : 0,
            pointerEvents: isSettingsPanelVisible ? 'auto' : 'none',
            transition: 'opacity 300ms ease',
          }}
          onClick={() => setSettingsPanel(null)}
          role="presentation"
        >
          <div
            className="absolute right-0 top-0 h-full w-full max-w-lg bg-light-bg dark:bg-dark-bg p-6 shadow-2xl overflow-y-auto will-change-transform"
            style={{
              transform: isSettingsPanelVisible
                ? 'translate3d(0, 0, 0)'
                : 'translate3d(100%, 0, 0)',
              transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            onClick={event => event.stopPropagation()}
            role="presentation"
          >
            <div
              className="transform-gpu"
              style={{
                opacity: isSettingsContentVisible ? 1 : 0,
                transform: isSettingsContentVisible
                  ? 'translate3d(0, 0, 0)'
                  : 'translate3d(12px, 0, 0)',
                transition: 'opacity 240ms ease, transform 240ms ease',
              }}
            >
              <div className="flex items-center justify-between mb-6">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-light-text/60 dark:text-dark-text/60">
                    Payroll Settings
                  </p>
                  <h2 className="text-xl font-semibold">
                    {settingsPanel === 'overtime'
                      ? 'Overtime Pay Settings'
                      : settingsPanel === 'penalties'
                        ? 'Penalty Settings'
                        : settingsPanel === 'loans'
                          ? 'Add Loan/Advance'
                          : settingsPanel === 'paidLeaves'
                            ? 'Paid Leave Summary'
                            : 'Add Extra Allowance'}
                  </h2>
                </div>
                <button onClick={() => setSettingsPanel(null)} aria-label="Close payroll settings">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-5">
                {settingsPanel === 'overtime' && (
                  <>
                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Overtime Rate Basis
                      </label>
                      <div className="mt-2 space-y-2">
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="radio"
                            name="overtimeRateBasis"
                            value="fixed"
                            checked={overtimeSettings.rateBasis === 'fixed'}
                            onChange={() =>
                              setOvertimeSettings(prev => ({ ...prev, rateBasis: 'fixed' }))
                            }
                          />
                          Fixed Per Hour
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="radio"
                            name="overtimeRateBasis"
                            value="daily_wage"
                            checked={overtimeSettings.rateBasis === 'daily_wage'}
                            onChange={() =>
                              setOvertimeSettings(prev => ({ ...prev, rateBasis: 'daily_wage' }))
                            }
                          />
                          Based on Daily Wage
                        </label>
                      </div>
                    </div>

                    {overtimeSettings.rateBasis === 'fixed' && (
                      <div>
                        <label className="text-sm font-medium text-light-text dark:text-dark-text">
                          Fixed Per Hour Pay
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={overtimeSettings.hourlyRate}
                          onChange={e =>
                            setOvertimeSettings(prev => ({
                              ...prev,
                              hourlyRate: Number(e.target.value),
                            }))
                          }
                          onFocus={e => e.target.select()}
                          onWheel={e => e.currentTarget.blur()}
                          className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                        />
                        <p className="text-xs text-light-text/60 dark:text-dark-text/60 mt-2">
                          Used when overtime basis is set to Fixed Per Hour.
                        </p>
                      </div>
                    )}
                    {overtimeSettings.rateBasis === 'daily_wage' && (
                      <div>
                        <label className="text-sm font-medium text-light-text dark:text-dark-text">
                          Daily Wage Multiplier
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={overtimeSettings.dailyWageMultiplier}
                          onChange={e =>
                            setOvertimeSettings(prev => ({
                              ...prev,
                              dailyWageMultiplier: Number(e.target.value),
                            }))
                          }
                          onFocus={e => e.target.select()}
                          onWheel={e => e.currentTarget.blur()}
                          className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                        />
                        <p className="text-xs text-light-text/60 dark:text-dark-text/60 mt-2">
                          Overtime rate per hour = (Daily wage / {HOURS_PER_DAY}) x multiplier.
                        </p>
                      </div>
                    )}
                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Buffer Period
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={parseBufferMinutes(overtimeSettings.bufferMinutes)}
                        onChange={e =>
                          setOvertimeSettings(prev => ({
                            ...prev,
                            bufferMinutes: formatBufferMinutes(e.target.value),
                          }))
                        }
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                      <p className="text-xs text-light-text/60 dark:text-dark-text/60 mt-2">
                        Grace minutes before overtime starts
                      </p>
                    </div>
                  </>
                )}

                {settingsPanel === 'penalties' && (
                  <>
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Late Coming Penalty
                      </label>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          className="sr-only peer"
                          checked={penaltySettings.enabled}
                          onChange={e =>
                            setPenaltySettings(prev => ({ ...prev, enabled: e.target.checked }))
                          }
                        />
                        <div className="w-10 h-6 bg-light-border dark:bg-dark-border peer-focus:outline-none rounded-full peer peer-checked:bg-primary transition-colors"></div>
                        <span className="absolute left-1 top-1 w-4 h-4 bg-white rounded-full transition-transform peer-checked:translate-x-4"></span>
                      </label>
                    </div>
                    <label className="block text-sm font-medium">
                      Penalty frequency
                      <select
                        aria-label="Penalty frequency"
                        value={penaltySettings.chargeMode}
                        onChange={event =>
                          setPenaltySettings(previous => ({
                            ...previous,
                            chargeMode: event.target.value,
                          }))
                        }
                        disabled={!penaltySettings.enabled}
                        className="mt-2 block w-full rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-3"
                      >
                        <option value="per_block">Every completed group of late check-ins</option>
                        <option value="per_occurrence">
                          Each late check-in after a free allowance
                        </option>
                      </select>
                    </label>
                    {penaltySettings.chargeMode === 'per_block' ? (
                      <div className="space-y-3 text-sm">
                        <label className="block">
                          Late check-ins per group
                          <input
                            aria-label="Late check-ins per group"
                            disabled={!penaltySettings.enabled}
                            type="number"
                            min="1"
                            step="1"
                            value={penaltySettings.blockSize}
                            onChange={event =>
                              setPenaltySettings(previous => ({
                                ...previous,
                                blockSize: Number(event.target.value),
                              }))
                            }
                            className="mt-2 block w-full rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-3"
                          />
                        </label>
                        <label className="block">
                          Daily wage deducted per group
                          <input
                            aria-label="Daily wage deducted per group"
                            disabled={!penaltySettings.enabled}
                            type="number"
                            min="0"
                            step="0.5"
                            value={penaltySettings.blockDayFraction}
                            onChange={event =>
                              setPenaltySettings(previous => ({
                                ...previous,
                                blockDayFraction: Number(event.target.value),
                              }))
                            }
                            className="mt-2 block w-full rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-3"
                          />
                        </label>
                        <p>
                          Each completed group of {penaltySettings.blockSize} deducts{' '}
                          {penaltySettings.blockDayFraction} × daily wage. Incomplete groups are not
                          charged. Counts restart each payroll month.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="text-sm font-medium text-light-text dark:text-dark-text">
                            Allowed Days
                          </label>
                          <input
                            type="number"
                            step="1"
                            value={penaltySettings.allowedDays}
                            onChange={e =>
                              setPenaltySettings(prev => ({
                                ...prev,
                                allowedDays: Number(e.target.value),
                              }))
                            }
                            disabled={!penaltySettings.enabled}
                            onFocus={e => e.target.select()}
                            onWheel={e => e.currentTarget.blur()}
                            className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card disabled:opacity-60 disabled:cursor-not-allowed"
                          />
                        </div>

                        <div>
                          <label className="text-sm font-medium text-light-text dark:text-dark-text">
                            Penalty Method
                          </label>
                          <div className="mt-2 space-y-2">
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name="penaltyMethod"
                                value="fixed"
                                checked={penaltySettings.method === 'fixed'}
                                onChange={() =>
                                  setPenaltySettings(prev => ({ ...prev, method: 'fixed' }))
                                }
                                disabled={!penaltySettings.enabled}
                              />
                              Fixed Penalty Per Day
                            </label>
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name="penaltyMethod"
                                value="percentage"
                                checked={penaltySettings.method === 'percentage'}
                                onChange={() =>
                                  setPenaltySettings(prev => ({ ...prev, method: 'percentage' }))
                                }
                                disabled={!penaltySettings.enabled}
                              />
                              Multiplier of Daily Wage
                            </label>
                          </div>
                        </div>

                        {penaltySettings.method === 'fixed' ? (
                          <div>
                            <label className="text-sm font-medium text-light-text dark:text-dark-text">
                              Fixed Penalty Per Day
                            </label>
                            <input
                              type="number"
                              step="1"
                              value={penaltySettings.fixedPenaltyPerDay}
                              onChange={e =>
                                setPenaltySettings(prev => ({
                                  ...prev,
                                  fixedPenaltyPerDay: Number(e.target.value),
                                }))
                              }
                              disabled={!penaltySettings.enabled}
                              onFocus={e => e.target.select()}
                              onWheel={e => e.currentTarget.blur()}
                              className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card disabled:opacity-60 disabled:cursor-not-allowed"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="text-sm font-medium text-light-text dark:text-dark-text">
                              Multiply Daily Wage With
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              value={penaltySettings.dailyWageMultiplier}
                              onChange={e =>
                                setPenaltySettings(prev => ({
                                  ...prev,
                                  dailyWageMultiplier: Number(e.target.value),
                                }))
                              }
                              disabled={!penaltySettings.enabled}
                              onFocus={e => e.target.select()}
                              onWheel={e => e.currentTarget.blur()}
                              className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card disabled:opacity-60 disabled:cursor-not-allowed"
                            />
                          </div>
                        )}
                      </>
                    )}
                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Grace Minutes
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={timeToMinutes(penaltySettings.graceTime)}
                        onChange={e =>
                          setPenaltySettings(prev => ({
                            ...prev,
                            graceTime: minutesToTime(e.target.value),
                          }))
                        }
                        disabled={!penaltySettings.enabled}
                        onFocus={e => e.target.select()}
                        onWheel={e => e.currentTarget.blur()}
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                      <p className="text-xs text-light-text/60 dark:text-dark-text/60 mt-2">
                        Minutes after each employee&apos;s predefined check-in time before they are
                        considered late
                      </p>
                    </div>
                  </>
                )}

                {settingsPanel === 'loans' && (
                  <div className="space-y-4">
                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Employee
                      </label>
                      <select
                        value={loanForm.employeeId}
                        onChange={e =>
                          setLoanForm(prev => ({ ...prev, employeeId: e.target.value }))
                        }
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      >
                        <option value="">Select employee</option>
                        {employees.map(employee => (
                          <option key={employee._id} value={employee._id}>
                            {employee.name}{' '}
                            {employee.employeeCode ? `(${employee.employeeCode})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Refer Loan/Advance as
                      </label>
                      <input
                        type="text"
                        value={loanForm.reference}
                        onChange={e =>
                          setLoanForm(prev => ({ ...prev, reference: e.target.value }))
                        }
                        placeholder="Medical"
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Amount
                      </label>
                      <input
                        type="number"
                        step="1"
                        value={loanForm.amount}
                        onChange={e => setLoanForm(prev => ({ ...prev, amount: e.target.value }))}
                        placeholder="Enter Amount"
                        onFocus={e => e.target.select()}
                        onWheel={e => e.currentTarget.blur()}
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Type
                      </label>
                      <div className="mt-2 flex items-center gap-4 text-sm">
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="loanType"
                            value="loan"
                            checked={loanForm.type === 'loan'}
                            onChange={() => setLoanForm(prev => ({ ...prev, type: 'loan' }))}
                          />
                          Loan
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="loanType"
                            value="advance"
                            checked={loanForm.type === 'advance'}
                            onChange={() =>
                              setLoanForm(prev => ({
                                ...prev,
                                type: 'advance',
                                installmentType: 'monthly',
                                monthlyInstallment: '',
                                tenureMonths: '',
                              }))
                            }
                          />
                          Advance Payment
                        </label>
                      </div>
                    </div>

                    {loanForm.type === 'loan' ? (
                      <>
                        <div>
                          <label className="text-sm font-medium text-light-text dark:text-dark-text">
                            Installment Type
                          </label>
                          <div className="mt-2 flex items-center gap-4 text-sm">
                            <label className="flex items-center gap-2">
                              <input
                                type="radio"
                                name="installmentType"
                                value="monthly"
                                checked={loanForm.installmentType === 'monthly'}
                                onChange={() =>
                                  setLoanForm(prev => ({ ...prev, installmentType: 'monthly' }))
                                }
                              />
                              Monthly installment
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="radio"
                                name="installmentType"
                                value="tenure"
                                checked={loanForm.installmentType === 'tenure'}
                                onChange={() =>
                                  setLoanForm(prev => ({ ...prev, installmentType: 'tenure' }))
                                }
                              />
                              Tenure
                            </label>
                          </div>
                        </div>

                        {loanForm.installmentType === 'monthly' ? (
                          <div>
                            <label className="text-sm font-medium text-light-text dark:text-dark-text">
                              Monthly Installment
                            </label>
                            <input
                              type="number"
                              step="1"
                              value={loanForm.monthlyInstallment}
                              onChange={e =>
                                setLoanForm(prev => ({
                                  ...prev,
                                  monthlyInstallment: e.target.value,
                                }))
                              }
                              placeholder="Enter Amount"
                              onFocus={e => e.target.select()}
                              onWheel={e => e.currentTarget.blur()}
                              className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="text-sm font-medium text-light-text dark:text-dark-text">
                              Tenure (Months)
                            </label>
                            <input
                              type="number"
                              step="1"
                              value={loanForm.tenureMonths}
                              onChange={e =>
                                setLoanForm(prev => ({ ...prev, tenureMonths: e.target.value }))
                              }
                              placeholder="Enter months"
                              onFocus={e => e.target.select()}
                              onWheel={e => e.currentTarget.blur()}
                              className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                            />
                          </div>
                        )}
                      </>
                    ) : null}

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Transaction Date
                      </label>
                      <input
                        type="date"
                        value={loanForm.transactionDate}
                        onChange={e =>
                          setLoanForm(prev => ({ ...prev, transactionDate: e.target.value }))
                        }
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Comment
                      </label>
                      <textarea
                        value={loanForm.comment}
                        onChange={e => setLoanForm(prev => ({ ...prev, comment: e.target.value }))}
                        placeholder=""
                        rows={3}
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                    </div>

                    <div className="rounded-2xl border border-light-border/70 dark:border-dark-border/70 p-4 space-y-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex flex-col">
                          <label className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                            Filter
                          </label>
                          <select
                            value={loanFilterMode}
                            onChange={e =>
                              setSearchParams(previous => {
                                const next = new URLSearchParams(previous);
                                if (e.target.value === 'all') next.delete('loanPeriod');
                                else {
                                  next.set('loanPeriod', 'month');
                                  if (!next.has('loanMonth'))
                                    next.set('loanMonth', String(loanFilterMonth));
                                  if (!next.has('loanYear'))
                                    next.set('loanYear', String(loanFilterYear));
                                }
                                return next;
                              })
                            }
                            className="mt-2 w-full px-3 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                          >
                            <option value="all">All Months</option>
                            <option value="month">Specific Month</option>
                          </select>
                        </div>
                        {loanFilterMode === 'month' ? (
                          <>
                            <div className="flex flex-col">
                              <label className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                                Month
                              </label>
                              <select
                                value={loanFilterMonth}
                                onChange={e => setLoanFilterMonth(Number(e.target.value))}
                                className="mt-2 w-full px-3 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                              >
                                {Array.from({ length: 12 }, (_, index) => (
                                  <option key={index + 1} value={index + 1}>
                                    {new Date(0, index).toLocaleString('default', {
                                      month: 'long',
                                    })}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex flex-col">
                              <label className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                                Year
                              </label>
                              <select
                                value={loanFilterYear}
                                onChange={e => setLoanFilterYear(Number(e.target.value))}
                                className="mt-2 w-full px-3 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                              >
                                {Array.from(
                                  { length: 6 },
                                  (_, index) => new Date().getFullYear() - index
                                ).map(value => (
                                  <option key={value} value={value}>
                                    {value}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-light-border/70 dark:border-dark-border/70 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-base font-semibold">
                            {loanDetails?.employee?.name || 'Loans & Advances'}
                          </h3>
                          <p className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                            Loan & Advance
                          </p>
                          <p className="text-sm text-light-text/60 dark:text-dark-text/60">
                            {loanDetails?.employee?.employeeCode || 'N/A'}
                            {loanDetails?.employee?.email ? ` · ${loanDetails.employee.email}` : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                            Total Amount
                          </p>
                          <p className="text-lg font-semibold">
                            ₹{(loanDetails?.total || 0).toFixed(2)}
                          </p>
                          <p className="text-xs text-light-text/60 dark:text-dark-text/60">
                            {loanDetails?.count || 0} items
                          </p>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-light-border dark:border-dark-border">
                        <table className=" min-w-full text-sm">
                          <thead className="bg-light-bg/70 dark:bg-dark-bg/70 text-xs uppercase tracking-wide text-light-text/60 dark:text-dark-text/60">
                            <tr>
                              <th className="px-4 py-3 text-left font-semibold">Employee</th>
                              <th className="px-4 py-3 text-left font-semibold">Date & Day</th>
                              <th className="px-4 py-3 text-left font-semibold">Type</th>
                              <th className="px-4 py-3 text-left font-semibold">Amount</th>
                              <th className="px-4 py-3 text-left font-semibold">Status</th>
                              <th className="px-4 py-3 text-left font-semibold">Reference</th>
                              <th className="px-4 py-3 text-left font-semibold">Installment</th>
                              <th className="px-4 py-3 text-left font-semibold">Remarks</th>
                              <th className="px-4 py-3 text-left font-semibold">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {!loanDetails ? (
                              <tr>
                                <td
                                  colSpan={9}
                                  className="px-4 py-6 text-center text-light-text/60 dark:text-dark-text/60"
                                >
                                  Select an employee to view loan history.
                                </td>
                              </tr>
                            ) : loanDetails.records.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={9}
                                  className="px-4 py-6 text-center text-light-text/60 dark:text-dark-text/60"
                                >
                                  No loan or advance records for this period.
                                </td>
                              </tr>
                            ) : (
                              loanDetails.records.map(record => (
                                <tr
                                  key={record._id}
                                  className="border-t border-light-border/70 dark:border-dark-border/70"
                                >
                                  <td className="px-4 py-3">
                                    <EmployeeDetails employee={loanDetails?.employee || {}} />
                                  </td>
                                  <td className="px-4 py-3">
                                    <DateDay value={record.transactionDate} />
                                  </td>
                                  <td className="px-4 py-3">{record.type || 'N/A'}</td>
                                  <td className="px-4 py-3">
                                    ₹{Number(record.amount || 0).toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {(() => {
                                      const status = getLoanScheduleStatus(record, month, year);
                                      const statusClass =
                                        status === 'completed'
                                          ? 'bg-success/20 text-success'
                                          : status === 'cancelled'
                                            ? 'bg-danger/20 text-danger'
                                            : 'bg-warning/20 text-warning';

                                      return (
                                        <span
                                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${statusClass}`}
                                        >
                                          {status}
                                        </span>
                                      );
                                    })()}
                                  </td>
                                  <td className="px-4 py-3">{record.reference || 'N/A'}</td>
                                  <td className="px-4 py-3">
                                    {record.type === 'advance'
                                      ? 'One-time'
                                      : record.installmentType === 'monthly'
                                        ? `₹${Number(record.monthlyInstallment || 0).toFixed(2)}`
                                        : record.tenureMonths
                                          ? `${record.tenureMonths} months`
                                          : 'N/A'}
                                  </td>
                                  <td className="px-4 py-3">{record.comment || '—'}</td>
                                  <td className="px-4 py-3">
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => editLoanAdvance(record)}
                                        className="text-primary hover:underline"
                                      >
                                        Edit
                                      </button>
                                      {getLoanScheduleStatus(record, month, year) === 'active' && (
                                        <button
                                          type="button"
                                          onClick={() => cancelPayrollRecord('loan', record)}
                                          className="text-danger hover:underline"
                                        >
                                          Cancel
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {settingsPanel === 'paidLeaves' && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-light-border/70 dark:border-dark-border/70 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-base font-semibold">
                            {paidLeaveDetails?.employee?.name || 'Paid Leaves'}
                          </h3>
                          <p className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                            Paid Leave Summary
                          </p>
                          <p className="text-sm text-light-text/60 dark:text-dark-text/60">
                            {paidLeaveDetails?.employee?.employeeCode || 'N/A'}
                            {paidLeaveDetails?.employee?.email
                              ? ` · ${paidLeaveDetails.employee.email}`
                              : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                            Paid Leaves
                          </p>
                          <p className="text-lg font-semibold">
                            {Number(paidLeaveDetails?.paidLeaves || 0).toFixed(0)}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-xl border border-light-border/70 dark:border-dark-border/70 bg-white/70 dark:bg-dark-card/70 px-4 py-3 space-y-1">
                          <p className="text-xs uppercase tracking-[0.12em] text-info/70">
                            Paid Leaves Gross
                          </p>
                          <p className="text-lg font-semibold text-info">
                            ₹{Number(paidLeaveDetails?.paidLeavesGross || 0).toFixed(2)}
                          </p>
                          <p className="text-xs text-light-text/60 dark:text-dark-text/60">
                            {Number(paidLeaveDetails?.paidLeaves || 0)} day(s) × ₹
                            {Number(paidLeaveDetails?.dailyWage || 0).toFixed(2)}
                          </p>
                        </div>

                        <div className="rounded-xl border border-light-border/70 dark:border-dark-border/70 bg-white/70 dark:bg-dark-card/70 px-4 py-3 space-y-1">
                          <p className="text-xs uppercase tracking-[0.12em] text-warning/70">
                            Leave Encashment
                          </p>
                          <p className="text-lg font-semibold text-warning">
                            ₹{Number(paidLeaveDetails?.encashmentSummary?.amount || 0).toFixed(2)}
                          </p>
                          <p className="text-xs text-light-text/60 dark:text-dark-text/60">
                            {Number(paidLeaveDetails?.encashmentSummary?.count || 0)} record(s)
                            {paidLeaveDetails?.encashmentSummary?.days
                              ? ` · ${Number(paidLeaveDetails.encashmentSummary.days)} day(s)`
                              : ''}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-light-border/70 dark:border-dark-border/70 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                            Approved Paid Leave Requests
                          </p>
                          <p className="text-sm text-light-text/60 dark:text-dark-text/60">
                            These are the approved leave requests counted as paid leave in payroll.
                          </p>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-light-border dark:border-dark-border">
                        <table className="min-w-full text-sm">
                          <thead className="bg-light-bg/70 dark:bg-dark-bg/70 text-xs uppercase tracking-wide text-light-text/60 dark:text-dark-text/60">
                            <tr>
                              <th className="px-4 py-3 text-left font-semibold">Employee</th>
                              <th className="px-4 py-3 text-left font-semibold">Date & Day</th>
                              <th className="px-4 py-3 text-left font-semibold">Days</th>
                              <th className="px-4 py-3 text-left font-semibold">Type</th>
                              <th className="px-4 py-3 text-left font-semibold">
                                Leave Name / Category
                              </th>
                              <th className="px-4 py-3 text-left font-semibold">Amount</th>
                              <th className="px-4 py-3 text-left font-semibold">Remarks</th>
                            </tr>
                          </thead>
                          <tbody>
                            {!paidLeaveDetails ? (
                              <tr>
                                <td
                                  colSpan={7}
                                  className="px-4 py-6 text-center text-light-text/60 dark:text-dark-text/60"
                                >
                                  Select an employee to view paid leave details.
                                </td>
                              </tr>
                            ) : (paidLeaveDetails.leaveRecords || []).length === 0 ? (
                              <tr>
                                <td
                                  colSpan={7}
                                  className="px-4 py-6 text-center text-light-text/60 dark:text-dark-text/60"
                                >
                                  No approved paid leave requests for this period.
                                </td>
                              </tr>
                            ) : (
                              (paidLeaveDetails.leaveRecords || []).map(record => {
                                const paidDayAmount =
                                  Number(record.paidDays || 0) *
                                  Number(paidLeaveDetails?.dailyWage || 0);

                                return (
                                  <tr
                                    key={record._id}
                                    className="border-t border-light-border/70 dark:border-dark-border/70"
                                  >
                                    <td className="px-4 py-3">
                                      <EmployeeDetails
                                        employee={paidLeaveDetails?.employee || {}}
                                      />
                                    </td>
                                    <td className="px-4 py-3">
                                      <DateDay value={record.startDate} />
                                    </td>
                                    <td className="px-4 py-3">{Number(record.paidDays || 0)}</td>
                                    <td className="px-4 py-3">{record.leaveMode || 'N/A'}</td>
                                    <td className="px-4 py-3">{getLeaveDisplayName(record)}</td>
                                    <td className="px-4 py-3">₹{paidDayAmount.toFixed(2)}</td>
                                    <td className="px-4 py-3">{record.reason || '—'}</td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-light-border dark:border-dark-border">
                      <table className="min-w-full text-sm">
                        <thead className="bg-light-bg/70 dark:bg-dark-bg/70 text-xs uppercase tracking-wide text-light-text/60 dark:text-dark-text/60">
                          <tr>
                            <th className="px-4 py-3 text-left font-semibold">Employee</th>
                            <th className="px-4 py-3 text-left font-semibold">Date & Day</th>
                            <th className="px-4 py-3 text-left font-semibold">Days</th>
                            <th className="px-4 py-3 text-left font-semibold">Rate / Day</th>
                            <th className="px-4 py-3 text-left font-semibold">Amount</th>
                            <th className="px-4 py-3 text-left font-semibold">Remarks</th>
                            <th className="px-4 py-3 text-left font-semibold">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {!paidLeaveDetails?.encashmentRecords?.length ? (
                            <tr>
                              <td
                                colSpan={7}
                                className="px-4 py-6 text-center text-light-text/60 dark:text-dark-text/60"
                              >
                                No leave encashment records for this period.
                              </td>
                            </tr>
                          ) : (
                            paidLeaveDetails.encashmentRecords.map(record => (
                              <tr
                                key={record._id}
                                className="border-t border-light-border/70 dark:border-dark-border/70"
                              >
                                <td className="px-4 py-3">
                                  <EmployeeDetails employee={paidLeaveDetails?.employee || {}} />
                                </td>
                                <td className="px-4 py-3">
                                  <DateDay value={record.transactionDate} />
                                </td>
                                <td className="px-4 py-3">
                                  {Number(record.breakdown?.encashmentDays || 0)}
                                </td>
                                <td className="px-4 py-3">
                                  ₹{Number(record.breakdown?.ratePerDay || 0).toFixed(2)}
                                </td>
                                <td className="px-4 py-3">
                                  ₹{Number(record.amount || 0).toFixed(2)}
                                </td>
                                <td className="px-4 py-3">{record.comment || '—'}</td>
                                <td className="px-4 py-3">
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => editExtraAllowance(record)}
                                      className="text-primary hover:underline"
                                    >
                                      Edit
                                    </button>
                                    {record.status === 'active' && (
                                      <button
                                        type="button"
                                        onClick={() => cancelPayrollRecord('extra', record)}
                                        className="text-danger hover:underline"
                                      >
                                        Cancel
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {settingsPanel === 'extras' && (
                  <div className="space-y-4">
                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Employee
                      </label>
                      <select
                        value={extraForm.employeeId}
                        onChange={e =>
                          setExtraForm(prev => ({ ...prev, employeeId: e.target.value }))
                        }
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      >
                        <option value="">Select employee</option>
                        {employees.map(employee => (
                          <option key={employee._id} value={employee._id}>
                            {employee.name}{' '}
                            {employee.employeeCode ? `(${employee.employeeCode})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Refer Extra as
                      </label>
                      <input
                        type="text"
                        value={extraForm.reference}
                        onChange={e =>
                          setExtraForm(prev => ({ ...prev, reference: e.target.value }))
                        }
                        placeholder="Bonus"
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Amount
                      </label>
                      <input
                        type="number"
                        step="1"
                        value={extraForm.amount}
                        onChange={e => setExtraForm(prev => ({ ...prev, amount: e.target.value }))}
                        placeholder="Enter Amount"
                        onFocus={e => e.target.select()}
                        onWheel={e => e.currentTarget.blur()}
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Transaction Date
                      </label>
                      <input
                        type="date"
                        value={extraForm.transactionDate}
                        onChange={e =>
                          setExtraForm(prev => ({ ...prev, transactionDate: e.target.value }))
                        }
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium text-light-text dark:text-dark-text">
                        Comment
                      </label>
                      <textarea
                        value={extraForm.comment}
                        onChange={e => setExtraForm(prev => ({ ...prev, comment: e.target.value }))}
                        rows={3}
                        className="mt-2 w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card"
                      />
                    </div>

                    <div className="rounded-2xl border border-light-border/70 dark:border-dark-border/70 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-base font-semibold">
                            {extraDetails?.employee?.name || 'Extras'}
                          </h3>
                          <p className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                            Extras
                          </p>
                          <p className="text-sm text-light-text/60 dark:text-dark-text/60">
                            {extraDetails?.employee?.employeeCode || 'N/A'}
                            {extraDetails?.employee?.email
                              ? ` · ${extraDetails.employee.email}`
                              : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs uppercase tracking-[0.12em] text-light-text/60 dark:text-dark-text/60">
                            Total Extras
                          </p>
                          <p className="text-lg font-semibold">
                            ₹{(extraDetails?.total || 0).toFixed(2)}
                          </p>
                          <p className="text-xs text-light-text/60 dark:text-dark-text/60">
                            {extraDetails?.count || 0} items
                          </p>
                        </div>
                      </div>

                      <div className="rounded-xl border border-info/20 bg-info/5 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-xs uppercase tracking-[0.12em] text-info/70">
                              Extras Source Summary
                            </p>
                            <p className="text-sm text-light-text/60 dark:text-dark-text/60">
                              Clear source-wise breakdown of the extras shown here. Leave encashment
                              is shown in Paid Leaves.
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs uppercase tracking-[0.12em] text-info/70">
                              Total Extras
                            </p>
                            <p className="text-lg font-semibold text-info">
                              ₹{(extraDetails?.total || 0).toFixed(2)}
                            </p>
                          </div>
                        </div>

                        {(() => {
                          const sourceSummary = getExtraSourceSummary(extraDetails?.records || []);
                          const manualTypes = Object.entries(sourceSummary.manual.byType || {});
                          const hasAnySources =
                            sourceSummary.sundayCompensation.count > 0 ||
                            sourceSummary.manual.count > 0;

                          if (!hasAnySources) {
                            return (
                              <div className="rounded-lg border border-dashed border-info/30 bg-white/50 dark:bg-dark-card/50 px-4 py-3 text-sm text-light-text/60 dark:text-dark-text/60">
                                No extra sources are linked to this month yet.
                              </div>
                            );
                          }

                          return (
                            <div className="space-y-3">
                              {sourceSummary.sundayCompensation.count > 0 ? (
                                <div className="rounded-lg border border-light-border/70 dark:border-dark-border/70 bg-white/70 dark:bg-dark-card/70 px-4 py-3 flex items-start justify-between gap-4">
                                  <div>
                                    <p className="text-sm font-semibold text-light-text dark:text-dark-text">
                                      Sunday Compensation
                                    </p>
                                    <p className="text-xs text-light-text/60 dark:text-dark-text/60">
                                      Auto-added for Sunday attendance with check-in and check-out.
                                    </p>
                                    <p className="text-xs text-light-text/60 dark:text-dark-text/60 mt-1">
                                      {getRecordMonthLabel(
                                        sourceSummary.sundayCompensation.records[0]
                                      )}
                                    </p>
                                    <p className="text-xs text-light-text/60 dark:text-dark-text/60 mt-1">
                                      {sourceSummary.sundayCompensation.count} record(s)
                                    </p>
                                  </div>
                                  <p className="text-lg font-semibold text-success">
                                    ₹{sourceSummary.sundayCompensation.amount.toFixed(2)}
                                  </p>
                                </div>
                              ) : null}

                              {sourceSummary.manual.count > 0 ? (
                                <div className="rounded-lg border border-light-border/70 dark:border-dark-border/70 bg-white/70 dark:bg-dark-card/70 px-4 py-3 space-y-2">
                                  <div className="flex items-start justify-between gap-4">
                                    <div>
                                      <p className="text-sm font-semibold text-light-text dark:text-dark-text">
                                        Manual Extras
                                      </p>
                                      <p className="text-xs text-light-text/60 dark:text-dark-text/60">
                                        Added manually by payroll/admin.
                                      </p>
                                      <p className="text-xs text-light-text/60 dark:text-dark-text/60 mt-1">
                                        {manualTypes.map(([label, item]) => (
                                          <span key={label} className="mr-3 inline-block">
                                            {label}: {getRecordMonthLabel(item.records[0])}
                                          </span>
                                        ))}
                                      </p>
                                    </div>
                                    <p className="text-lg font-semibold text-warning">
                                      ₹{sourceSummary.manual.amount.toFixed(2)}
                                    </p>
                                  </div>
                                  <div className="space-y-1 text-xs text-light-text/70 dark:text-dark-text/70">
                                    {manualTypes.map(([label, item]) => (
                                      <div
                                        key={label}
                                        className="flex items-center justify-between gap-3"
                                      >
                                        <span>{label}</span>
                                        <span>
                                          ₹{Number(item.amount || 0).toFixed(2)} · {item.count}{' '}
                                          item(s)
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })()}
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-light-border dark:border-dark-border">
                        <table className="min-w-full text-sm">
                          <thead className="bg-light-bg/70 dark:bg-dark-bg/70 text-xs uppercase tracking-wide text-light-text/60 dark:text-dark-text/60">
                            <tr>
                              <th className="px-4 py-3 text-left font-semibold">Employee</th>
                              <th className="px-4 py-3 text-left font-semibold">Date & Day</th>
                              <th className="px-4 py-3 text-left font-semibold">Type</th>
                              <th className="px-4 py-3 text-left font-semibold">Amount</th>
                              <th className="px-4 py-3 text-left font-semibold">Remarks</th>
                            </tr>
                          </thead>
                          <tbody>
                            {!extraDetails ? (
                              <tr>
                                <td
                                  colSpan={5}
                                  className="px-4 py-6 text-center text-light-text/60 dark:text-dark-text/60"
                                >
                                  Select an employee to view extras.
                                </td>
                              </tr>
                            ) : extraDetails.records.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={5}
                                  className="px-4 py-6 text-center text-light-text/60 dark:text-dark-text/60"
                                >
                                  No extras recorded for this period.
                                </td>
                              </tr>
                            ) : (
                              extraDetails.records.map(record => (
                                <tr
                                  key={record._id}
                                  className="border-t border-light-border/70 dark:border-dark-border/70"
                                >
                                  <td className="px-4 py-3">
                                    <EmployeeDetails employee={extraDetails?.employee || {}} />
                                  </td>
                                  <td className="px-4 py-3">
                                    <DateDay value={record.transactionDate} />
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex flex-col">
                                      <span>{getExtraSourceLabel(record)}</span>
                                      <span className="text-[11px] text-light-text/50 dark:text-dark-text/50">
                                        {getExtraSourcePeriodLabel(record)}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    ₹{Number(record.amount || 0).toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {record.reference === 'Compensation'
                                      ? `${record.comment || 'Sunday attendance'}`
                                      : record.comment || '—'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-end">
                {settingsPanel === 'loans' || settingsPanel === 'extras' ? (
                  <>
                    <button
                      onClick={() => setSettingsPanel(null)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-light-border dark:border-dark-border"
                    >
                      Close
                    </button>
                    <button
                      onClick={saveSettingsPanel}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-primary text-white"
                    >
                      Save Details
                    </button>
                  </>
                ) : settingsPanel === 'paidLeaves' ? (
                  <button
                    onClick={() => setSettingsPanel(null)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-light-border dark:border-dark-border"
                  >
                    Close
                  </button>
                ) : (
                  <button
                    onClick={saveSettingsPanel}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-primary text-white"
                  >
                    Save
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <PayrollDetails
        target={detailTarget}
        onUpdated={refreshPayrollData}
        onSelect={component => setDetailTarget(current => ({ ...current, component }))}
        onClose={() => setDetailTarget(null)}
      />
      <ToastContainer
        position="top-right"
        autoClose={2000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        toastClassName="bg-light-card dark:bg-dark-card text-light-text dark:text-dark-text ring-1 ring-light-border dark:ring-dark-border"
      />
    </div>
  );
};

const SalaryDashboardSkeleton = () => (
  <div className="min-h-screen px-4 py-4 sm:px-6 sm:py-6 lg:ml-16 bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text">
    <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
      <div className="rounded-2xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-6 space-y-4">
        <div className="h-5 w-32 rounded bg-light-bg dark:bg-dark-bg" />
        <div className="h-8 w-72 rounded bg-light-bg dark:bg-dark-bg" />
        <div className="h-4 w-96 max-w-full rounded bg-light-bg dark:bg-dark-bg" />
      </div>

      <div className="rounded-2xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-4 space-y-4">
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="h-10 rounded-lg bg-light-bg dark:bg-dark-bg" />
          <div className="h-10 rounded-lg bg-light-bg dark:bg-dark-bg" />
          <div className="h-10 rounded-lg bg-light-bg dark:bg-dark-bg" />
        </div>
        <div className="grid gap-3 lg:grid-cols-4">
          <div className="h-11 rounded-lg bg-light-bg dark:bg-dark-bg" />
          <div className="h-11 rounded-lg bg-light-bg dark:bg-dark-bg" />
          <div className="h-11 rounded-lg bg-light-bg dark:bg-dark-bg" />
          <div className="h-11 rounded-lg bg-light-bg dark:bg-dark-bg" />
        </div>
      </div>

      <div className="rounded-xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="admin-sticky-columns min-w-full text-sm">
            <thead className="bg-light-bg/70 dark:bg-dark-bg/70">
              <tr>
                {[...Array(16)].map((_, index) => (
                  <th key={index} className="px-4 py-3 text-left">
                    <div className="h-3 rounded bg-light-bg dark:bg-dark-bg" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...Array(7)].map((_, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="border-t border-light-border/70 dark:border-dark-border/70"
                >
                  {[...Array(16)].map((__, colIndex) => (
                    <td key={colIndex} className="px-4 py-4">
                      <div className="h-4 rounded bg-light-bg dark:bg-dark-bg" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
);

const PanelSkeleton = ({ showClose = false }) => (
  <div className="space-y-5 animate-pulse">
    <div className="flex items-center justify-between mb-6">
      <div className="space-y-3">
        <div className="h-3 w-32 rounded bg-light-card dark:bg-dark-card" />
        <div className="h-6 w-56 rounded bg-light-card dark:bg-dark-card" />
        <div className="h-4 w-40 rounded bg-light-card dark:bg-dark-card" />
      </div>
      {showClose ? <div className="h-9 w-9 rounded-full bg-light-card dark:bg-dark-card" /> : null}
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {['Overtime', 'Penalties', 'Loan', 'Extras'].map(label => (
        <div
          key={label}
          className="rounded-2xl border border-light-border/70 dark:border-dark-border/70 p-4 space-y-3 bg-light-card/40 dark:bg-dark-card/40"
        >
          <div className="h-3 w-20 rounded bg-light-card dark:bg-dark-card" />
          <div className="space-y-2">
            <div className="h-2.5 w-3/4 rounded bg-light-card dark:bg-dark-card" />
            <div className="h-10 rounded-lg bg-light-card dark:bg-dark-card" />
          </div>
          <div className="flex items-center justify-between">
            <div className="h-3 w-14 rounded bg-light-card dark:bg-dark-card" />
            <div className="h-3 w-10 rounded bg-light-card dark:bg-dark-card" />
          </div>
        </div>
      ))}
    </div>

    {[...Array(4)].map((_, index) => (
      <div
        key={index}
        className="rounded-2xl border border-light-border/70 dark:border-dark-border/70 p-4 space-y-3"
      >
        <div className="h-3 w-28 rounded bg-light-card dark:bg-dark-card" />
        {[...Array(4)].map((__, rowIndex) => (
          <div key={rowIndex} className="flex items-center justify-between gap-4">
            <div className="h-4 w-28 rounded bg-light-card dark:bg-dark-card" />
            <div className="h-4 w-20 rounded bg-light-card dark:bg-dark-card" />
          </div>
        ))}
      </div>
    ))}
  </div>
);

export default AdminSalaryManagement;
