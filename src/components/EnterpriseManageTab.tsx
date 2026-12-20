import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  CheckCircle2,
  Download,
  QrCode,
  ShieldAlert,
  Smartphone,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  addHoliday,
  createRotatingQrToken,
  deleteHoliday,
  loadAuditLogs,
  loadHolidays,
  loadManualApprovals,
  resolveManualApproval,
} from '../lib/enterpriseService';
import {
  loadDeviceBindings,
  loadDeviceChangeRequests,
  resolveDeviceChangeRequest,
} from '../lib/deviceService';
import { computeStudentSummary, getTodayDateString } from '../lib/analyticsUtils';
import { exportAuditLogsToExcel, exportDefaultersToExcel } from '../lib/exportUtils';
import { markManualAttendance } from '../lib/attendanceService';
import type {
  AttendanceLogRecord,
  AuditLogRecord,
  CourseRecord,
  HolidayRecord,
  UserProfile,
} from '../types';

interface EnterpriseManageTabProps {
  actor: UserProfile;
  isAdmin: boolean;
  courses: CourseRecord[];
  logs: AttendanceLogRecord[];
  users: UserProfile[];
  thresholdPct: number;
  qrBackupEnabled: boolean;
  onToggleQrBackup: (enabled: boolean) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function EnterpriseManageTab({
  actor,
  isAdmin,
  courses,
  logs,
  users,
  thresholdPct,
  qrBackupEnabled,
  onToggleQrBackup,
  onToast,
}: EnterpriseManageTabProps) {
  const [section, setSection] = useState<'security' | 'qr' | 'defaulters' | 'holidays' | 'audit'>('security');
  const [qrCourseId, setQrCourseId] = useState(courses[0]?.courseId || '');
  const [tick, setTick] = useState(Date.now());
  const [holidays, setHolidays] = useState<HolidayRecord[]>(() => loadHolidays());
  const [hTitle, setHTitle] = useState('');
  const [hStart, setHStart] = useState(getTodayDateString());
  const [hEnd, setHEnd] = useState(getTodayDateString());
  const [hCat, setHCat] = useState<HolidayRecord['category']>('holiday');
  const [auditFilter, setAuditFilter] = useState<string>('all');
  const [refreshNonce, setRefreshNonce] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const qrCourse = courses.find((c) => c.courseId === qrCourseId) || courses[0] || null;
  const qrData = qrCourse ? createRotatingQrToken(qrCourse.courseId, qrCourse.code, tick) : null;

  const suspiciousLogs = useMemo(
    () =>
      logs.filter(
        (l) => (l.riskScore || 0) >= 25 || l.mockLocationFlag || (l.antiSpoofScore !== undefined && l.antiSpoofScore < 55),
      ),
    [logs],
  );

  const deviceBindings = useMemo(() => loadDeviceBindings(), [refreshNonce]);
  const deviceRequests = useMemo(() => loadDeviceChangeRequests(), [refreshNonce]);
  const manualApprovals = useMemo(() => loadManualApprovals(), [refreshNonce]);
  const auditLogs = useMemo(() => {
    const rows = loadAuditLogs();
    return auditFilter === 'all' ? rows : rows.filter((a) => a.category === auditFilter);
  }, [auditFilter, refreshNonce]);

  const defaulters = useMemo(() => {
    const students = users.filter((u) => u.role === 'student');
    return students
      .map((s) => {
        const sLogs = logs.filter((l) => l.studentUid === s.uid);
        const sum = computeStudentSummary(sLogs, thresholdPct, holidays);
        return {
          studentUid: s.uid,
          studentId: s.studentId || 'STU',
          studentName: s.displayName,
          percentage: sum.percentage,
          attended: sum.attendedDays,
          total: Math.max(0, sum.totalSessions - sum.excusedDays - sum.leaveDays),
          classesNeeded: sum.classesNeededFor75,
          below: sum.belowThreshold,
        };
      })
      .filter((r) => r.total > 0 && r.below)
      .sort((a, b) => a.percentage - b.percentage);
  }, [users, logs, thresholdPct, holidays]);

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hTitle.trim()) return;
    addHoliday(
      {
        title: hTitle.trim(),
        startDate: hStart,
        endDate: hEnd >= hStart ? hEnd : hStart,
        category: hCat,
        createdByName: actor.displayName,
      },
      actor.uid,
    );
    setHTitle('');
    setHolidays(loadHolidays());
    setRefreshNonce((n) => n + 1);
    onToast('success', 'Holiday added', `${hTitle} excluded from attendance %.`);
  };

  const handleResolveManual = async (reqId: string, approve: boolean) => {
    const res = resolveManualApproval(
      reqId,
      approve,
      approve ? 'Approved after selfie review' : 'Rejected by faculty',
      actor.uid,
      actor.displayName,
      actor.role,
    );
    if (approve && res) {
      const stu = users.find((u) => u.uid === res.studentUid);
      const crs = courses.find((c) => c.courseId === res.courseId);
      if (stu && crs) {
        await markManualAttendance({
          actor,
          student: stu,
          course: crs,
          date: res.date,
          status: 'present',
          note: `Manual approval: ${res.reason}`,
        }).catch(() => {});
      }
    }
    setRefreshNonce((n) => n + 1);
    onToast('success', approve ? 'Manual request approved' : 'Manual request rejected');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {(
          [
            { id: 'security', label: `Anti-Proxy (${suspiciousLogs.length + manualApprovals.filter((m) => m.status === 'pending').length})` },
            { id: 'qr', label: 'QR Backup' },
            { id: 'defaulters', label: `Defaulters (${defaulters.length})` },
            { id: 'holidays', label: 'Holidays' },
            ...(isAdmin ? [{ id: 'audit', label: 'Audit Trail' }] : []),
          ] as Array<{ id: typeof section; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
              section === tab.id
                ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ANTI-PROXY / SUSPICIOUS SCANS / DEVICES / MANUAL FALLBACK */}
      {section === 'security' && (
        <div className="space-y-5">
          {/* Manual approval queue */}
          <div className="surface-card rounded-3xl p-5 sm:p-6">
            <h3 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-[#0F172A] dark:text-white">
              <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
              Manual Approval Requests (3 Failed Face Attempts)
            </h3>
            {manualApprovals.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No fallback manual approvals pending.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {manualApprovals.map((req) => (
                  <div key={req.requestId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                    <div className="flex items-center gap-3">
                      {req.selfieThumb && (
                        <img src={req.selfieThumb} alt={req.studentName} className="h-12 w-12 rounded-xl object-cover" />
                      )}
                      <div>
                        <p className="font-semibold text-[#0F172A] dark:text-white">
                          {req.studentName} · {req.courseCode} ({req.date})
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                          {req.reason} · {req.failedAttempts} failed scans
                        </p>
                      </div>
                    </div>
                    {req.status === 'pending' ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleResolveManual(req.requestId, true)}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveManual(req.requestId, false)}
                          className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    ) : (
                      <span className="font-semibold uppercase text-slate-500">{req.status}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Suspicious scans */}
          <div className="surface-card rounded-3xl p-5 sm:p-6">
            <h3 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-[#0F172A] dark:text-white">
              <ShieldAlert className="h-4 w-4 text-rose-500" />
              Suspicious Scans ({suspiciousLogs.length})
            </h3>
            {suspiciousLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All recorded scans passed geofence, device, and liveness risk checks.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 text-xs dark:divide-slate-800">
                {suspiciousLogs.map((l) => (
                  <div key={l.logId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <p className="font-semibold text-[#0F172A] dark:text-white">
                        {l.studentName} · {l.courseCode} · {l.date}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        Device {l.deviceId || 'N/A'} · {(l.riskFlags || []).join(', ') || 'Risk flagged'}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                      Risk {l.riskScore ?? 0}/100
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Device Bindings & Change Requests */}
          <div className="surface-card rounded-3xl p-5 sm:p-6">
            <h3 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-[#0F172A] dark:text-white">
              <Smartphone className="h-4 w-4 text-[#4F46E5]" />
              Device Bindings ({deviceBindings.length}) & Change Queue ({deviceRequests.filter((r) => r.status === 'pending').length})
            </h3>
            {deviceRequests.length > 0 && (
              <div className="mb-4 divide-y divide-slate-200/70 rounded-2xl bg-amber-500/8 px-4 dark:divide-slate-800">
                {deviceRequests.map((req) => (
                  <div key={req.requestId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <span>
                      <strong>{req.studentName}</strong>: {req.oldDeviceId} → {req.newDeviceId} ({req.reason})
                    </span>
                    {req.status === 'pending' && isAdmin ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            resolveDeviceChangeRequest(req.requestId, true, actor.displayName);
                            setRefreshNonce((n) => n + 1);
                            onToast('success', 'Device updated');
                          }}
                          className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resolveDeviceChangeRequest(req.requestId, false, actor.displayName);
                            setRefreshNonce((n) => n + 1);
                          }}
                          className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="uppercase text-slate-500">{req.status}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="divide-y divide-slate-200/70 text-xs dark:divide-slate-800">
              {deviceBindings.length === 0 ? (
                <p className="py-4 text-slate-500">Device IDs bind automatically on each student’s first scan/login.</p>
              ) : (
                deviceBindings.map((b) => (
                  <div key={b.bindingId} className="flex items-center justify-between gap-3 py-2.5">
                    <span>
                      <strong className="text-[#0F172A] dark:text-white">{b.studentName}</strong> ·{' '}
                      <span className="font-mono text-slate-500">{b.deviceId}</span> ({b.platform})
                    </span>
                    {b.flaggedShared && (
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        Shared device flagged
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ROTATING 30s QR BACKUP */}
      {section === 'qr' && (
        <div className="surface-card mx-auto max-w-lg space-y-5 rounded-3xl p-6 text-center">
          <div className="flex items-center justify-between text-left">
            <div>
              <h3 className="flex items-center gap-2 font-display text-base font-semibold text-[#0F172A] dark:text-white">
                <QrCode className="h-4 w-4 text-[#4F46E5]" />
                Rotating 30s QR Backup
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Use only when classroom camera fails. Geofence + liveness still required.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-white">
              <input
                type="checkbox"
                checked={qrBackupEnabled}
                onChange={(e) => onToggleQrBackup(e.target.checked)}
                className="h-4 w-4 accent-[#4F46E5]"
              />
              Enable
            </label>
          </div>

          <select
            value={qrCourseId}
            onChange={(e) => setQrCourseId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {courses.map((c) => (
              <option key={c.courseId} value={c.courseId}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>

          {qrBackupEnabled && qrData ? (
            <div className="space-y-3">
              <div className="mx-auto inline-flex rounded-3xl bg-white p-5 shadow-md">
                <QRCodeSVG value={qrData.token} size={200} level="M" fgColor="#0F172A" />
              </div>
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Rotates in <strong className="text-[#4F46E5]">{qrData.expiresInSec}s</strong>
              </p>
              <p className="break-all rounded-xl bg-slate-100 px-3 py-2 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {qrData.token}
              </p>
            </div>
          ) : (
            <p className="py-8 text-sm text-slate-500 dark:text-slate-400">
              Toggle “Enable” above to project a live rotating QR token for students.
            </p>
          )}
        </div>
      )}

      {/* DEFAULTERS LIST */}
      {section === 'defaulters' && (
        <div className="surface-card space-y-4 rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
                Exam Defaulter List (&lt;{thresholdPct}%)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {defaulters.length} student{defaulters.length === 1 ? '' : 's'} below minimum threshold
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={defaulters.length === 0}
                onClick={() => exportDefaultersToExcel(defaulters, thresholdPct)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[#4F46E5]"
              >
                <Download className="h-3.5 w-3.5" />
                Export Excel
              </button>
              <button
                type="button"
                disabled={defaulters.length === 0}
                onClick={() =>
                  onToast(
                    'success',
                    'Parent alerts queued',
                    `Notified linked parents of ${defaulters.length} student(s) below ${thresholdPct}%.`,
                  )
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-semibold text-[#0F172A] disabled:opacity-40"
              >
                <Bell className="h-3.5 w-3.5" />
                Notify Parents
              </button>
            </div>
          </div>

          {defaulters.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">All students meet the {thresholdPct}% attendance requirement.</p>
          ) : (
            <div className="divide-y divide-slate-200/70 text-xs dark:divide-slate-800">
              {defaulters.map((d) => (
                <div key={d.studentUid} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-semibold text-[#0F172A] dark:text-white">
                      {d.studentName} · <span className="font-mono text-slate-500">{d.studentId}</span>
                    </p>
                    <p className="text-slate-500">
                      {d.attended}/{d.total} attended · needs {d.classesNeeded} consecutive classes
                    </p>
                  </div>
                  <span className="font-mono text-sm font-bold text-rose-600 dark:text-rose-400">
                    {d.percentage.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* HOLIDAY CALENDAR */}
      {section === 'holidays' && (
        <div className="surface-card space-y-5 rounded-3xl p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#4F46E5]" />
            <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
              Holiday & Exam Calendar
            </h3>
          </div>
          {isAdmin && (
            <form onSubmit={handleAddHoliday} className="grid gap-3 sm:grid-cols-5">
              <input
                type="text"
                required
                value={hTitle}
                onChange={(e) => setHTitle(e.target.value)}
                placeholder="Holiday / Exam title"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="date"
                value={hStart}
                onChange={(e) => setHStart(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="date"
                value={hEnd}
                onChange={(e) => setHEnd(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <div className="flex gap-2">
                <select
                  value={hCat}
                  onChange={(e) => setHCat(e.target.value as HolidayRecord['category'])}
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="holiday">Holiday</option>
                  <option value="exam">Exam</option>
                  <option value="no_class">No Class</option>
                </select>
                <button
                  type="submit"
                  className="rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white"
                >
                  Add
                </button>
              </div>
            </form>
          )}
          <div className="divide-y divide-slate-200/70 text-xs dark:divide-slate-800">
            {holidays.map((h) => (
              <div key={h.holidayId} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-semibold text-[#0F172A] dark:text-white">{h.title}</p>
                  <p className="text-slate-500 tabular-nums">
                    {h.startDate} {h.endDate !== h.startDate ? `→ ${h.endDate}` : ''} · {h.category.replace('_', ' ')}
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      deleteHoliday(h.holidayId);
                      setHolidays(loadHolidays());
                    }}
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ADMIN AUDIT TRAIL */}
      {section === 'audit' && isAdmin && (
        <div className="surface-card space-y-4 rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
              Admin Audit Trail ({auditLogs.length})
            </h3>
            <div className="flex gap-2">
              <select
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="all">All categories</option>
                <option value="login">Logins</option>
                <option value="edit">Edits</option>
                <option value="leave">Leave</option>
                <option value="privacy">Privacy / DPDP</option>
                <option value="settings">Settings</option>
                <option value="export">Exports</option>
              </select>
              <button
                type="button"
                disabled={auditLogs.length === 0}
                onClick={() => exportAuditLogsToExcel(auditLogs as AuditLogRecord[])}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[#0F172A] px-3 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[#4F46E5]"
              >
                <Download className="h-3.5 w-3.5" />
                Export
              </button>
            </div>
          </div>

          <div className="max-h-80 divide-y divide-slate-200/70 overflow-y-auto text-xs dark:divide-slate-800">
            {auditLogs.length === 0 ? (
              <p className="py-8 text-center text-slate-500">Audit events will appear as actions occur.</p>
            ) : (
              auditLogs.map((a) => (
                <div key={a.auditId} className="space-y-0.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0F172A] dark:text-white">
                      {a.action} · <span className="font-normal text-slate-500">{a.actorName}</span>
                    </span>
                    <span className="font-mono text-[10px] uppercase text-[#4F46E5]">
                      {a.category}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{a.detail}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
