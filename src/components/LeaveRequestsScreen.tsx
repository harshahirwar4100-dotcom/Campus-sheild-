import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  FileText,
  Send,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  loadLeaveRequests,
  submitLeaveRequest,
  updateLeaveStatus,
} from '../lib/enterpriseService';
import { getTodayDateString } from '../lib/analyticsUtils';
import type {
  CourseRecord,
  LeaveRequestRecord,
  LeaveType,
  UserProfile,
} from '../types';

interface LeaveRequestsScreenProps {
  user: UserProfile;
  courses: CourseRecord[];
  isStaff: boolean;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function LeaveRequestsScreen({
  user,
  courses,
  isStaff,
  onToast,
}: LeaveRequestsScreenProps) {
  const [requests, setRequests] = useState<LeaveRequestRecord[]>(() => loadLeaveRequests());
  const [courseCode, setCourseCode] = useState(courses[0]?.code || 'ALL');
  const [startDate, setStartDate] = useState(getTodayDateString());
  const [endDate, setEndDate] = useState(getTodayDateString());
  const [type, setType] = useState<LeaveType>('medical');
  const [reason, setReason] = useState('');
  const [docName, setDocName] = useState('');
  const [docDataUrl, setDocDataUrl] = useState('');
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});

  const visibleRequests = useMemo(
    () => (isStaff ? requests : requests.filter((r) => r.studentUid === user.uid)),
    [requests, isStaff, user.uid],
  );

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      onToast('error', 'File too large', 'Upload PDF or image smaller than 400 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocName(file.name);
      setDocDataUrl(String(reader.result));
    };
    reader.readAsDataURL(file);
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      onToast('error', 'Reason required');
      return;
    }
    if (endDate < startDate) {
      onToast('error', 'End date must be on or after start date');
      return;
    }
    const created = submitLeaveRequest({
      studentUid: user.uid,
      studentId: user.studentId || 'STU-PENDING',
      studentName: user.displayName,
      courseCode,
      startDate,
      endDate,
      type,
      reason: reason.trim(),
      documentName: docName || undefined,
      documentDataUrl: docDataUrl || undefined,
    });
    setRequests((prev) => [created, ...prev]);
    setReason('');
    setDocName('');
    setDocDataUrl('');
    onToast(
      'success',
      'Leave application submitted',
      created.dayCount > 3
        ? 'Teacher + Admin approval required for leaves longer than 3 days.'
        : 'Sent to faculty advisor for approval.',
    );
  };

  const handleReview = (leave: LeaveRequestRecord, approve: boolean) => {
    const comment = commentMap[leave.leaveId] || '';
    let nextStatus: LeaveRequestRecord['status'] = 'rejected';
    if (approve) {
      if (user.role === 'teacher' && leave.dayCount > 3) {
        nextStatus = 'teacher_approved'; // Needs admin final approval
      } else {
        nextStatus = 'approved';
      }
    }
    updateLeaveStatus({
      leaveId: leave.leaveId,
      nextStatus,
      comment,
      actorUid: user.uid,
      actorName: user.displayName,
      actorRole: user.role,
    });
    setRequests(loadLeaveRequests());
    onToast(
      'success',
      `Leave ${nextStatus.replace('_', ' ')}`,
      `Student & linked parent notified about ${leave.studentName}'s request.`,
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#0F172A] dark:text-white">
          Leave Requests
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Approved leaves are marked “Leave” and excluded from absence counts & attendance %.
        </p>
      </div>

      {/* Application Form */}
      {!isStaff && (
        <form onSubmit={handleApply} className="surface-card space-y-4 rounded-3xl p-5 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Course</label>
              <select
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="ALL">All Courses</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as LeaveType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="medical">Medical</option>
                <option value="personal">Personal</option>
                <option value="event">Official Event</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">From</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">To</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <textarea
            rows={2}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Brief reason for leave..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200">
              <Upload className="h-3.5 w-3.5" />
              <span>{docName || 'Attach Medical / Proof (Optional)'}</span>
              <input type="file" accept="application/pdf,image/*" className="sr-only" onChange={handleFile} />
            </label>

            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#4F46E5] px-5 text-xs font-semibold text-white transition hover:bg-[#4338CA]"
            >
              <Send className="h-3.5 w-3.5" />
              Submit Leave Request
            </button>
          </div>
        </form>
      )}

      {/* List */}
      <div className="surface-card rounded-3xl p-5 sm:p-6">
        {visibleRequests.length === 0 ? (
          <div className="py-12 text-center">
            <Calendar className="mx-auto mb-2 h-8 w-8 text-slate-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No leave requests yet.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {visibleRequests.map((lv) => {
              const needsAction =
                isStaff &&
                (lv.status === 'pending' ||
                  (lv.status === 'teacher_approved' && user.role === 'admin'));
              return (
                <div key={lv.leaveId} className="space-y-3 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                        {lv.studentName} · {lv.courseCode} ·{' '}
                        <span className="capitalize text-[#4F46E5] dark:text-indigo-300">
                          {lv.type}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {lv.startDate} to {lv.endDate} ({lv.dayCount} day{lv.dayCount > 1 ? 's' : ''})
                        {lv.dayCount > 3 ? ' · Admin step required' : ''}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{lv.reason}</p>
                      {lv.documentName && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#4F46E5]">
                          <FileText className="h-3 w-3" />
                          {lv.documentName}
                        </p>
                      )}
                      {(lv.teacherComment || lv.adminComment) && (
                        <p className="mt-1 text-[11px] italic text-slate-500">
                          {lv.teacherComment ? `Teacher: ${lv.teacherComment}` : ''}{' '}
                          {lv.adminComment ? `Admin: ${lv.adminComment}` : ''}
                        </p>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold uppercase ${
                        lv.status === 'approved'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : lv.status === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {lv.status.replace('_', ' ')}
                    </span>
                  </div>

                  {needsAction && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={commentMap[lv.leaveId] || ''}
                        onChange={(e) =>
                          setCommentMap((m) => ({ ...m, [lv.leaveId]: e.target.value }))
                        }
                        placeholder="Optional comment..."
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleReview(lv, true)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {user.role === 'teacher' && lv.dayCount > 3 ? 'Endorse' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReview(lv, false)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
