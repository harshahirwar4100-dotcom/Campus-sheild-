import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Edit3,
  QrCode,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import {
  appendAttendanceEdit,
  createRotatingQrToken,
  EDIT_REASON_LABELS,
  loadAttendanceEdits,
} from '../../lib/enterpriseService';
import { getTodayDateString } from '../../lib/analyticsUtils';
import type {
  AttendanceLogRecord,
  AttendanceStatus,
  CourseRecord,
  EditReason,
  ManualApprovalRequest,
  UserProfile,
} from '../../types';

interface StaffLiveClassViewProps {
  actor: UserProfile;
  courses: CourseRecord[];
  students: UserProfile[];
  logs: AttendanceLogRecord[];
  manualApprovals: ManualApprovalRequest[];
  onCorrectRecord: (logId: string, status: AttendanceStatus, reason: EditReason, note: string) => void;
  onResolveManualApproval: (req: ManualApprovalRequest, decision: 'approved' | 'rejected') => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function StaffLiveClassView({
  actor,
  courses,
  students,
  logs,
  manualApprovals,
  onCorrectRecord,
  onResolveManualApproval,
  onToast,
}: StaffLiveClassViewProps) {
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.courseId || '');
  const [tick, setTick] = useState(Date.now());
  const [editing, setEditing] = useState<AttendanceLogRecord | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('present');
  const [editReason, setEditReason] = useState<EditReason>('camera_failure');
  const [editNote, setEditNote] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeCourse = courses.find((c) => c.courseId === selectedCourseId) || courses[0] || null;
  const todayStr = getTodayDateString();
  const qrData = activeCourse ? createRotatingQrToken(activeCourse.courseId, activeCourse.code, tick) : null;

  // Fallback to most recent date in logs if today has fewer seeded entries
  const classDate = useMemo(() => {
    if (!activeCourse) return todayStr;
    const hasToday = logs.some((l) => l.courseId === activeCourse.courseId && l.date === todayStr);
    if (hasToday) return todayStr;
    const latest = logs
      .filter((l) => l.courseId === activeCourse.courseId)
      .map((l) => l.date)
      .sort()
      .reverse()[0];
    return latest || todayStr;
  }, [activeCourse, logs, todayStr]);

  const classLogs = useMemo(() => {
    if (!activeCourse) return [];
    return logs.filter((l) => l.courseId === activeCourse.courseId && l.date === classDate);
  }, [activeCourse, logs, classDate]);

  const counts = useMemo(() => {
    const map = { present: 0, late: 0, absent: 0, leave: 0 };
    classLogs.forEach((l) => {
      if (l.status === 'present') map.present++;
      else if (l.status === 'late') map.late++;
      else if (l.status === 'leave' || l.status === 'excused') map.leave++;
      else map.absent++;
    });
    return map;
  }, [classLogs]);

  const suspiciousScans = useMemo(
    () =>
      logs.filter(
        (l) =>
          (l.riskScore || 0) >= 30 ||
          l.mockLocationFlag ||
          (l.antiSpoofScore !== undefined && l.antiSpoofScore < 55),
      ),
    [logs],
  );

