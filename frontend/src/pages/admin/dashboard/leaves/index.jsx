import 'react-toastify/dist/ReactToastify.css';

import { format } from 'date-fns';
import {
  AlertCircle,
  Calendar,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit,
  Filter,
  Loader2,
  NotebookTabsIcon,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';

import DateDay from '../../../../components/dateDay';
import EmployeeDetails from '../../../../components/employeeDetails';
import Header from '../../../../components/pageHeader';
import useEnsureUrlDefaults from '../../../../hooks/useEnsureUrlDefaults';
import useUrlState from '../../../../hooks/useUrlState';

// eslint-disable-next-line sonarjs/cognitive-complexity
const AdminLeaveManagement = () => {
  useEnsureUrlDefaults({ tab: 'requests' });
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const [searchQuery] = useUrlState('search', '');
  const [statusFilter] = useUrlState('status', 'all', {
    validate: value => ['all', 'approved', 'pending', 'rejected'].includes(value),
  });
  const [sortOrder] = useUrlState('sort', 'newest', {
    validate: value => ['newest', 'oldest'].includes(value),
  });
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [currentLeave, setCurrentLeave] = useState(null);
  const [newStatus, setNewStatus] = useState('pending');
  const [newIsPaidLeave, setNewIsPaidLeave] = useState(false);
  const [useTemplateQuota, setUseTemplateQuota] = useState(false);
  const [templateQuota, setTemplateQuota] = useState(null);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState([]);
  const [templateQuotaLoading, setTemplateQuotaLoading] = useState(false);
  const [isSlideOverOpen, setIsSlideOverOpen] = useState(false);
  const [isDocumentPreviewOpen, setIsDocumentPreviewOpen] = useState(false);
  const [activeTab, setActiveTab] = useUrlState('tab', 'requests', {
    validate: value => ['requests', 'create'].includes(value),
  });
  const [isTemplatePanelOpen, setIsTemplatePanelOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [employeeAssignments, setEmployeeAssignments] = useState([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [leaveToDelete, setLeaveToDelete] = useState(null);
  // eslint-disable-next-line unused-imports/no-unused-vars
  const [hoveredRequest, setHoveredRequest] = useState(null);

  const [currentPage, setCurrentPage] = useUrlState('page', 1, {
    parse: Number,
    validate: value => Number.isInteger(value) && value > 0,
  });
  const [totalPages, setTotalPages] = useState(1);
  const [pageSize] = useUrlState('limit', 10, {
    parse: Number,
    validate: value => [5, 10, 25, 50].includes(value),
  });
  const [totalRequests, setTotalRequests] = useState(0);
  const [statusCounts, setStatusCounts] = useState({
    approved: 0,
    pending: 0,
    rejected: 0,
  });

  const [dateFilter] = useUrlState('dateFilter', 'all', {
    validate: value => ['all', 'today', 'week', 'month', 'custom'].includes(value),
  });
  const [startDate] = useUrlState('startDate', '');
  const [endDate] = useUrlState('endDate', '');
  const leaveRequestId = useRef(0);
  const updateFilter = (key, value, fallback = '') =>
    setSearchParams(
      previous => {
        const next = new URLSearchParams(previous);
        if (value === fallback || value === '') next.delete(key);
        else next.set(key, String(value));
        next.delete('page');
        if (key === 'dateFilter' && value !== 'custom') {
          next.delete('startDate');
          next.delete('endDate');
        }
        return next;
      },
      { replace: key === 'search' }
    );
  const [isAdvancedFilterOpen, setIsAdvancedFilterOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [expandedRequestId, setExpandedRequestId] = useState(null);
  const [isCreateRequestOpen, setIsCreateRequestOpen] = useState(false);
  const [creatingRequest, setCreatingRequest] = useState(false);
  const [requestForm, setRequestForm] = useState({
    employeeEmail: '',
    startDate: '',
    endDate: '',
    reason: '',
    leaveCategory: 'other',
  });
  const [requestEmployees, setRequestEmployees] = useState([]);
  const [requestEmployeeSearch, setRequestEmployeeSearch] = useState('');
  const [requestEmployeesLoading, setRequestEmployeesLoading] = useState(false);
  const [requestEmployeesError, setRequestEmployeesError] = useState('');

  const BASE_URL = import.meta.env.VITE_BACKEND_URL;

  useEffect(() => {
    if (!isCreateRequestOpen) return undefined;
    const controller = new window.AbortController();
    const loadEmployees = async () => {
      setRequestEmployeesLoading(true);
      setRequestEmployeesError('');
      try {
        const all = [];
        for (let page = 1, totalPages = 1; page <= totalPages; page += 1) {
          const response = await fetch(
            `${BASE_URL}/employee/all?status=active&page=${page}&limit=200`,
            {
              headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
              signal: controller.signal,
            }
          );
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.message || 'Could not load employees.');
          all.push(...(result.employees || []));
          totalPages = Math.max(1, Number(result.pagination?.totalPages || 1));
        }
        if (!controller.signal.aborted) setRequestEmployees(all);
      } catch (error) {
        if (!controller.signal.aborted) setRequestEmployeesError(error.message);
      } finally {
        if (!controller.signal.aborted) setRequestEmployeesLoading(false);
      }
    };
    loadEmployees();
    return () => controller.abort();
  }, [BASE_URL, isCreateRequestOpen]);

  const matchingRequestEmployees = requestEmployees.filter(employee =>
    [employee.name, employee.email, employee.employeeCode].some(value =>
      String(value || '')
        .toLowerCase()
        .includes(requestEmployeeSearch.trim().toLowerCase())
    )
  );

  const fetchEmployeeTemplateQuota = async (employeeId, templateId = null) => {
    if (!employeeId) return;

    setTemplateQuotaLoading(true);
    try {
      const url = templateId
        ? `${BASE_URL}/leave-templates/employee-template/${employeeId}?templateId=${templateId}`
        : `${BASE_URL}/leave-templates/employee-template/${employeeId}`;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setTemplateQuota(null);
        return;
      }

      if (data.templates) {
        setTemplateQuota({
          templates: data.templates,
        });
      } else {
        setTemplateQuota({
          template: data.template,
          balance: data.balance,
        });
      }
    } catch {
      setTemplateQuota(null);
    } finally {
      setTemplateQuotaLoading(false);
    }
  };

  const fetchLeaves = async (page = currentPage) => {
    const requestId = ++leaveRequestId.current;
    setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        page,
        limit: pageSize,
        sortOrder: sortOrder === 'newest' ? 'desc' : 'asc',
      });

      if (statusFilter !== 'all') queryParams.append('status', statusFilter);
      if (searchQuery) queryParams.append('search', searchQuery);
      if (dateFilter === 'custom' && startDate && endDate) {
        queryParams.append('startDate', startDate);
        queryParams.append('endDate', endDate);
      } else if (dateFilter !== 'all') {
        queryParams.append('dateFilter', dateFilter);
      }

      const response = await fetch(`${BASE_URL}/leaves?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });

      if (!response.ok) throw new Error('Failed to fetch leave requests.');

      const data = await response.json();
      if (requestId !== leaveRequestId.current) return;
      setLeaveRequests(data.leaves || []);
      setTotalPages(data.totalPages || 1);
      setTotalRequests(data.totalLeaves || 0);
      setStatusCounts({
        approved: data.statusCounts?.approved || 0,
        pending: data.statusCounts?.pending || 0,
        rejected: data.statusCounts?.rejected || 0,
      });
      if (page !== currentPage) setCurrentPage(page);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch leave requests.');
    } finally {
      if (requestId === leaveRequestId.current) setLoading(false);
      setIsRefreshing(false);
    }
  };

  const deleteLeaveRequest = async () => {
    if (!leaveToDelete) return;
    try {
      const response = await fetch(`${BASE_URL}/leaves/delete/${leaveToDelete._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });

      if (!response.ok) throw new Error('Failed to delete leave request.');

      fetchLeaves();
      toast.success('Leave request deleted successfully.');
      setDeleteConfirmOpen(false);
      setLeaveToDelete(null);
    } catch (error) {
      toast.error(error.message || 'Failed to delete leave request.');
    }
  };

  const updateLeaveStatus = async () => {
    if (!currentLeave) return;
    try {
      const response = await fetch(`${BASE_URL}/leaves/update/${currentLeave._id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status: newStatus,
          isPaidLeave: newStatus === 'approved' ? newIsPaidLeave : false,
          useTemplateQuota: newStatus === 'approved' ? useTemplateQuota : false,
          templateIds: useTemplateQuota ? selectedTemplateIds : undefined,
        }),
      });

      if (!response.ok) throw new Error('Failed to update leave status.');

      const { message } = await response.json();
      toast.success(message || 'Leave status updated successfully.');
      fetchLeaves();
      setIsSlideOverOpen(false);
    } catch (error) {
      toast.error(error.message || 'Failed to update leave status.');
    }
  };

  const getStatusStyles = status => {
    switch (status.toLowerCase()) {
      case 'approved':
        return 'bg-success/10 text-success border border-success/20';
      case 'rejected':
        return 'bg-danger/10 text-danger border border-danger/20';
      default:
        return 'bg-warning/10 text-warning border border-warning/20';
    }
  };

  const getStatusIcon = status => {
    switch (status.toLowerCase()) {
      case 'approved':
        return <Check className="w-4 h-4" />;
      case 'rejected':
        return <X className="w-4 h-4" />;
      default:
        return <Clock className="w-4 h-4" />;
    }
  };

  const handleSearch = e => {
    e.preventDefault();
    if (currentPage === 1) fetchLeaves(1);
    else setCurrentPage(1);
  };

  const refreshData = () => {
    setIsRefreshing(true);
    fetchLeaves();
  };

  const submitAdminRequest = async event => {
    event.preventDefault();
    if (!requestEmployees.some(employee => employee.email === requestForm.employeeEmail)) {
      toast.error('Select an active employee from the list.');
      return;
    }
    setCreatingRequest(true);
    try {
      const response = await fetch(`${BASE_URL}/leaves/create`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...requestForm, leaveMode: 'special' }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not create leave request.');
      toast.success(result.message || 'Leave request created.');
      setIsCreateRequestOpen(false);
      setRequestForm({
        employeeEmail: '',
        startDate: '',
        endDate: '',
        reason: '',
        leaveCategory: 'other',
      });
      setRequestEmployeeSearch('');
      await fetchLeaves(1);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setCreatingRequest(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => fetchLeaves(currentPage), searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, searchQuery, statusFilter, sortOrder, pageSize, dateFilter, startDate, endDate]);

  useEffect(() => {
    if (activeTab === 'create') {
      fetchTemplates();
      fetchEmployeeAssignments();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  useEffect(() => {
    if (!isSlideOverOpen || !currentLeave?.employee?._id) {
      setTemplateQuota(null);
      setSelectedTemplateIds([]);
      return;
    }

    setUseTemplateQuota(false);
    const reqTemplateId = currentLeave.template?._id || currentLeave.template;
    setSelectedTemplateIds(reqTemplateId ? [reqTemplateId] : []);

    fetchEmployeeTemplateQuota(currentLeave.employee._id, reqTemplateId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSlideOverOpen, currentLeave]);

  const formatDate = dateString => {
    if (!dateString) return '—';
    try {
      const date = new Date(dateString);
      if (Number.isNaN(date.getTime())) return '—';
      return format(date, 'dd/MM/yyyy');
    } catch (error) {
      console.error('Error formatting date:', error);
      return '—';
    }
  };

  const tabs = [
    { id: 'requests', label: 'Leave Requests' },
    { id: 'create', label: 'Create/ View Leaves' },
  ];

  const fetchTemplates = async () => {
    setTemplatesLoading(true);
    try {
      const response = await fetch(`${BASE_URL}/leave-templates/templates`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });

      if (!response.ok) throw new Error('Failed to fetch leave templates.');

      const data = await response.json();
      setTemplates(data.templates || []);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch leave templates.');
    } finally {
      setTemplatesLoading(false);
    }
  };

  const fetchEmployeeAssignments = async () => {
    setAssignmentsLoading(true);
    try {
      const response = await fetch(`${BASE_URL}/leave-templates/employees`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });

      if (!response.ok) throw new Error('Failed to fetch employee leave assignments.');

      const data = await response.json();
      setEmployeeAssignments(data.employees || []);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch employee leave assignments.');
    } finally {
      setAssignmentsLoading(false);
    }
  };

  const deleteTemplate = async templateId => {
    try {
      const response = await fetch(`${BASE_URL}/leave-templates/templates/${templateId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });

      if (!response.ok) throw new Error('Failed to delete leave template.');

      await fetchTemplates();
      toast.success('Leave template deleted successfully.');
    } catch (error) {
      toast.error(error.message || 'Failed to delete leave template.');
    }
  };

  const createTemplate = async payload => {
    try {
      const response = await fetch(`${BASE_URL}/leave-templates/templates`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to create leave template.');
      }

      await fetchTemplates();
      toast.success(data.message || 'Leave template created successfully.');
      return true;
    } catch (error) {
      toast.error(error.message || 'Failed to create leave template.');
      return false;
    }
  };

  const updateTemplate = async (templateId, payload) => {
    try {
      const response = await fetch(`${BASE_URL}/leave-templates/templates/${templateId}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to update leave template.');
      }

      await fetchTemplates();
      toast.success(data.message || 'Leave template updated successfully.');
      return true;
    } catch (error) {
      toast.error(error.message || 'Failed to update leave template.');
      return false;
    }
  };

  const renderRequestsSection = () => (
    <>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6 mt-4">
        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-light-text dark:text-dark-text opacity-70 text-sm">
                Total Requests
              </p>
              <h3 className="text-2xl font-semibold mt-1 text-light-text dark:text-dark-text">
                {totalRequests}
              </h3>
            </div>
            <div className="p-2 bg-primary/10 rounded-lg">
              <NotebookTabsIcon className="w-5 h-5 text-primary" />
            </div>
          </div>
        </div>
        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-light-text dark:text-dark-text opacity-70 text-sm">Approved</p>
              <h3 className="text-2xl font-semibold mt-1 text-light-text dark:text-dark-text">
                {statusCounts.approved}
              </h3>
            </div>
            <div className="p-2 bg-success/10 rounded-lg">
              <Check className="w-5 h-5 text-success" />
            </div>
          </div>
        </div>
        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-light-text dark:text-dark-text opacity-70 text-sm">Pending</p>
              <h3 className="text-2xl font-semibold mt-1 text-light-text dark:text-dark-text">
                {statusCounts.pending}
              </h3>
            </div>
            <div className="p-2 bg-warning/10 rounded-lg">
              <Clock className="w-5 h-5 text-warning" />
            </div>
          </div>
        </div>
        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-light-text dark:text-dark-text opacity-70 text-sm">Rejected</p>
              <h3 className="text-2xl font-semibold mt-1 text-light-text dark:text-dark-text">
                {statusCounts.rejected}
              </h3>
            </div>
            <div className="p-2 bg-danger/10 rounded-lg">
              <X className="w-5 h-5 text-danger" />
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center h-64 gap-4">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
          <p className="text-light-text dark:text-dark-text opacity-70">
            Loading leave requests...
          </p>
        </div>
      ) : leaveRequests.length > 0 ? (
        <>
          <div className="grid gap-2 mb-6">
            {leaveRequests.map(request => (
              <div
                key={request._id}
                className="rounded-lg border border-light-border bg-light-card p-4 text-light-text transition-colors hover:border-primary/40 dark:border-dark-border dark:bg-dark-card dark:text-dark-text"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <User className="h-4 w-4 shrink-0 text-primary" />
                      <span className="break-all">{request.employeeEmail}</span>
                    </p>
                    <p className="mt-0.5 pl-6 text-xs text-light-text/60 dark:text-dark-text/60">
                      Requested {formatDate(request.createdAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <div
                      className={`mr-2 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${getStatusStyles(request.status)}`}
                    >
                      {getStatusIcon(request.status)}
                      {request.status}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Review leave request from ${request.employeeEmail}`}
                        onClick={() => {
                          setCurrentLeave(request);
                          setNewStatus(request.status);
                          setUseTemplateQuota(false);
                          setIsSlideOverOpen(true);
                        }}
                        className="p-2 hover:bg-light-bg dark:hover:bg-dark-bg rounded-lg transition-colors group-hover:text-primary"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete leave request from ${request.employeeEmail}`}
                        onClick={() => {
                          setLeaveToDelete(request);
                          setDeleteConfirmOpen(true);
                        }}
                        className="p-2 hover:bg-light-bg dark:hover:bg-dark-bg rounded-lg transition-colors group-hover:text-danger"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
                <p
                  className={`mt-2 text-sm leading-5 ${expandedRequestId === request._id ? '' : 'line-clamp-2'}`}
                >
                  {request.reason}
                </p>
                {String(request.reason || '').length > 60 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRequestId(current =>
                        current === request._id ? null : request._id
                      )
                    }
                    className="mt-1 text-xs font-medium text-primary hover:underline"
                  >
                    {expandedRequestId === request._id ? 'Show less' : 'Read full reason'}
                  </button>
                ) : null}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-light-text/70 dark:text-dark-text/70">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatDate(request.startDate)} – {formatDate(request.endDate)}
                  </span>
                  {request.templateName ? (
                    <span>
                      Template: {request.templateName}
                      {Array.isArray(request.additionalTemplates) &&
                        request.additionalTemplates.map(t => `, ${t.templateName}`)}
                    </span>
                  ) : null}
                  {request.leaveCategory ? (
                    <span className="capitalize">
                      {request.leaveCategory === 'special_other'
                        ? 'Other'
                        : request.leaveCategory.replaceAll('_', ' ')}
                    </span>
                  ) : null}
                  {request.documentName ? <span>Document attached</span> : null}
                  {request.isPaidLeave ? (
                    <span className="font-medium text-success">Paid leave</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col md:flex-row items-center justify-between gap-4 py-4 border-t border-light-border dark:border-dark-border">
            <div className="text-sm text-light-text dark:text-dark-text opacity-70">
              Showing{' '}
              <span className="font-medium text-light-text dark:text-dark-text">
                {(currentPage - 1) * pageSize + 1}
              </span>{' '}
              to{' '}
              <span className="font-medium text-light-text dark:text-dark-text">
                {Math.min(currentPage * pageSize, totalRequests)}
              </span>{' '}
              of{' '}
              <span className="font-medium text-light-text dark:text-dark-text">
                {totalRequests}
              </span>{' '}
              results
            </div>

            <div className="flex items-center gap-2">
              <div className="mr-4">
                <select
                  value={pageSize}
                  onChange={e => {
                    updateFilter('limit', Number(e.target.value), 10);
                  }}
                  className="px-2 py-1 bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg text-sm focus:ring-2 focus:ring-primary transition-all appearance-none text-light-text dark:text-dark-text"
                >
                  <option value="5">5 per page</option>
                  <option value="10">10 per page</option>
                  <option value="25">25 per page</option>
                  <option value="50">50 per page</option>
                </select>
              </div>

              <button
                onClick={() => setCurrentPage(currentPage - 1)}
                disabled={currentPage === 1}
                className={`p-2 rounded-md ${currentPage === 1 ? 'text-light-text dark:text-dark-text opacity-30 cursor-not-allowed' : 'text-light-text dark:text-dark-text opacity-70 hover:bg-light-bg dark:hover:bg-dark-bg hover:text-primary'}`}
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNumber;
                if (totalPages <= 5) {
                  pageNumber = i + 1;
                } else if (currentPage <= 3) {
                  pageNumber = i + 1;
                } else if (currentPage >= totalPages - 2) {
                  pageNumber = totalPages - 4 + i;
                } else {
                  pageNumber = currentPage - 2 + i;
                }

                return (
                  <button
                    key={pageNumber}
                    className={`w-8 h-8 flex items-center justify-center rounded-md ${currentPage === pageNumber ? 'bg-primary text-white' : 'text-light-text dark:text-dark-text opacity-70 hover:bg-light-bg dark:hover:bg-dark-bg hover:text-primary'}`}
                    onClick={() => setCurrentPage(pageNumber)}
                  >
                    {pageNumber}
                  </button>
                );
              })}

              <button
                onClick={() => setCurrentPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                className={`p-2 rounded-md ${currentPage === totalPages ? 'text-light-text dark:text-dark-text opacity-30 cursor-not-allowed' : 'text-light-text dark:text-dark-text opacity-70 hover:bg-light-bg dark:hover:bg-dark-bg hover:text-primary'}`}
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center justify-center h-64 text-light-text dark:text-dark-text opacity-70">
          <AlertCircle className="w-12 h-12 mb-4 opacity-50" />
          <p className="text-lg font-medium">No leave requests found</p>
          <p className="text-sm mt-1">Try adjusting your search or filters</p>
        </div>
      )}
    </>
  );

  const renderCreateSection = () => (
    <div className="space-y-6">
      <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-card">
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-b border-light-border dark:border-dark-border">
          <button
            type="button"
            onClick={() => navigate('/admin/dashboard/leaves/assign')}
            className="px-4 py-2 rounded-lg border border-light-border dark:border-dark-border text-sm font-medium text-light-text dark:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
          >
            Assign Leaves
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTemplate(null);
              setIsTemplatePanelOpen(true);
            }}
            className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary-dark transition-colors"
          >
            Create New Leave
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-sky-50 dark:bg-dark-bg/70 text-xs uppercase tracking-wide text-light-text/70 dark:text-dark-text/60">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Leave Name</th>
                <th className="px-4 py-3 text-left font-semibold">Effective Date & Day</th>
                <th className="px-4 py-3 text-left font-semibold">Auto Allocation</th>
                <th className="px-4 py-3 text-left font-semibold">Carry Forward</th>
                <th className="px-4 py-3 text-left font-semibold">Leave Encashment</th>
                <th className="px-4 py-3 text-left font-semibold">Created On — Date & Day</th>
                <th className="px-4 py-3 text-left font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {templatesLoading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-6 text-center text-sm text-light-text/70 dark:text-dark-text/70"
                  >
                    Loading templates...
                  </td>
                </tr>
              ) : templates.length > 0 ? (
                templates.map(template => (
                  <tr key={template._id} className="text-light-text dark:text-dark-text">
                    <td className="px-4 py-3 font-medium">
                      <span>{template.name}</span>
                      {template.policyType && template.policyType !== 'custom' && (
                        <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-primary">
                          {template.policyType.replaceAll('_', ' ')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <DateDay value={template.effectiveDate || template.createdAt} />
                    </td>
                    <td className="px-4 py-3">
                      {template.autoAllocationPeriod === 'yearly'
                        ? `Every Calendar Year ${template.autoAllocationCount || 0}`
                        : `Every Month ${template.autoAllocationCount || 0}`}
                    </td>
                    <td className="px-4 py-3">
                      {template.carryForwardPeriod === 'yearly'
                        ? `End Of Every Calendar Year ${template.carryForwardCount || 0}`
                        : `End Of Every Month ${template.carryForwardCount || 0}`}
                    </td>
                    <td className="px-4 py-3">
                      {template.encashmentAllowed ? 'Allowed' : 'Not Allowed'}
                    </td>
                    <td className="px-4 py-3">
                      <DateDay value={template.createdAt} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTemplate(template);
                            setIsTemplatePanelOpen(true);
                          }}
                          className="p-2 rounded-lg border border-light-border dark:border-dark-border hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTemplate(template._id)}
                          className="p-2 rounded-lg border border-light-border dark:border-dark-border hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-6 text-center text-sm text-light-text/70 dark:text-dark-text/70"
                  >
                    No leave templates found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Allotted Template Leaves Table */}
      <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-card mt-6">
        <div className="flex items-center justify-between px-6 py-4 border-b border-light-border dark:border-dark-border">
          <h3 className="font-semibold text-base text-light-text dark:text-dark-text">
            Allotted Template Leaves
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-sky-50 dark:bg-dark-bg/70 text-xs uppercase tracking-wide text-light-text/70 dark:text-dark-text/60">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Employee</th>
                <th className="px-4 py-3 text-left font-semibold">Allotted Templates</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {assignmentsLoading ? (
                <tr>
                  <td
                    colSpan={2}
                    className="px-4 py-6 text-center text-sm text-light-text/70 dark:text-dark-text/70"
                  >
                    Loading allotments...
                  </td>
                </tr>
              ) : employeeAssignments.length > 0 ? (
                employeeAssignments.map(emp => (
                  <tr key={emp._id} className="text-light-text dark:text-dark-text">
                    <td className="px-4 py-3">
                      <EmployeeDetails employee={emp} />
                    </td>
                    <td className="px-4 py-3">
                      {Array.isArray(emp.templates) && emp.templates.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {emp.templates.map(t => (
                            <span
                              key={t._id}
                              className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20"
                            >
                              {t.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-light-text/40 dark:text-dark-text/45 text-xs">—</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={2}
                    className="px-4 py-6 text-center text-sm text-light-text/70 dark:text-dark-text/70"
                  >
                    No employee assignments found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <LeaveTemplatePanel
        isOpen={isTemplatePanelOpen}
        onClose={() => setIsTemplatePanelOpen(false)}
        onCreate={createTemplate}
        onUpdate={updateTemplate}
        initialData={editingTemplate}
      />
    </div>
  );

  return (
    <div className="min-h-screen px-4 py-4 sm:px-6 sm:py-6 lg:ml-16 bg-light-bg dark:bg-dark-bg transition-colors duration-300">
      <div className="max-w-7xl mx-auto">
        <Header
          title="Leave Management"
          icon={<NotebookTabsIcon className="w-8 h-8 text-primary" />}
          description="Manage employee leave requests and update their statuses."
        />

        <div className="rounded-2xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-4 mb-4 mt-4">
          <div className="flex flex-wrap items-center gap-3">
            {tabs.map(tabItem => {
              const isActive = activeTab === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setActiveTab(tabItem.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-primary text-white border-primary'
                      : 'border-light-border dark:border-dark-border bg-white/90 dark:bg-dark-card text-light-text dark:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg'
                  }`}
                >
                  <span>{tabItem.label}</span>
                </button>
              );
            })}
            {activeTab === 'requests' ? (
              <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
                <form onSubmit={handleSearch} className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-light-text/50 dark:text-dark-text/50" />
                  <input
                    type="search"
                    placeholder="Search by email or reason..."
                    value={searchQuery}
                    onChange={event => updateFilter('search', event.target.value)}
                    className="w-64 rounded-lg border border-light-border bg-light-bg py-2 pl-10 pr-3 text-sm dark:border-dark-border dark:bg-dark-bg"
                  />
                </form>
                <button
                  type="button"
                  onClick={refreshData}
                  aria-label="Refresh requests"
                  className="rounded-lg border border-light-border p-2 dark:border-dark-border"
                >
                  <RefreshCw className={`h-5 w-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsAdvancedFilterOpen(!isAdvancedFilterOpen)}
                  aria-label="Filters"
                  className="rounded-lg border border-light-border p-2 dark:border-dark-border"
                >
                  <SlidersHorizontal className="h-5 w-5" />
                </button>
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setIsCreateRequestOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Create leave request
            </button>
          </div>
        </div>

        {activeTab === 'requests' && (
          <>
            {isAdvancedFilterOpen && (
              <div className="bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg p-4 my-4 transition-all">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm text-light-text dark:text-dark-text opacity-70 mb-2">
                      Status Filter
                    </label>
                    <div className="relative">
                      <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-light-text dark:text-dark-text opacity-50 w-4 h-4" />
                      <select
                        value={statusFilter}
                        onChange={e => updateFilter('status', e.target.value, 'all')}
                        className="pl-10 pr-8 py-2 bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg text-sm focus:ring-2 focus:ring-primary transition-all appearance-none w-full text-light-text dark:text-dark-text"
                      >
                        <option value="all">All Status</option>
                        <option value="approved">Approved</option>
                        <option value="pending">Pending</option>
                        <option value="rejected">Rejected</option>
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-light-text dark:text-dark-text opacity-50 w-4 h-4 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm text-light-text dark:text-dark-text opacity-70 mb-2">
                      Sort Order
                    </label>
                    <div className="relative">
                      <Clock className="absolute left-3 top-1/2 -translate-y-1/2 text-light-text dark:text-dark-text opacity-50 w-4 h-4" />
                      <select
                        value={sortOrder}
                        onChange={e => updateFilter('sort', e.target.value, 'newest')}
                        className="pl-10 pr-8 py-2 bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg text-sm focus:ring-2 focus:ring-primary transition-all appearance-none w-full text-light-text dark:text-dark-text"
                      >
                        <option value="newest">Newest First</option>
                        <option value="oldest">Oldest First</option>
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-light-text dark:text-dark-text opacity-50 w-4 h-4 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm text-light-text dark:text-dark-text opacity-70 mb-2">
                      Date Range
                    </label>
                    <div className="relative">
                      <CalendarRange className="absolute left-3 top-1/2 -translate-y-1/2 text-light-text dark:text-dark-text opacity-50 w-4 h-4" />
                      <select
                        value={dateFilter}
                        onChange={e => {
                          const value = e.target.value;
                          updateFilter('dateFilter', value, 'all');
                        }}
                        className="pl-10 pr-8 py-2 bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg text-sm focus:ring-2 focus:ring-primary transition-all appearance-none w-full text-light-text dark:text-dark-text"
                      >
                        <option value="all">All Time</option>
                        <option value="today">Today</option>
                        <option value="week">This Week</option>
                        <option value="month">This Month</option>
                        <option value="custom">Custom Range</option>
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-light-text dark:text-dark-text opacity-50 w-4 h-4 pointer-events-none" />
                    </div>
                  </div>

                  {dateFilter === 'custom' && (
                    <>
                      <div>
                        <label className="block text-sm text-light-text dark:text-dark-text opacity-70 mb-2">
                          Start Date
                        </label>
                        <input
                          type="date"
                          value={startDate}
                          onChange={e => updateFilter('startDate', e.target.value)}
                          className="w-full px-4 py-2 bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg text-sm focus:ring-2 focus:ring-primary transition-all text-light-text dark:text-dark-text"
                        />
                      </div>
                      <div>
                        <label className="block text-sm text-light-text dark:text-dark-text opacity-70 mb-2">
                          End Date
                        </label>
                        <input
                          type="date"
                          value={endDate}
                          onChange={e => updateFilter('endDate', e.target.value)}
                          className="w-full px-4 py-2 bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg text-sm focus:ring-2 focus:ring-primary transition-all text-light-text dark:text-dark-text"
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          onClick={() => fetchLeaves(1)}
                          className="px-4 py-2 bg-primary hover:bg-primary-dark rounded-lg transition-all text-white font-medium text-sm flex items-center gap-2"
                        >
                          <Filter className="w-4 h-4" />
                          Apply Filter
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'requests' ? renderRequestsSection() : renderCreateSection()}
      </div>

      {isCreateRequestOpen ? (
        <div className="admin-overlay fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 sm:p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-leave-title"
            className="flex max-h-[94vh] min-h-[82vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-light-border bg-light-card text-light-text shadow-2xl dark:border-dark-border dark:bg-dark-card dark:text-dark-text"
          >
            <div className="flex-1 overflow-y-auto p-5 sm:p-7">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 id="create-leave-title" className="text-lg font-semibold">
                  Create leave request
                </h2>
                <button
                  type="button"
                  onClick={() => setIsCreateRequestOpen(false)}
                  aria-label="Close"
                  className="rounded-lg p-2 hover:bg-light-bg dark:hover:bg-dark-bg"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="mb-4 text-sm text-light-text/70 dark:text-dark-text/70">
                Create a pending request for an active employee. Review and approve it from Leave
                Requests.
              </p>
              <form id="create-leave-form" onSubmit={submitAdminRequest} className="space-y-5">
                <div>
                  <label htmlFor="leave-employee-search" className="block text-sm font-medium">
                    Employee
                  </label>
                  <input
                    id="leave-employee-search"
                    type="search"
                    value={requestEmployeeSearch}
                    onChange={event => setRequestEmployeeSearch(event.target.value)}
                    placeholder="Search name, email, or employee code"
                    className="mt-1 min-h-11 w-full rounded-lg border border-light-border bg-light-bg px-3 dark:border-dark-border dark:bg-dark-bg"
                  />
                  {requestForm.employeeEmail ? (
                    <p className="mt-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">
                      Selected:{' '}
                      {requestEmployees.find(
                        employee => employee.email === requestForm.employeeEmail
                      )?.name || requestForm.employeeEmail}{' '}
                      · {requestForm.employeeEmail}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-light-text/70 dark:text-dark-text/70">
                      Select an employee from the list.
                    </p>
                  )}
                  <div
                    role="listbox"
                    aria-label="Active employees"
                    className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-light-border dark:border-dark-border"
                  >
                    {requestEmployeesLoading ? (
                      <p className="p-3 text-sm">Loading employees…</p>
                    ) : null}
                    {requestEmployeesError ? (
                      <p role="alert" className="p-3 text-sm text-danger">
                        {requestEmployeesError}
                      </p>
                    ) : null}
                    {!requestEmployeesLoading &&
                    !requestEmployeesError &&
                    matchingRequestEmployees.length === 0 ? (
                      <p className="p-3 text-sm">No active employees match this search.</p>
                    ) : null}
                    {!requestEmployeesLoading &&
                      !requestEmployeesError &&
                      matchingRequestEmployees.map(employee => (
                        <button
                          key={employee._id}
                          type="button"
                          role="option"
                          aria-selected={requestForm.employeeEmail === employee.email}
                          onClick={() =>
                            setRequestForm(previous => ({
                              ...previous,
                              employeeEmail: employee.email,
                            }))
                          }
                          className={`flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-light-border px-3 py-2 text-left text-sm last:border-b-0 hover:bg-primary/10 dark:border-dark-border ${requestForm.employeeEmail === employee.email ? 'bg-primary/10 text-primary' : ''}`}
                        >
                          <span className="font-medium">{employee.name || 'Unnamed employee'}</span>
                          <span className="break-all text-xs opacity-75">{employee.email}</span>
                          <span className="text-xs opacity-75">
                            {employee.employeeCode || 'No code'}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
                <label className="block text-sm font-medium">
                  Leave type
                  <select
                    required
                    value={requestForm.leaveCategory}
                    onChange={event =>
                      setRequestForm(previous => ({
                        ...previous,
                        leaveCategory: event.target.value,
                      }))
                    }
                    className="mt-1 min-h-11 w-full rounded-lg border border-light-border bg-light-bg px-3 dark:border-dark-border dark:bg-dark-bg"
                  >
                    <option value="other">Other</option>
                    <option value="casual_leave">Casual leave</option>
                    <option value="paid_leave">Paid leave</option>
                    <option value="sick_leave">Sick leave</option>
                    <option value="medical_leave">Medical leave</option>
                    <option value="emergency_leave">Emergency leave</option>
                    <option value="bed_rest">Bed rest</option>
                    <option value="maternity_leave">Maternity leave</option>
                    <option value="paternity_leave">Paternity leave</option>
                  </select>
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-medium">
                    Start date
                    <input
                      type="date"
                      required
                      value={requestForm.startDate}
                      onChange={event =>
                        setRequestForm(previous => ({ ...previous, startDate: event.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-light-border bg-light-bg p-2 dark:border-dark-border dark:bg-dark-bg"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    End date
                    <input
                      type="date"
                      required
                      min={requestForm.startDate}
                      value={requestForm.endDate}
                      onChange={event =>
                        setRequestForm(previous => ({ ...previous, endDate: event.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-light-border bg-light-bg p-2 dark:border-dark-border dark:bg-dark-bg"
                    />
                  </label>
                </div>
                <label className="block text-sm font-medium">
                  Reason
                  <textarea
                    required
                    rows={5}
                    value={requestForm.reason}
                    onChange={event =>
                      setRequestForm(previous => ({ ...previous, reason: event.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-light-border bg-light-bg p-2 dark:border-dark-border dark:bg-dark-bg"
                  />
                </label>
              </form>
            </div>
            <div className="flex justify-end gap-2 border-t border-light-border p-4 dark:border-dark-border sm:px-7">
              <button
                type="button"
                onClick={() => setIsCreateRequestOpen(false)}
                className="min-h-11 rounded-lg border border-light-border px-4 py-2 dark:border-dark-border"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-leave-form"
                disabled={creatingRequest || !requestForm.employeeEmail || requestEmployeesLoading}
                className="min-h-11 rounded-lg bg-primary px-4 py-2 font-medium text-white disabled:opacity-50"
              >
                {creatingRequest ? 'Creating…' : 'Create request'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isSlideOverOpen && currentLeave && (
        <div className="admin-overlay fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-light-card dark:bg-dark-card rounded-xl shadow-2xl border border-light-border dark:border-dark-border max-w-md w-full flex flex-col max-h-[90vh]">
            <div className="flex items-center gap-3 p-6 border-b border-light-border dark:border-dark-border shrink-0">
              <div className="p-2 bg-primary/10 rounded-lg">
                <Edit className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-light-text dark:text-dark-text">
                  Update Leave Status
                </h3>
                <p className="text-sm text-light-text dark:text-dark-text opacity-70">
                  Change the status of this leave request
                </p>
              </div>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="bg-light-bg dark:bg-dark-bg p-4 rounded-lg">
                <div className="flex items-center gap-2 text-sm text-light-text dark:text-dark-text">
                  <User className="w-4 h-4" />
                  <span>{currentLeave.employeeEmail}</span>
                </div>
                <p className="mt-2 text-sm text-light-text dark:text-dark-text">
                  {currentLeave.reason}
                </p>
                {currentLeave.leaveCategory && (
                  <p className="mt-2 text-sm text-light-text dark:text-dark-text opacity-70">
                    Category: {currentLeave.leaveCategory.replaceAll('_', ' ')}
                  </p>
                )}
                {currentLeave.documentName && (
                  <div className="mt-3 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-3 text-sm text-light-text dark:text-dark-text">
                    <p className="font-medium">Supporting document</p>
                    <p className="opacity-70 mt-1">{currentLeave.documentName}</p>
                    {currentLeave.documentData?.startsWith('data:') ? (
                      <button
                        type="button"
                        onClick={() => setIsDocumentPreviewOpen(true)}
                        className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-dark transition-colors"
                      >
                        Preview
                      </button>
                    ) : (
                      <p className="mt-3 text-xs text-light-text dark:text-dark-text opacity-70">
                        Preview is not available for this file type.
                      </p>
                    )}
                  </div>
                )}
                <div className="mt-3 rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-3 text-sm text-light-text dark:text-dark-text">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium">Assigned leave quota</p>
                    {templateQuotaLoading && <span className="text-xs opacity-70">Loading...</span>}
                  </div>
                  {templateQuota?.template ? (
                    <div className="mt-2 space-y-2">
                      <p className="opacity-70">{templateQuota.template.name}</p>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-light-bg dark:bg-dark-bg p-2">
                          <p className="text-xs opacity-70">Total</p>
                          <p className="font-semibold">{templateQuota.balance.total}</p>
                        </div>
                        <div className="rounded-lg bg-light-bg dark:bg-dark-bg p-2">
                          <p className="text-xs opacity-70">Used</p>
                          <p className="font-semibold">{templateQuota.balance.used}</p>
                        </div>
                        <div className="rounded-lg bg-success/10 p-2">
                          <p className="text-xs text-success">Remaining</p>
                          <p className="font-semibold text-success">
                            {templateQuota.balance.remaining}
                          </p>
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-2 mt-2 text-sm text-light-text dark:text-dark-text">
                        <input
                          type="checkbox"
                          checked={useTemplateQuota}
                          onChange={e => {
                            setUseTemplateQuota(e.target.checked);
                            if (e.target.checked) {
                              setSelectedTemplateIds([templateQuota.template._id]);
                            } else {
                              setSelectedTemplateIds([]);
                            }
                          }}
                          disabled={!templateQuota.balance.remaining}
                          className="h-4 w-4 accent-primary"
                        />
                        Use this quota for the approval
                      </label>
                    </div>
                  ) : templateQuota?.templates && templateQuota.templates.length > 0 ? (
                    <div className="mt-2 space-y-3 max-h-60 overflow-y-auto pr-1">
                      <p className="text-xs opacity-50 mb-1 text-light-text dark:text-dark-text">
                        Select one or more quotas to deduct from:
                      </p>

                      {templateQuota.templates.map(item => {
                        const isSelected = selectedTemplateIds.includes(item.template._id);
                        return (
                          <label
                            key={item.template._id}
                            className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
                              isSelected
                                ? 'border-primary/50 bg-primary/5'
                                : 'border-light-border dark:border-dark-border hover:bg-light-bg dark:hover:bg-dark-bg'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {
                                let newIds;
                                if (isSelected) {
                                  newIds = selectedTemplateIds.filter(
                                    id => id !== item.template._id
                                  );
                                } else {
                                  newIds = [...selectedTemplateIds, item.template._id];
                                }
                                setSelectedTemplateIds(newIds);
                                setUseTemplateQuota(newIds.length > 0);
                              }}
                              disabled={!item.balance.remaining}
                              className="mt-1 h-4 w-4 accent-primary rounded"
                            />
                            <div className="flex-1 text-xs">
                              <p className="font-medium text-light-text dark:text-dark-text">
                                {item.template.name}
                              </p>
                              <div className="grid grid-cols-3 gap-1 mt-1 text-center font-mono">
                                <div className="bg-light-bg dark:bg-dark-bg rounded p-1">
                                  <span className="block text-[9px] opacity-60">Total</span>
                                  <span className="text-light-text dark:text-dark-text">
                                    {item.balance.total}
                                  </span>
                                </div>
                                <div className="bg-light-bg dark:bg-dark-bg rounded p-1">
                                  <span className="block text-[9px] opacity-60">Used</span>
                                  <span className="text-light-text dark:text-dark-text">
                                    {item.balance.used}
                                  </span>
                                </div>
                                <div
                                  className={`rounded p-1 ${item.balance.remaining > 0 ? 'bg-success/10 text-success' : 'bg-light-bg dark:bg-dark-bg opacity-50 text-light-text dark:text-dark-text'}`}
                                >
                                  <span className="block text-[9px]">Remaining</span>
                                  <span className="font-semibold">{item.balance.remaining}</span>
                                </div>
                              </div>
                            </div>
                          </label>
                        );
                      })}

                      {selectedTemplateIds.length > 1 && (
                        <p className="text-[10px] text-primary bg-primary/5 p-2 rounded-lg leading-relaxed mt-1">
                          * Multiple selected: Leave days will be deducted from the first template
                          up to its remaining balance, and any leftover days will be deducted from
                          the second template.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 opacity-70 text-light-text dark:text-dark-text">
                      No template quota assigned to this employee.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-2 text-sm text-light-text dark:text-dark-text opacity-70">
                  <Calendar className="w-4 h-4" />
                  <span>
                    {formatDate(currentLeave.startDate)} - {formatDate(currentLeave.endDate)}
                  </span>
                </div>
              </div>

              <div>
                <p className="text-sm text-light-text dark:text-dark-text opacity-70 mb-2">
                  Current Status:{' '}
                  <span
                    className={`font-medium ${currentLeave.status === 'approved' ? 'text-success' : currentLeave.status === 'rejected' ? 'text-danger' : 'text-warning'}`}
                  >
                    {currentLeave.status}
                  </span>
                </p>
                <label className="text-sm text-light-text dark:text-dark-text opacity-70 mb-2 block">
                  Update Status
                </label>
                <select
                  value={newStatus}
                  onChange={e => setNewStatus(e.target.value)}
                  className="w-full px-4 py-2 bg-light-bg dark:bg-dark-bg rounded-lg border border-light-border dark:border-dark-border focus:ring-2 focus:ring-primary transition-all text-light-text dark:text-dark-text"
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
                <label className="inline-flex items-center gap-2 mt-3 text-sm text-light-text dark:text-dark-text">
                  <input
                    type="checkbox"
                    checked={newIsPaidLeave}
                    onChange={e => setNewIsPaidLeave(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  Count this leave as paid leave
                </label>
              </div>
            </div>

            <div className="flex justify-end p-6 border-t border-light-border dark:border-dark-border gap-3 shrink-0">
              <button
                onClick={() => setIsSlideOverOpen(false)}
                className="px-4 py-2 bg-light-bg dark:bg-dark-bg rounded-lg hover:bg-light-card dark:hover:bg-dark-card transition-colors text-light-text dark:text-dark-text"
              >
                Cancel
              </button>
              <button
                onClick={updateLeaveStatus}
                className="px-4 py-2 bg-primary rounded-lg text-white hover:bg-primary-dark transition-colors flex items-center gap-2"
              >
                <Check className="w-4 h-4" />
                Update Status
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmOpen && leaveToDelete && (
        <div className="admin-overlay fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-light-card dark:bg-dark-card p-6 rounded-lg shadow-xl border border-light-border dark:border-dark-border max-w-md w-full mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-danger/10 rounded-lg">
                <XCircle className="w-5 h-5 text-danger" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-danger">Delete Leave Request</h3>
                <p className="text-sm text-light-text dark:text-dark-text opacity-70">
                  Are you sure you want to delete this request?
                </p>
              </div>
            </div>

            <div className="bg-light-bg dark:bg-dark-bg p-4 rounded-lg mb-6">
              <div className="flex items-center gap-2 text-sm text-light-text dark:text-dark-text">
                <User className="w-4 h-4" />
                <span>{leaveToDelete.employeeEmail}</span>
              </div>
              <p className="mt-2 text-sm text-light-text dark:text-dark-text">
                {leaveToDelete.reason}
              </p>
              <div className="flex items-center gap-2 mt-2 text-sm text-light-text dark:text-dark-text opacity-70">
                <Calendar className="w-4 h-4" />
                <span>
                  {formatDate(leaveToDelete.startDate)} - {formatDate(leaveToDelete.endDate)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setDeleteConfirmOpen(false)}
                className="px-4 py-2 bg-light-bg dark:bg-dark-bg rounded-lg hover:bg-light-card dark:hover:bg-dark-card transition-colors text-light-text dark:text-dark-text"
              >
                Cancel
              </button>
              <button
                onClick={deleteLeaveRequest}
                className="px-4 py-2 bg-danger rounded-lg text-white hover:bg-danger/90 transition-colors flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {isDocumentPreviewOpen && currentLeave?.documentData?.startsWith('data:') && (
        <div className="admin-overlay fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative w-full max-w-5xl max-h-[90vh] overflow-hidden rounded-2xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card shadow-2xl">
            <div className="flex items-center justify-between gap-4 border-b border-light-border dark:border-dark-border px-5 py-4">
              <div>
                <h3 className="text-lg font-semibold text-light-text dark:text-dark-text">
                  Document Preview
                </h3>
                <p className="text-sm text-light-text dark:text-dark-text opacity-70">
                  {currentLeave.documentName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDocumentPreviewOpen(false)}
                className="rounded-lg border border-light-border dark:border-dark-border px-3 py-2 text-sm text-light-text dark:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
              >
                Close
              </button>
            </div>
            <div className="max-h-[calc(90vh-73px)] overflow-auto bg-black/5 dark:bg-black/20 p-4">
              {currentLeave.documentType?.startsWith('image/') ? (
                <img
                  src={currentLeave.documentData}
                  alt={currentLeave.documentName}
                  className="mx-auto max-h-[78vh] w-auto max-w-full object-contain bg-white rounded-lg"
                />
              ) : currentLeave.documentType === 'application/pdf' ? (
                <iframe
                  src={currentLeave.documentData}
                  title={currentLeave.documentName}
                  className="h-[78vh] w-full rounded-lg bg-white"
                />
              ) : (
                <div className="rounded-lg bg-light-card dark:bg-dark-card p-6 text-sm text-light-text dark:text-dark-text opacity-70">
                  Preview is not available for this file type.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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

const STANDARD_POLICY_FORM_VALUES = {
  casual: {
    name: 'Casual Leave',
    autoAllocationCount: 4,
    autoAllocationPeriod: 'yearly',
    carryForwardCount: 0,
    carryForwardPeriod: 'yearly',
    countAsPaidLeave: true,
    encashmentAllowed: false,
  },
  paid: {
    name: 'Paid Leave',
    autoAllocationCount: 1,
    autoAllocationPeriod: 'monthly',
    carryForwardCount: 2,
    carryForwardPeriod: 'monthly',
    countAsPaidLeave: true,
    encashmentAllowed: false,
  },
  ['medical_emergency']: {
    name: 'Medical / Emergency Leave',
    autoAllocationCount: 4,
    autoAllocationPeriod: 'yearly',
    carryForwardCount: 0,
    carryForwardPeriod: 'yearly',
    countAsPaidLeave: true,
    encashmentAllowed: false,
  },
};

const LeaveTemplatePanel = ({ isOpen, onClose, onCreate, onUpdate, initialData }) => {
  const [isSaving, setIsSaving] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const closeTimerRef = useRef(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    policyType: 'custom',
    autoAllocationCount: '',
    autoAllocationPeriod: 'monthly',
    carryForwardCount: '',
    carryForwardPeriod: 'monthly',
    effectiveDate: new Date().toISOString().split('T')[0],
    encashmentAllowed: false,
    requiresDocument: false,
    autoApprove: true,
    countAsPaidLeave: true,
  });

  useEffect(() => {
    if (!isOpen) return;

    if (initialData) {
      setFormData({
        name: initialData.name || '',
        description: initialData.description || '',
        policyType: initialData.policyType || 'custom',
        autoAllocationCount: initialData.autoAllocationCount ?? '',
        autoAllocationPeriod: initialData.autoAllocationPeriod || 'monthly',
        carryForwardCount: initialData.carryForwardCount ?? '',
        carryForwardPeriod: initialData.carryForwardPeriod || 'monthly',
        effectiveDate: new Date(initialData.effectiveDate || initialData.createdAt || new Date())
          .toISOString()
          .split('T')[0],
        encashmentAllowed: Boolean(initialData.encashmentAllowed),
        requiresDocument: Boolean(initialData.requiresDocument),
        autoApprove:
          initialData.autoApprove === undefined ? true : Boolean(initialData.autoApprove),
        countAsPaidLeave:
          initialData.countAsPaidLeave === undefined ? true : Boolean(initialData.countAsPaidLeave),
      });
    } else {
      setFormData({
        name: '',
        description: '',
        policyType: 'custom',
        autoAllocationCount: '',
        autoAllocationPeriod: 'monthly',
        carryForwardCount: '',
        carryForwardPeriod: 'monthly',
        effectiveDate: new Date().toISOString().split('T')[0],
        encashmentAllowed: false,
        requiresDocument: false,
        autoApprove: true,
        countAsPaidLeave: true,
      });
    }
  }, [initialData, isOpen]);

  const updateForm = (key, value) => {
    setFormData(prev => ({ ...prev, [key]: value }));
  };
  const updatePolicyType = policyType => {
    const preset = STANDARD_POLICY_FORM_VALUES[policyType];
    setFormData(previous => ({
      ...previous,
      policyType,
      ...(preset || {}),
    }));
  };
  const isStandardPolicy = formData.policyType !== 'custom';

  // Mount-with-animation pattern (mirrors the payroll snapshot panel in
  // admin/salaries/index.jsx). On open we mount with `visible=false` so the
  // backdrop+panel paint in their off-screen state, then on the next animation
  // frame flip `visible` so the transition actually plays. On close we drop
  // `visible` to play the reverse animation and unmount after 300 ms so the
  // form resets cleanly. Splitting mount and visible across two effects (and
  // a double RAF) guarantees React commits the off-screen frame before the
  // browser paints the visible one.
  useEffect(() => {
    if (isOpen) {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setMounted(true);
      return undefined;
    }
    if (!mounted) return undefined;
    setVisible(false);
    closeTimerRef.current = setTimeout(() => {
      setMounted(false);
      closeTimerRef.current = null;
    }, 300);
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!mounted || visible) return undefined;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setVisible(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      toast.error('Leave name is required.');
      return;
    }

    const handler = initialData ? onUpdate : onCreate;
    if (!handler) {
      toast.error('Save handler is not available.');
      return;
    }

    setIsSaving(true);
    const payload = {
      ...formData,
      autoAllocationCount: Number(formData.autoAllocationCount || 0),
      carryForwardCount: Number(formData.carryForwardCount || 0),
    };

    const success = initialData ? await handler(initialData._id, payload) : await handler(payload);
    setIsSaving(false);

    if (success) {
      onClose();
    }
  };

  if (!mounted) return null;

  return (
    <div
      className={`admin-overlay fixed inset-0 z-50 bg-black/40 transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      onClick={onClose}
      role="presentation"
    >
      <div
        className={`absolute right-0 top-0 h-full w-full max-w-md bg-light-card dark:bg-dark-card shadow-2xl border-l border-light-border dark:border-dark-border flex flex-col transform-gpu transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${visible ? 'translate-x-0' : 'translate-x-full'}`}
        onClick={event => event.stopPropagation()}
        role="presentation"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-light-border dark:border-dark-border bg-light-bg/70 dark:bg-dark-bg/70 shrink-0">
          <h3 className="text-lg font-semibold text-light-text dark:text-dark-text">
            {initialData ? 'Edit Leave Template' : 'Create New Leave'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-sm text-light-text dark:text-dark-text mb-2">
              Policy Type
            </label>
            <select
              value={formData.policyType}
              onChange={event => updatePolicyType(event.target.value)}
              className="w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm"
            >
              <option value="custom">Custom leave template</option>
              <option value="casual">Casual Leave — 4 paid days / calendar year</option>
              <option value="paid">Paid Leave — 1 monthly credit, 3-month validity, max 3</option>
              <option value="medical_emergency">
                Medical/Emergency — shared 4 paid days / calendar year
              </option>
            </select>
            {isStandardPolicy && (
              <p className="mt-2 text-xs text-light-text/70 dark:text-dark-text/70">
                Standard policy allocation and paid status are enforced by the server. Assign this
                template only to eligible employees.
              </p>
            )}
          </div>
          <div>
            <label className="block text-sm text-light-text dark:text-dark-text mb-2">
              Leave Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Sick Leave"
              value={formData.name}
              onChange={event => updateForm('name', event.target.value)}
              className="w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm"
            />
          </div>
          <div>
            <label className="block text-sm text-light-text dark:text-dark-text mb-2">
              Description
            </label>
            <input
              type="text"
              placeholder="Description"
              value={formData.description}
              onChange={event => updateForm('description', event.target.value)}
              className="w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm"
            />
          </div>
          <div>
            <label className="block text-sm text-light-text dark:text-dark-text mb-2">
              Effective Date *
            </label>
            <input
              type="date"
              value={formData.effectiveDate}
              onChange={event => updateForm('effectiveDate', event.target.value)}
              className="w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm"
            />
          </div>
          <div>
            <label className="block text-sm text-light-text dark:text-dark-text mb-2">
              Number Of Auto Allocation Leaves *
            </label>
            <input
              type="number"
              placeholder="Enter number of leaves"
              value={formData.autoAllocationCount}
              onChange={event => updateForm('autoAllocationCount', event.target.value)}
              disabled={isStandardPolicy}
              className="w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm"
            />
          </div>
          <div>
            <label className="block text-sm text-light-text dark:text-dark-text mb-2">
              Auto Allocation *
            </label>
            <div className="flex items-center gap-4 text-sm text-light-text dark:text-dark-text">
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="allocation"
                  disabled={isStandardPolicy}
                  checked={formData.autoAllocationPeriod === 'monthly'}
                  onChange={() => updateForm('autoAllocationPeriod', 'monthly')}
                />
                Every Month
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="allocation"
                  disabled={isStandardPolicy}
                  checked={formData.autoAllocationPeriod === 'yearly'}
                  onChange={() => updateForm('autoAllocationPeriod', 'yearly')}
                />
                Every Calendar Year
              </label>
            </div>
          </div>
          <div>
            <label className="block text-sm text-light-text dark:text-dark-text mb-2">
              Carry Forward *
            </label>
            <input
              type="number"
              placeholder="Enter number of leaves"
              value={formData.carryForwardCount}
              onChange={event => updateForm('carryForwardCount', event.target.value)}
              disabled={isStandardPolicy}
              className="w-full px-4 py-2 rounded-lg border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm"
            />
          </div>
          <div>
            <div className="flex items-center gap-4 text-sm text-light-text dark:text-dark-text">
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="carryForward"
                  disabled={isStandardPolicy}
                  checked={formData.carryForwardPeriod === 'monthly'}
                  onChange={() => updateForm('carryForwardPeriod', 'monthly')}
                />
                End Of Every Month
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="carryForward"
                  disabled={isStandardPolicy}
                  checked={formData.carryForwardPeriod === 'yearly'}
                  onChange={() => updateForm('carryForwardPeriod', 'yearly')}
                />
                End Of Every Calendar Year
              </label>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-light-text dark:text-dark-text">
            <input
              type="checkbox"
              checked={formData.encashmentAllowed}
              onChange={event => updateForm('encashmentAllowed', event.target.checked)}
              disabled={isStandardPolicy}
            />
            Convert extra available leaves into cash if they exceed the carry-forward limit.
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-light-text dark:text-dark-text">
            <input
              type="checkbox"
              checked={formData.autoApprove}
              onChange={event => updateForm('autoApprove', event.target.checked)}
            />
            Auto-approve leave requests created from this template.
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-light-text dark:text-dark-text">
            <input
              type="checkbox"
              checked={formData.countAsPaidLeave}
              onChange={event => updateForm('countAsPaidLeave', event.target.checked)}
              disabled={isStandardPolicy}
            />
            Count approved leave from this template as paid leave.
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-light-text dark:text-dark-text">
            <input
              type="checkbox"
              checked={formData.requiresDocument}
              onChange={event => updateForm('requiresDocument', event.target.checked)}
            />
            Require supporting documents for this template.
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-light-border dark:border-dark-border text-sm"
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="px-4 py-2 rounded-lg bg-primary text-white text-sm"
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : initialData ? 'Update' : 'Create'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminLeaveManagement;
