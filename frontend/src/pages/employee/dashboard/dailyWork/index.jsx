import { FileText } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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
  Textarea,
} from '../../../../components/ui';

const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const EmployeeDailyWork = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const BASE_URL = import.meta.env.VITE_BACKEND_URL;
  const employeeId = localStorage.getItem('_id');

  const [month, setMonth] = useState(Number(istToday().slice(5, 7)));
  const [year, setYear] = useState(Number(istToday().slice(0, 4)));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchDate, setSearchDate] = useState('');
  const [reportDate, setReportDate] = useState(istToday);
  const [reports, setReports] = useState([]);
  const [todayReportText, setTodayReportText] = useState('');
  const [subject, setSubject] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [template, setTemplate] = useState('');
  const [openReportModal, setOpenReportModal] = useState(false);
  const [modalSubject, setModalSubject] = useState('');
  const [modalBody, setModalBody] = useState('');
  const [modalAdminComment, setModalAdminComment] = useState('');
  const [modalReport, setModalReport] = useState(null);
  const [editingReport, setEditingReport] = useState(false);

  const fetchDailyReports = async () => {
    setLoading(true);
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(
      new Date(year, month, 0).getDate()
    ).padStart(2, '0')}`;
    try {
      const response = await fetch(
        `${BASE_URL}/daily-reports/employee/${employeeId}?startDate=${startDate}&endDate=${endDate}&page=1&limit=100`,
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data.message || data.errors?.[0]?.message || 'Failed to fetch daily reports'
        );
      }
      const list = data.reports || [];
      setReports(list);

      const selectedReport = list.find(
        report =>
          new Date(report.reportDate).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) ===
          reportDate
      );

      if (selectedReport?.reportText && selectedReport.reportText !== 'N/A') {
        const text = selectedReport.reportText;
        // If report stored with Subject: ...\n\nBody, split it
        if (text.startsWith('Subject:')) {
          const parts = text.split(/\n\n/);
          const subjectLine = parts.shift() || '';
          const parsedSubject = subjectLine.replace(/^Subject:\s*/i, '').trim();
          const parsedBody = parts.join('\n\n').trim();
          setSubject(parsedSubject);
          setTodayReportText(parsedBody);
        } else {
          setSubject('');
          setTodayReportText(text);
        }
      } else {
        setSubject('');
        setTodayReportText('');
      }
    } catch (error) {
      console.error('Error fetching daily reports:', error);
      toast.error(error.message || 'Failed to fetch daily reports');
    } finally {
      setLoading(false);
    }
  };

  const saveTodayDailyReport = async () => {
    if (!reportDate) {
      toast.error('Select a work date');
      return;
    }
    if (!todayReportText.trim()) {
      toast.error('Add your work before saving');
      return;
    }
    setSaving(true);
    try {
      // Combine subject and body into a single report string so backend can store it
      const combinedReport = subject.trim()
        ? `Subject: ${subject.trim()}\n\n${todayReportText}`
        : todayReportText;

      const response = await fetch(`${BASE_URL}/daily-reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({ report: combinedReport, reportDate }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || data.errors?.[0]?.message || 'Failed to save daily report');
      }
      toast.success(data.message || 'Daily work saved');
      if (
        reportDate === istToday() &&
        sessionStorage.getItem('pendingCheckoutAfterReport') === '1'
      ) {
        navigate('/employee/dashboard/attendance?autoCheckout=1', { replace: true });
        return;
      }
      fetchDailyReports();
    } catch (error) {
      console.error('Error saving daily report:', error);
      toast.error(error.message || 'Failed to save daily report');
    } finally {
      setSaving(false);
    }
  };

  const openReport = record => {
    setModalReport(record);
    setEditingReport(false);
    const text = record.reportText || '';
    if (text.startsWith('Subject:')) {
      const parts = text.split(/\n\n/);
      const subjectLine = parts.shift() || '';
      const parsedSubject = subjectLine.replace(/^Subject:\s*/i, '').trim();
      const parsedBody = parts.join('\n\n').trim();
      setModalSubject(parsedSubject);
      setModalBody(parsedBody);
    } else {
      setModalSubject('');
      setModalBody(text === 'N/A' ? '' : text);
    }
    setModalAdminComment(record.adminComment || '');
    setTimeout(() => setOpenReportModal(true), 0);
  };

  const saveReportEdit = async () => {
    if (!modalBody.trim()) {
      toast.error('Add your work before saving');
      return;
    }
    setSaving(true);
    try {
      const report = modalSubject.trim()
        ? `Subject: ${modalSubject.trim()}\n\n${modalBody}`
        : modalBody;
      const response = await fetch(`${BASE_URL}/daily-reports/${modalReport._id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({ report }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Failed to update daily work');
      setReports(previous =>
        previous.map(item => (item._id === modalReport._id ? data.dailyReport : item))
      );
      if (data.dailyReport.dayKey === reportDate) {
        setSubject(modalSubject);
        setTodayReportText(modalBody);
      }
      setModalReport(data.dailyReport);
      setEditingReport(false);
      toast.success('Daily work updated');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const queryParams = new URLSearchParams(location.search);
    const checkoutBlocked = queryParams.get('checkoutBlocked') === '1';

    if (checkoutBlocked) {
      toast.info('Add and save your daily work to complete check-out.');
      navigate('/employee/dashboard/daily-work', { replace: true });
    }

    const redirectMessage = sessionStorage.getItem('dailyWorkRedirectMessage');
    if (redirectMessage && !checkoutBlocked) {
      toast.info(redirectMessage);
    }
    sessionStorage.removeItem('dailyWorkRedirectMessage');

    fetchDailyReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, year, reportDate, location.search, navigate]);

  const filteredReports = useMemo(() => {
    const sorted = [...reports].sort((a, b) => new Date(b.reportDate) - new Date(a.reportDate));
    if (!searchDate.trim()) return sorted;
    return sorted.filter(item =>
      new Date(item.reportDate).toLocaleDateString('en-GB').includes(searchDate)
    );
  }, [reports, searchDate]);

  const reportColumns = [
    { key: 'date', header: 'Date & Day', render: item => <DateDay value={item.reportDate} /> },
    {
      key: 'view',
      header: 'View',
      render: item => (
        <Button variant="secondary" size="sm" onClick={() => openReport(item)}>
          View
        </Button>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: item => (
        <span className="inline-flex items-center gap-2">
          <Pill tone={item.status === 'draft' ? 'warning' : 'success'} dot>
            {item.status === 'draft' ? 'Draft' : 'Submitted'}
          </Pill>
          {item.editedAt && <span className="text-[11px] text-gray-400">Edited</span>}
        </span>
      ),
    },
    {
      key: 'adminComment',
      header: 'Admin Comment',
      render: item => item.adminComment || '—',
    },
  ];

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="Daily Work"
          description="Add work for any date you checked in. Today's work submits on checkout."
          icon={<FileText className="h-8 w-8 text-primary dark:text-primary-light" />}
        />
        <Card>
          <Card.Header title="Compose daily work" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <Field label="Month" htmlFor="dw-month">
              <Select id="dw-month" value={month} onChange={e => setMonth(Number(e.target.value))}>
                {[...Array(12)].map((_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {new Date(2024, i, 1).toLocaleDateString('default', { month: 'short' })}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Year" htmlFor="dw-year">
              <Select id="dw-year" value={year} onChange={e => setYear(Number(e.target.value))}>
                {[
                  ...new Set([
                    year,
                    ...Array.from({ length: new Date().getFullYear() - 2019 }, (_, i) => 2020 + i),
                  ]),
                ]
                  .sort((a, b) => b - a)
                  .map(item => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Search by Date" htmlFor="dw-search" className="sm:col-span-2">
              <Input
                id="dw-search"
                type="text"
                value={searchDate}
                onChange={e => setSearchDate(e.target.value)}
                placeholder="Search date..."
              />
            </Field>
          </div>

          <div className="mt-5 rounded-ctl border border-light-border bg-slate-50/60 p-4 dark:border-dark-border dark:bg-white/[0.03]">
            <Field label="Work date" htmlFor="daily-work-date" className="sm:w-64">
              <Input
                id="daily-work-date"
                type="date"
                value={reportDate}
                onChange={e => {
                  const selected = e.target.value;
                  setReportDate(selected);
                  if (selected) {
                    setMonth(Number(selected.slice(5, 7)));
                    setYear(Number(selected.slice(0, 4)));
                  }
                }}
              />
            </Field>

            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
              <Input
                type="text"
                aria-label="Subject"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="Subject (e.g. Today's progress on Project X)"
                className="md:col-span-2"
              />
              <Select
                aria-label="Quick template"
                value={template}
                onChange={e => {
                  setTemplate(e.target.value);
                  if (e.target.value) {
                    const templates = {
                      '': '',
                      'Standup Summary': `Planned:\n- \n\nCompleted:\n- \n\nBlockers:\n- `,
                      'Bug Fixes': `Fixed:\n- \n\nPending:\n- \n\nNotes:\n- `,
                    };
                    setTodayReportText(templates[e.target.value] || '');
                  }
                }}
              >
                <option value="">No template</option>
                <option value="Standup Summary">Standup Summary</option>
                <option value="Bug Fixes">Bug Fixes</option>
              </Select>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setShowPreview(p => !p)}>
                {showPreview ? 'Edit' : 'Preview'}
              </Button>
            </div>

            {!showPreview ? (
              <Textarea
                rows={6}
                aria-label="Daily Work"
                value={todayReportText}
                onChange={e => setTodayReportText(e.target.value)}
                placeholder="Write your work summary for today..."
                className="mt-3"
              />
            ) : (
              <div className="prose mt-3 max-w-none rounded-ctl border border-light-border bg-white p-3 text-sm dark:border-dark-border dark:bg-dark-card">
                <div
                  dangerouslySetInnerHTML={{
                    __html:
                      (subject ? `<strong>${subject}</strong><br/><br/>` : '') +
                      todayReportText
                        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                        .replace(/\*(.*?)\*/g, '<em>$1</em>')
                        .replace(/\n/g, '<br/>'),
                  }}
                />
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" loading={saving} onClick={saveTodayDailyReport}>
                {saving ? 'Saving…' : 'Save Work'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setSubject('');
                  setTodayReportText('');
                  setTemplate('');
                }}
              >
                Clear
              </Button>
            </div>
          </div>
        </Card>

        <Card pad={false}>
          <Card.Header title="Daily reports" sub={`${filteredReports.length} entries`} />
          <DataTable
            columns={reportColumns}
            rows={filteredReports}
            getRowKey={item => item._id}
            loading={loading}
            loadingLabel="Loading daily reports…"
            emptyTitle="No daily reports found"
            emptyDescription="Saved work entries will appear here."
            minWidth="min-w-[640px]"
            caption="Daily work reports with status and admin comments"
          />
        </Card>
      </div>

      <Modal
        isOpen={openReportModal}
        onClose={() => setOpenReportModal(false)}
        title={`Report${modalSubject ? ` - ${modalSubject}` : ''}`}
        size="2xl"
      >
        <div className="flex flex-col gap-4">
          {modalReport && (
            <Pill tone={modalReport.status === 'draft' ? 'warning' : 'success'} dot>
              {modalReport.status === 'draft' ? 'Draft' : 'Submitted'}
              {modalReport.editedAt &&
                ` · Edited ${new Date(modalReport.editedAt).toLocaleString('en-IN')}`}
            </Pill>
          )}
          <Field label="Subject" htmlFor="modal-report-subject">
            <Input
              id="modal-report-subject"
              type="text"
              value={modalSubject}
              readOnly={!editingReport}
              onChange={e => setModalSubject(e.target.value)}
              placeholder="Subject"
            />
          </Field>
          <Field label="Report" htmlFor="modal-report-body">
            <Textarea
              id="modal-report-body"
              rows={8}
              value={modalBody}
              readOnly={!editingReport}
              onChange={e => setModalBody(e.target.value)}
            />
          </Field>
          <Field label="Admin Comment" htmlFor="modal-admin-comment">
            <Textarea id="modal-admin-comment" rows={3} value={modalAdminComment} readOnly />
          </Field>
          <div className="flex flex-wrap justify-end gap-2 border-t border-light-border pt-4 dark:border-dark-border">
            {modalReport && !editingReport && (
              <Button variant="primary" onClick={() => setEditingReport(true)}>
                Edit
              </Button>
            )}
            {editingReport && (
              <Button variant="primary" loading={saving} onClick={saveReportEdit}>
                {saving ? 'Saving…' : 'Save Changes'}
              </Button>
            )}
            <Button variant="secondary" onClick={() => setOpenReportModal(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default EmployeeDailyWork;