  const pendingManual = useMemo(
    () => manualApprovals.filter((m) => m.status === 'pending'),
    [manualApprovals],
  );

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    appendAttendanceEdit({
      logId: editing.logId,
      studentUid: editing.studentUid,
      studentName: editing.studentName,
      courseCode: editing.courseCode,
      date: editing.date,
      oldStatus: editing.status,
      newStatus: editStatus,
      reason: editReason,
      note: editNote.trim(),
      editedByUid: actor.uid,
      editedByName: actor.displayName,
      actorRole: actor.role,
    });
    onCorrectRecord(editing.logId, editStatus, editReason, editNote.trim());
    onToast('success', 'Attendance corrected', `${editing.studentName} marked ${editStatus} (${EDIT_REASON_LABELS[editReason]}).`);
    setEditing(null);
    setEditNote('');
  };

  return (
    <div className="space-y-6">
      {/* Header & Course Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#0F172A] dark:text-white">
            Live Class View
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Date: {classDate} · {students.length} enrolled students visible to your role
          </p>
        </div>
        <select
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
          className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-900"
        >
          {courses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {c.code} · {c.name} (Sec {c.section})
            </option>
          ))}
        </select>
      </div>

      {/* Live Status KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">Present</p>
          <p className="mt-1 font-display text-3xl font-semibold text-[#10B981] tabular-nums">{counts.present}</p>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">Late</p>
          <p className="mt-1 font-display text-3xl font-semibold text-[#F59E0B] tabular-nums">{counts.late}</p>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">Absent</p>
          <p className="mt-1 font-display text-3xl font-semibold text-rose-500 tabular-nums">{counts.absent}</p>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">On Leave</p>
          <p className="mt-1 font-display text-3xl font-semibold text-[#4F46E5] tabular-nums">{counts.leave}</p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Live Attendance Roster Table */}
        <div className="surface-card overflow-hidden rounded-3xl xl:col-span-8">
          <div className="border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold">Class Roster & Mandatory-Reason Edits</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-900/60">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Risk</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {classLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No logs recorded for this class date yet.
                    </td>
                  </tr>
                ) : (
                  classLogs.map((row) => (
                    <tr key={row.logId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F172A] dark:text-white">{row.studentName}</p>
                        <p className="font-mono text-[10px] text-slate-500">{row.studentId}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">{row.timeLabel}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${
                            row.status === 'present'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : row.status === 'late'
                                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : row.status === 'leave'
                                  ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                                  : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {row.status}
                          {(row.editedCount || 0) > 0 && ' · Edited'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`font-mono font-semibold ${(row.riskScore || 0) >= 30 ? 'text-rose-500' : 'text-emerald-600'}`}>
                          {row.riskScore || 0}/100
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(row);
                            setEditStatus(row.status);
                            setEditReason(row.lastEditReason || 'camera_failure');
                            setEditNote(row.note || '');
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Correct
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Rotating 30s QR Backup */}
        <div className="surface-card flex flex-col items-center justify-between rounded-3xl p-5 text-center xl:col-span-4">
          <div className="w-full">
            <div className="flex items-center justify-center gap-2 text-sm font-semibold">
              <QrCode className="h-4 w-4 text-[#4F46E5]" />
              Rotating Backup QR
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Use when student camera fails. Geofence + liveness still required.
            </p>
          </div>
          {qrData && (
            <div className="my-4 rounded-2xl bg-white p-4 shadow-inner">
              <QRCodeSVG value={qrData.token} size={150} level="M" />
            </div>
          )}
          <div className="w-full space-y-1 text-xs">
            <p className="font-mono font-semibold text-[#4F46E5]">
              {qrData?.token.split('|')[4] || '—'}
            </p>
            <p className="text-[11px] text-slate-500">Refreshes in {qrData?.expiresInSec}s</p>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Manual Approvals + Suspicious Scans */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="surface-card rounded-3xl p-5">
          <h3 className="mb-3 font-display text-sm font-semibold">
            Manual Approval Queue ({pendingManual.length})
          </h3>
          {pendingManual.length === 0 ? (
            <p className="text-xs text-slate-400">No pending fallback requests.</p>
          ) : (
            <div className="space-y-3">
              {pendingManual.map((req) => (
                <div key={req.requestId} className="rounded-2xl border border-slate-200/80 p-3.5 text-xs dark:border-slate-800">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{req.studentName} ({req.studentId})</p>
                      <p className="text-slate-500">{req.courseCode} · {req.failedAttempts} failed scans</p>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">“{req.reason}”</p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onResolveManualApproval(req, 'approved')}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                        aria-label="Approve"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveManualApproval(req, 'rejected')}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 hover:bg-rose-500/20"
                        aria-label="Reject"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card rounded-3xl p-5">
          <h3 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold">
            <ShieldAlert className="h-4 w-4 text-rose-500" />
            Suspicious Scans ({suspiciousScans.length})
          </h3>
          {suspiciousScans.length === 0 ? (
            <p className="text-xs text-slate-400">No high-risk scans detected.</p>
          ) : (
            <div className="space-y-3">
              {suspiciousScans.slice(0, 6).map((s) => (
                <div key={s.logId} className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{s.studentName} · {s.courseCode}</span>
                    <span className="font-mono font-bold text-rose-600">Risk {s.riskScore}/100</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    {s.date} · {s.distanceMeters}m from campus · Device {s.deviceId}
                  </p>
                  {s.riskFlags && s.riskFlags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {s.riskFlags.map((flag) => (
                        <span key={flag} className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-300">
                          {flag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mandatory-Reason Correction Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-sm">
          <div className="surface-card w-full max-w-md rounded-3xl p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Correct Attendance Record</h3>
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-xs text-slate-500">
              {editing.studentName} ({editing.studentId}) · {editing.courseCode} · {editing.date}
            </p>
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">New Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                  <option value="leave">Leave (excluded from %)</option>
                  <option value="excused">Excused</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Mandatory Reason *</label>
                <select
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value as EditReason)}
                  required
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  {Object.entries(EDIT_REASON_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Audit Note</label>
                <textarea
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  rows={2}
                  required
                  placeholder="Briefly explain why this record is changed..."
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <button type="submit" className="min-h-[46px] w-full rounded-xl bg-[#4F46E5] text-sm font-semibold text-white hover:bg-[#4338CA]">
                Save Audited Correction
              </button>
            </form>

            {/* Previous Edit History */}
            {loadAttendanceEdits(editing.logId).length > 0 && (
              <div className="mt-4 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                <p className="mb-2 text-[11px] font-semibold text-slate-500">Edit History</p>
                <div className="max-h-28 space-y-1.5 overflow-y-auto text-[11px]">
                  {loadAttendanceEdits(editing.logId).map((h) => (
                    <div key={h.editId} className="rounded-lg bg-slate-100 p-2 dark:bg-slate-800">
                      <span className="font-semibold">{h.oldStatus} → {h.newStatus}</span> ({EDIT_REASON_LABELS[h.reason]}) by {h.editedByName}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
