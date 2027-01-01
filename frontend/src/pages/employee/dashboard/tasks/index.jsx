import {
  AlertCircle,
  CheckCircle,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Link as LinkIcon,
  ListChecks,
  MessageSquare,
  Paperclip,
  Send,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';

import DateDay from '../../../../components/dateDay';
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
} from '../../../../components/ui';
import useUrlState from '../../../../hooks/useUrlState';

const EmployeeTasks = () => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useUrlState('status', 'all', {
    validate: value => ['all', 'pending', 'in-progress', 'completed', 'cancelled'].includes(value),
  });
  const [searchQuery, setSearchQuery] = useUrlState('search', '', { replace: true });
  const [activeTask, setActiveTask] = useState(null);
  const [showCommentsModal, setShowCommentsModal] = useState(false);

  const [activeTaskFiles, setActiveTaskFiles] = useState(null);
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

  const formatExternalUrl = url => {
    if (!url) return '';
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    return `https://${trimmed}`;
  };
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [fetchError, setFetchError] = useState(null);

  const BASE_URL = import.meta.env.VITE_BACKEND_URL;

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${BASE_URL}/tasks/mine`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to fetch tasks');
      setTasks(data.tasks || []);
      setFetchError(null);
    } catch (error) {
      setFetchError(error.message || 'Failed to fetch tasks');
      toast.error(error.message || 'Failed to fetch tasks');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openComments = async task => {
    setActiveTask(task);
    setShowCommentsModal(true);
    setComments([]);
    setCommentText('');
    try {
      const response = await fetch(`${BASE_URL}/tasks/${task._id}/comments`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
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
          Authorization: `Bearer ${localStorage.getItem('token')}`,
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

  const updateTaskStatus = async (taskId, status) => {
    try {
      const response = await fetch(`${BASE_URL}/tasks/${taskId}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to update status');
      toast.success('Task status updated');
      fetchTasks();
      if (activeTask && activeTask._id === taskId) {
        setActiveTask(prev => ({ ...prev, status }));
      }
    } catch (error) {
      toast.error(error.message || 'Failed to update status');
    }
  };

  const filteredTasks = useMemo(() => {
    return tasks
      .filter(task => (statusFilter === 'all' ? true : task.status === statusFilter))
      .filter(task => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
          (task.title || '').toLowerCase().includes(q) ||
          (task.description || '').toLowerCase().includes(q)
        );
      });
  }, [tasks, statusFilter, searchQuery]);

  const PRIORITY_TONE = { high: 'danger', medium: 'warning', low: 'success' };

  const taskColumns = [
    { key: 'due', header: 'Due Date & Day', render: task => <DateDay value={task.dueDate} /> },
    {
      key: 'title',
      header: 'Title',
      render: task => (
        <div className="min-w-0 font-medium text-light-text dark:text-dark-text">
          <div>{task.title}</div>
          {(task.attachments?.length > 0 || task.links?.length > 0) && (
            <div className="mt-1.5 flex flex-wrap gap-2">
              {task.attachments?.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary dark:text-primary-light">
                  <Paperclip className="h-3 w-3" />
                  {task.attachments.length} file{task.attachments.length > 1 ? 's' : ''}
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
      key: 'description',
      header: 'Description',
      render: task => (
        <span className="text-gray-600 dark:text-gray-300">{task.description || '—'}</span>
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
          <Select
            value={task.status}
            onChange={e => updateTaskStatus(task._id, e.target.value)}
            aria-label={`Status for ${task.title}`}
            className="min-h-[34px] w-max px-2 py-1 text-[13px] font-medium"
          >
            <option value="pending">pending</option>
            <option value="in-progress">in-progress</option>
            <option value="completed">completed</option>
            <option value="cancelled">cancelled</option>
          </Select>
          {task.statusChangedBy === 'admin' && (
            <span className="text-[11px] font-medium italic text-red-600 dark:text-red-300">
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
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => openComments(task)}>
            <MessageSquare className="h-4 w-4" /> Comments
          </Button>
          {(task.attachments?.length > 0 || task.links?.length > 0) && (
            <Button variant="ghost" size="sm" onClick={() => setActiveTaskFiles(task)}>
              <Paperclip className="h-4 w-4" /> Resources
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="My Tasks"
          description="Tasks assigned to you directly or via your department/designation."
          icon={<ListChecks className="h-8 w-8 text-primary dark:text-primary-light" />}
        />

        <Card>
          <Card.Header title="Filters" />
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <Field label="Search" htmlFor="emp-task-search" className="sm:min-w-[240px] sm:flex-1">
              <Input
                id="emp-task-search"
                type="search"
                placeholder="Search tasks..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </Field>
            <Field label="Status" htmlFor="emp-task-status" className="sm:w-44">
              <Select
                id="emp-task-status"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
              >
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="in-progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </Field>
          </div>
        </Card>

        <StatGrid>
          <StatCard label="Total" value={tasks.length} icon={<ListChecks />} tone="brand" />
          <StatCard
            label="Pending"
            value={tasks.filter(t => t.status === 'pending').length}
            icon={<Clock />}
            tone="warning"
          />
          <StatCard
            label="In Progress"
            value={tasks.filter(t => t.status === 'in-progress').length}
            icon={<AlertCircle />}
            tone="info"
          />
          <StatCard
            label="Completed"
            value={tasks.filter(t => t.status === 'completed').length}
            icon={<CheckCircle />}
            tone="success"
          />
        </StatGrid>

        <Card pad={false}>
          <Card.Header
            title="Assigned tasks"
            sub={`${filteredTasks.length} of ${tasks.length} shown`}
          />
          <DataTable
            columns={taskColumns}
            rows={filteredTasks}
            getRowKey={task => task._id}
            loading={loading}
            loadingLabel="Loading tasks…"
            error={
              fetchError
                ? {
                    title: 'Could not load tasks',
                    description: fetchError,
                    action: <Button onClick={fetchTasks}>Retry</Button>,
                  }
                : null
            }
            emptyTitle="No tasks available"
            emptyDescription="Tasks assigned to you will appear here."
            minWidth="min-w-[860px]"
            caption="Your tasks with due dates, priority, status and actions"
          />
        </Card>
      </div>

      <Modal
        isOpen={showCommentsModal}
        onClose={() => setShowCommentsModal(false)}
        title={activeTask ? `Comments - ${activeTask.title}` : 'Comments'}
        size="lg"
      >
        <div className="space-y-3">
          <div className="max-h-72 overflow-y-auto space-y-2 border border-light-border dark:border-dark-border rounded-ctl p-3 bg-light-bg dark:bg-dark-bg">
            {comments.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">No comments yet.</p>
            ) : (
              comments.map(comment => (
                <div
                  key={comment._id}
                  className="border border-light-border dark:border-dark-border rounded-ctl p-2 bg-light-card dark:bg-dark-card"
                >
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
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

      {/* Task Resources Viewer Modal */}
      <Modal
        isOpen={!!activeTaskFiles}
        onClose={() => setActiveTaskFiles(null)}
        title={activeTaskFiles ? `Resources - ${activeTaskFiles.title}` : 'Resources'}
        size="lg"
      >
        <div className="space-y-6">
          {/* Reference Files Section */}
          {activeTaskFiles?.attachments && activeTaskFiles.attachments.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold flex items-center gap-1.5 text-gray-700 dark:text-gray-200">
                <Paperclip className="w-4 h-4 text-primary" /> Reference Files
              </h4>
              <div className="space-y-2 max-h-48 overflow-y-auto border border-light-border dark:border-dark-border rounded-ctl p-2.5 bg-light-bg/30 dark:bg-dark-bg/30">
                {activeTaskFiles.attachments.map((file, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border text-sm"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <Paperclip className="w-4 h-4 text-gray-400 dark:text-gray-500 shrink-0" />
                      <span
                        className="truncate font-medium text-light-text dark:text-dark-text"
                        title={file.fileName}
                      >
                        {file.fileName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isFileTypePreviewable(file.fileType) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handlePreviewFile(file)}
                          icon={<Eye className="h-3.5 w-3.5" />}
                        >
                          Preview
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDownloadFile(file)}
                        icon={<Download className="h-3.5 w-3.5" />}
                      >
                        Download
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reference Links Section */}
          {activeTaskFiles?.links && activeTaskFiles.links.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold flex items-center gap-1.5 text-gray-700 dark:text-gray-200">
                <LinkIcon className="w-4 h-4 text-info" /> Reference Links
              </h4>
              <div className="space-y-2 max-h-48 overflow-y-auto border border-light-border dark:border-dark-border rounded-ctl p-2.5 bg-light-bg/30 dark:bg-dark-bg/30">
                {activeTaskFiles.links.map((link, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border text-sm"
                  >
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="font-semibold text-light-text dark:text-dark-text truncate">
                        {link.label || 'Reference Link'}
                      </span>
                      <span className="text-xs text-gray-400 dark:text-gray-500 truncate">
                        {link.url}
                      </span>
                    </div>
                    <a
                      href={formatExternalUrl(link.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 text-info hover:bg-info/10 rounded transition-colors text-xs font-semibold flex items-center gap-1 shrink-0"
                    >
                      Open Link <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end border-t border-light-border pt-3 dark:border-dark-border">
            <Button variant="secondary" onClick={() => setActiveTaskFiles(null)}>
              Close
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
        <div className="flex flex-col items-center justify-center p-2 bg-light-bg/50 dark:bg-dark-bg/50 rounded-ctl border border-light-border dark:border-dark-border animate-fade-in">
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
              className="w-full h-[60vh] rounded border-none"
            />
          ) : (
            <div className="py-12 text-center text-gray-500 dark:text-gray-400">
              Preview is not available for this file type.
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-3 border-t border-light-border pt-3 dark:border-dark-border">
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

export default EmployeeTasks;
