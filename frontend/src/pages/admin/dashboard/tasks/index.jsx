import {
  AlertCircle,
  CheckCircle,
  Clock,
  Download,
  Edit,
  Eye,
  Link as LinkIcon,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';

import DateDay from '../../../../components/dateDay';
import EmployeeDetails from '../../../../components/employeeDetails';
import Modal from '../../../../components/Modal';
import Header from '../../../../components/pageHeader';
import {
  Button,
  Card,
  DataTable,
  Field,
  Input,
  Pill,
  Select,
  StatCard,
  StatGrid,
  Textarea,
} from '../../../../components/ui';
import useUrlState from '../../../../hooks/useUrlState';

const AdminTasks = () => {
  const [tasks, setTasks] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [masterOptions, setMasterOptions] = useState({ departments: [], designations: [] });
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [searchQuery, setSearchQuery] = useUrlState('search', '', { replace: true });
  const [filterStatus, setFilterStatus] = useUrlState('status', 'all', {
    validate: value => ['all', 'pending', 'in-progress', 'completed', 'cancelled'].includes(value),
  });
  const [filterPriority, setFilterPriority] = useUrlState('priority', 'all', {
    validate: value => ['all', 'high', 'medium', 'low'].includes(value),
  });
  const [activeTask, setActiveTask] = useState(null);
  const [showCommentsModal, setShowCommentsModal] = useState(false);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    assignedTo: '',
    targetDepartment: '',
    targetDesignation: '',
    priority: 'medium',
    status: 'pending',
    dueDate: '',
    attachments: [],
    links: [],
  });

  const [fileUploading, setFileUploading] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);

  const isFileTypePreviewable = mimeType => {
    if (!mimeType) return false;
    return mimeType.startsWith('image/') || mimeType === 'application/pdf';
  };

  const handlePreviewFile = file => {
    setPreviewFile(file);
  };

  const handleDownloadFile = file => {
    try {
      const link = document.createElement('a');
      link.href = file.fileData;
      link.download = file.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      toast.error('Failed to download file.');
    }
  };

  const handleFileUpload = async e => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setFileUploading(true);
    try {
      const newAttachments = [...(formData.attachments || [])];
      for (const file of files) {
        if (file.size > 5 * 1024 * 1024) {
          toast.error(`File "${file.name}" exceeds the 5MB limit.`);
          continue;
        }

        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(file);
        });

        newAttachments.push({
          fileName: file.name,
          fileType: file.type,
          fileData: String(dataUrl || ''),
        });
      }
      setFormData(prev => ({ ...prev, attachments: newAttachments }));
    } catch {
      toast.error('Failed to read file.');
    } finally {
      setFileUploading(false);
      e.target.value = ''; // clear input
    }
  };

  const handleRemoveAttachment = index => {
    setFormData(prev => ({
      ...prev,
      attachments: prev.attachments.filter((_, idx) => idx !== index),
    }));
  };

  const handleAddLink = () => {
    setFormData(prev => ({
      ...prev,
      links: [...(prev.links || []), { label: '', url: '' }],
    }));
  };

  const handleLinkChange = (index, field, value) => {
    setFormData(prev => {
      const updatedLinks = [...(prev.links || [])];
      updatedLinks[index] = { ...updatedLinks[index], [field]: value };
      return { ...prev, links: updatedLinks };
    });
  };

  const handleRemoveLink = index => {
    setFormData(prev => ({
      ...prev,
      links: prev.links.filter((_, idx) => idx !== index),
    }));
  };

  const formatExternalUrl = url => {
    if (!url) return '';
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    return `https://${trimmed}`;
  };

  const BASE_URL = import.meta.env.VITE_BACKEND_URL;
  const authHeaders = { Authorization: `Bearer ${localStorage.getItem('token')}` };

  useEffect(() => {
    fetchTasks();
    fetchEmployees();
    fetchMasterOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${BASE_URL}/tasks`, { headers: authHeaders });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to load tasks');
      setTasks(data.tasks || []);
    } catch (error) {
      toast.error(error.message || 'Failed to load tasks');
    } finally {
      setLoading(false);
    }
  };

  const fetchEmployees = async () => {
    try {
      const response = await fetch(`${BASE_URL}/employee/all?limit=1000`, { headers: authHeaders });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to load employees');
      setEmployees(data.employees || []);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchMasterOptions = async () => {
    try {
      const response = await fetch(`${BASE_URL}/admin/employee-master-options`, {
        headers: authHeaders,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to load options');
      setMasterOptions({
        departments: data.settings?.departments || [],
        designations: data.settings?.designations || [],
      });
    } catch (error) {
      console.error(error);
    }
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      const matchesSearch =
        (task.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (task.description || '').toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = filterStatus === 'all' || task.status === filterStatus;
      const matchesPriority = filterPriority === 'all' || task.priority === filterPriority;
      return matchesSearch && matchesStatus && matchesPriority;
    });
  }, [tasks, searchQuery, filterStatus, filterPriority]);

  const availableEmployees = useMemo(() => {
    return employees.filter(emp => {
      if (formData.targetDepartment && emp.department !== formData.targetDepartment) return false;
      if (formData.targetDesignation && emp.designation !== formData.targetDesignation)
        return false;
      return true;
    });
  }, [employees, formData.targetDepartment, formData.targetDesignation]);

  const availableDesignations = useMemo(() => {
    const source = formData.targetDepartment
      ? employees.filter(emp => emp.department === formData.targetDepartment)
      : employees;
    const set = new Set(source.map(emp => emp.designation).filter(Boolean));
    if (!formData.targetDepartment) {
      (masterOptions.designations || []).forEach(item => set.add(item));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees, formData.targetDepartment, masterOptions.designations]);

  const handleAddTask = () => {
    setEditingTask(null);
    setFormData({
      title: '',
      description: '',
      assignedTo: '',
      targetDepartment: '',
      targetDesignation: '',
      priority: 'medium',
      status: 'pending',
      dueDate: '',
      attachments: [],
      links: [],
    });
    setShowModal(true);
  };

  const handleEditTask = task => {
    setEditingTask(task);
    setFormData({
      title: task.title || '',
      description: task.description || '',
      assignedTo: task.assignedTo?._id || task.assignedTo || '',
      targetDepartment: task.targetDepartment || '',
      targetDesignation: task.targetDesignation || '',
      priority: task.priority || 'medium',
      status: task.status || 'pending',
      dueDate: task.dueDate ? task.dueDate.split('T')[0] : '',
      attachments: task.attachments || [],
      links: task.links || [],
    });
    setShowModal(true);
  };

  const handleSaveTask = async () => {
    if (!formData.title.trim()) {
      toast.error('Please enter task title');
      return;
    }

    const hasEmployee = Boolean(formData.assignedTo);
    const hasGroupFilters = Boolean(formData.targetDepartment || formData.targetDesignation);
    if (!hasEmployee && !hasGroupFilters) {
      toast.error('Select employee or department/designation');
      return;
    }

    try {
      const method = editingTask ? 'PUT' : 'POST';
      const url = editingTask ? `${BASE_URL}/tasks/${editingTask._id}` : `${BASE_URL}/tasks/create`;

      const payload = {
        title: formData.title,
        description: formData.description,
        assignedTo: formData.assignedTo || undefined,
        targetDepartment: formData.targetDepartment,
        targetDesignation: formData.targetDesignation,
        priority: formData.priority,
        status: formData.status,
        dueDate: formData.dueDate || undefined,
        attachments: formData.attachments || [],
        links: (formData.links || [])
          .filter(link => link.url && link.url.trim())
          .map(link => ({
            label: link.label || '',
            url: formatExternalUrl(link.url),
          })),
      };

      const response = await fetch(url, {
        method,
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to save task');

      toast.success(editingTask ? 'Task updated' : 'Task created');
      setShowModal(false);
      fetchTasks();
    } catch (error) {
      toast.error(error.message || 'Error saving task');
    }
  };

  const handleDeleteTask = async taskId => {
    if (!window.confirm('Are you sure you want to delete this task?')) return;

    try {
      const response = await fetch(`${BASE_URL}/tasks/${taskId}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to delete task');
      toast.success('Task deleted');
      fetchTasks();
    } catch (error) {
      toast.error(error.message || 'Error deleting task');
    }
  };

  const openComments = async task => {
    setActiveTask(task);
    setShowCommentsModal(true);
    setComments([]);
    setCommentText('');
    try {
      const response = await fetch(`${BASE_URL}/tasks/${task._id}/comments`, {
        headers: authHeaders,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to fetch comments');
      setComments(data.comments || []);
    } catch (error) {
      toast.error(error.message || 'Failed to fetch comments');
    }
  };

  const addComment = async () => {
    const text = commentText.trim();
    if (!text || !activeTask?._id) return;
    try {
      const response = await fetch(`${BASE_URL}/tasks/${activeTask._id}/comments`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ comment: text }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to add comment');
      setCommentText('');
      openComments(activeTask);
    } catch (error) {
      toast.error(error.message || 'Failed to add comment');
    }
  };

  const STATUS_TONE = {
    completed: 'success',
    'in-progress': 'info',
    pending: 'warning',
    cancelled: 'neutral',
  };
  const PRIORITY_TONE = {
    high: 'danger',
    medium: 'warning',
    low: 'success',
  };

  const getAssigneeName = assignedTo => {
    const id = assignedTo?._id || assignedTo;
    if (!id) return 'Group assignment';
    const employee = employees.find(emp => emp._id === id);
    return employee ? employee.name : 'Individual assignment';
  };

  const getAssignmentTarget = task => {
    if (task.assignedTo) return getAssigneeName(task.assignedTo);
    const dept = task.targetDepartment || 'All Departments';
    const desig = task.targetDesignation || 'All Designations';
    return `${dept} / ${desig}`;
  };

  const taskColumns = [
    {
      key: 'assignment',
      header: 'Employee / Assignment',
      className: 'align-top',
      render: task =>
        task.assignedTo ? (
          <EmployeeDetails
            employee={typeof task.assignedTo === 'object' ? task.assignedTo : {}}
            fallback={
              employees.find(
                employee => employee._id === (task.assignedTo?._id || task.assignedTo)
              ) || {}
            }
          />
        ) : (
          <span>{getAssignmentTarget(task)}</span>
        ),
    },
    {
      key: 'due',
      header: 'Due Date & Day',
      render: task => <DateDay value={task.dueDate} />,
    },
    {
      key: 'title',
      header: 'Title',
      render: task => (
        <div className="min-w-0">
          <p className="font-medium text-light-text dark:text-dark-text">{task.title}</p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {task.description?.substring(0, 80) || 'No description'}
          </p>
          {(task.attachments?.length > 0 || task.links?.length > 0) && (
            <div className="mt-1.5 flex flex-wrap gap-2">
              {task.attachments?.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                  <Paperclip className="h-3 w-3" />
                  {task.attachments.length} file
                  {task.attachments.length > 1 ? 's' : ''}
                </span>
              )}
              {task.links?.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded border border-sky-500/20 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-600 dark:text-sky-300">
                  <LinkIcon className="h-3 w-3" />
                  {task.links.length} link{task.links.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      render: task => <Pill tone={PRIORITY_TONE[task.priority] || 'neutral'}>{task.priority}</Pill>,
    },
    {
      key: 'status',
      header: 'Status',
      render: task => (
        <div className="flex flex-col items-start gap-1">
          <Pill tone={STATUS_TONE[task.status] || 'neutral'} dot>
            {task.status}
          </Pill>
          {task.statusChangedBy === 'admin' && (
            <span className="text-[11px] italic text-red-500/90 dark:text-red-300/90">
              Updated by Admin
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: task => (
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => openComments(task)}
            aria-label={`Comments for ${task.title}`}
            className="rounded-ctl p-2 text-primary transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:hover:bg-blue-500/15"
          >
            <MessageSquare className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleEditTask(task)}
            aria-label={`Edit ${task.title}`}
            className="rounded-ctl p-2 text-sky-600 transition-colors hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-sky-300 dark:hover:bg-sky-500/15"
          >
            <Edit className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleDeleteTask(task._id)}
            aria-label={`Delete ${task.title}`}
            className="rounded-ctl p-2 text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-red-300 dark:hover:bg-red-500/15"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="Tasks"
          description="Manage and assign tasks by employee, department and designation."
        />

        {/* Filters & search */}
        <Card>
          <Card.Header
            title="Filters & Search"
            action={
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={handleAddTask}>
                Add Task
              </Button>
            }
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <Field label="Search" htmlFor="task-search" className="sm:min-w-[240px] sm:flex-1">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  id="task-search"
                  type="search"
                  placeholder="Search tasks..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </Field>
            <Field label="Status" htmlFor="task-status" className="sm:w-44">
              <Select
                id="task-status"
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
              >
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="in-progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </Field>
            <Field label="Priority" htmlFor="task-priority" className="sm:w-44">
              <Select
                id="task-priority"
                value={filterPriority}
                onChange={e => setFilterPriority(e.target.value)}
              >
                <option value="all">All Priority</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </Field>
          </div>
        </Card>

        {/* Status overview */}
        <StatGrid>
          <StatCard
            label="Completed"
            value={tasks.filter(t => t.status === 'completed').length}
            icon={<CheckCircle />}
            tone="success"
          />
          <StatCard
            label="In Progress"
            value={tasks.filter(t => t.status === 'in-progress').length}
            icon={<Clock />}
            tone="info"
          />
          <StatCard
            label="Pending"
            value={tasks.filter(t => t.status === 'pending').length}
            icon={<AlertCircle />}
            tone="warning"
          />
          <StatCard
            label="High Priority"
            value={tasks.filter(t => t.priority === 'high').length}
            icon={<AlertCircle />}
            tone="danger"
          />
        </StatGrid>

        {/* Task list */}
        <Card pad={false}>
          <Card.Header title="All tasks" sub={`${filteredTasks.length} of ${tasks.length} shown`} />
          <DataTable
            columns={taskColumns}
            rows={filteredTasks}
            getRowKey={task => task._id}
            loading={loading}
            loadingLabel="Loading tasks…"
            emptyTitle="No tasks found"
            emptyDescription="Create your first task to start assigning work."
            emptyAction={
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={handleAddTask}>
                Add Task
              </Button>
            }
            stickyFirstColumns
            minWidth="min-w-[860px]"
            caption="Tasks with assignee, due date, priority and status"
          />
        </Card>
      </div>

      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingTask ? 'Edit Task' : 'Create New Task'}
        size="xl"
      >
        <div className="space-y-4">
          <Field label="Title" required htmlFor="task-title">
            <Input
              id="task-title"
              type="text"
              value={formData.title}
              onChange={e => setFormData({ ...formData, title: e.target.value })}
              placeholder="Task title"
              invalid={!formData.title.trim()}
            />
          </Field>
          <Field label="Description" htmlFor="task-description">
            <Textarea
              id="task-description"
              value={formData.description}
              onChange={e => setFormData({ ...formData, description: e.target.value })}
              placeholder="Task description"
              rows={4}
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Specific Employee (Optional)" htmlFor="task-employee">
              <Select
                id="task-employee"
                value={formData.assignedTo}
                onChange={e => {
                  const selectedId = e.target.value;
                  if (!selectedId) {
                    setFormData(prev => ({ ...prev, assignedTo: '' }));
                    return;
                  }
                  const selectedEmployee = employees.find(emp => emp._id === selectedId);
                  setFormData(prev => ({
                    ...prev,
                    assignedTo: selectedId,
                    targetDepartment: selectedEmployee?.department || prev.targetDepartment,
                    targetDesignation: selectedEmployee?.designation || prev.targetDesignation,
                  }));
                }}
              >
                <option value="">None</option>
                {availableEmployees.map(emp => (
                  <option
                    key={emp._id}
                    value={emp._id}
                  >{`${emp.name} (${emp.employeeCode || emp._id})`}</option>
                ))}
              </Select>
            </Field>
            <Field label="Department" htmlFor="task-department">
              <Select
                id="task-department"
                value={formData.targetDepartment}
                onChange={e =>
                  setFormData(prev => ({
                    ...prev,
                    targetDepartment: e.target.value,
                    targetDesignation: '',
                    assignedTo: '',
                  }))
                }
              >
                <option value="">All Departments</option>
                {masterOptions.departments.map(option => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Designation" htmlFor="task-designation">
              <Select
                id="task-designation"
                value={formData.targetDesignation}
                onChange={e =>
                  setFormData(prev => ({
                    ...prev,
                    targetDesignation: e.target.value,
                    assignedTo: '',
                  }))
                }
              >
                <option value="">All Designations</option>
                {availableDesignations.map(option => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority" htmlFor="task-priority-field">
              <Select
                id="task-priority-field"
                value={formData.priority}
                onChange={e => setFormData({ ...formData, priority: e.target.value })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </Select>
            </Field>
            <Field label="Status" htmlFor="task-status-field">
              <Select
                id="task-status-field"
                value={formData.status}
                onChange={e => setFormData({ ...formData, status: e.target.value })}
              >
                <option value="pending">Pending</option>
                <option value="in-progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </Field>
            <Field label="Due Date" htmlFor="task-due-date">
              <Input
                id="task-due-date"
                type="date"
                value={formData.dueDate}
                onChange={e => setFormData({ ...formData, dueDate: e.target.value })}
              />
            </Field>
          </div>

          {/* Reference Attachments & Links Section */}
          <div className="grid grid-cols-1 gap-6 border-t border-light-border pt-4 dark:border-dark-border md:grid-cols-2">
            {/* Reference Files */}
            <div className="space-y-3">
              <p className="text-[12.5px] font-semibold text-gray-600 dark:text-gray-300">
                Reference Files (Max 5MB each)
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-ctl border border-light-border bg-white px-4 text-[13.5px] font-semibold text-gray-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:bg-gray-50 dark:border-dark-border dark:bg-dark-card dark:text-gray-300 dark:hover:bg-white/5">
                  <Paperclip className="h-4 w-4 text-primary dark:text-primary-light" />
                  Choose Files
                  <input
                    type="file"
                    multiple
                    onChange={handleFileUpload}
                    className="hidden"
                    disabled={fileUploading}
                  />
                </label>
                {fileUploading && (
                  <span className="animate-pulse text-xs text-gray-500 dark:text-gray-400">
                    Reading file(s)...
                  </span>
                )}
              </div>

              {formData.attachments && formData.attachments.length > 0 && (
                <div className="max-h-48 space-y-2 overflow-y-auto rounded-ctl border border-light-border bg-slate-50 p-2 dark:border-dark-border dark:bg-white/[0.03]">
                  {formData.attachments.map((file, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-ctl border border-light-border bg-white px-3 py-1.5 text-xs dark:border-dark-border dark:bg-dark-card"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                        <span className="truncate font-medium" title={file.fileName}>
                          {file.fileName}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {isFileTypePreviewable(file.fileType) && (
                          <button
                            type="button"
                            onClick={() => handlePreviewFile(file)}
                            className="rounded p-1 text-primary transition-colors hover:bg-blue-50 dark:hover:bg-blue-500/15"
                            title="Preview file"
                            aria-label={`Preview ${file.fileName}`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDownloadFile(file)}
                          className="rounded p-1 text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
                          title="Download file"
                          aria-label={`Download ${file.fileName}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(idx)}
                          className="rounded p-1 text-red-600 transition-colors hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-500/15"
                          title="Remove file"
                          aria-label={`Remove ${file.fileName}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Reference Links */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[12.5px] font-semibold text-gray-600 dark:text-gray-300">
                  Reference Links
                </p>
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-blue-50 dark:text-primary-light dark:hover:bg-blue-500/15"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Link
                </button>
              </div>

              {!formData.links || formData.links.length === 0 ? (
                <p className="text-xs italic text-gray-400 dark:text-gray-500">No links added.</p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto rounded-ctl border border-light-border bg-slate-50 p-2 dark:border-dark-border dark:bg-white/[0.03]">
                  {formData.links.map((link, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input
                          type="text"
                          placeholder="Label (e.g. Figma)"
                          value={link.label}
                          onChange={e => handleLinkChange(idx, 'label', e.target.value)}
                          aria-label={`Link ${idx + 1} label`}
                          className="min-h-[34px] px-2 py-1 text-xs"
                        />
                        <Input
                          type="text"
                          placeholder="URL (https://...)"
                          value={link.url}
                          onChange={e => handleLinkChange(idx, 'url', e.target.value)}
                          aria-label={`Link ${idx + 1} URL`}
                          className="min-h-[34px] px-2 py-1 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveLink(idx)}
                        aria-label={`Remove link ${idx + 1}`}
                        className="shrink-0 self-center rounded p-1 text-red-600 transition-colors hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-500/15"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-light-border pt-4 dark:border-dark-border">
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSaveTask}>
              {editingTask ? 'Update Task' : 'Create Task'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showCommentsModal}
        onClose={() => setShowCommentsModal(false)}
        title={activeTask ? `Comments - ${activeTask.title}` : 'Comments'}
        size="lg"
      >
        <div className="space-y-3">
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-ctl border border-light-border bg-slate-50 p-3 dark:border-dark-border dark:bg-white/[0.03]">
            {comments.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">No comments yet.</p>
            ) : (
              comments.map(comment => (
                <div
                  key={comment._id}
                  className="rounded-ctl border border-light-border bg-white p-2.5 dark:border-dark-border dark:bg-dark-card"
                >
                  <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">
                    {comment.authorModel} - {comment.author?.name || 'Unknown'}
                  </p>
                  <p className="text-sm">{comment.comment}</p>
                </div>
              ))
            )}
          </div>
          <div className="flex gap-2">
            <Input
              type="text"
              value={commentText}
              onChange={e => setCommentText(e.target.value)}
              placeholder="Write a comment..."
              aria-label="Write a comment"
              className="flex-1"
            />
            <Button variant="primary" onClick={addComment} icon={<Send className="h-4 w-4" />}>
              Send
            </Button>
          </div>
        </div>
      </Modal>

      {/* File Preview Modal */}
      <Modal
        isOpen={!!previewFile}
        onClose={() => setPreviewFile(null)}
        title={`Preview - ${previewFile?.fileName}`}
        size="2xl"
      >
        <div className="animate-fade-in flex flex-col items-center justify-center rounded-ctl border border-light-border bg-slate-50 p-2 dark:border-dark-border dark:bg-white/[0.03]">
          {previewFile?.fileType.startsWith('image/') ? (
            <img
              src={previewFile.fileData}
              alt={previewFile.fileName}
              className="max-h-[60vh] max-w-full rounded object-contain"
            />
          ) : previewFile?.fileType === 'application/pdf' ? (
            <iframe
              src={previewFile.fileData}
              title={previewFile.fileName}
              className="h-[60vh] w-full rounded border-none"
            />
          ) : (
            <div className="py-12 text-center text-gray-500 dark:text-gray-400">
              Preview is not available for this file type.
            </div>
          )}
          <div className="mt-4 flex w-full flex-wrap justify-end gap-3 border-t border-light-border pt-3 dark:border-dark-border">
            <Button
              variant="success"
              onClick={() => handleDownloadFile(previewFile)}
              icon={<Download className="h-4 w-4" />}
            >
              Download File
            </Button>
            <Button variant="secondary" onClick={() => setPreviewFile(null)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default AdminTasks;
