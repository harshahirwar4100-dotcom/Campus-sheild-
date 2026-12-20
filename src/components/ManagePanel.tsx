import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
  AreaChart,
} from 'recharts';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  createCourse,
  deleteCourse,
  markManualAttendance,
  saveCampusSettings,
  seedStarterCoursesIfEmpty,
  toggleCourseSession,
  updateAttendanceRecord,
  updateUserRoleByAdmin,
} from '../lib/attendanceService';
import { requestCurrentLocation } from '../lib/geofence';
import { exportAttendanceToExcel, exportAttendanceToPDF } from '../lib/exportUtils';
import {
  buildCourseAnalytics,
  buildDailyTrend,
  getTodayDateString,
} from '../lib/analyticsUtils';
import { CountUpNumber } from './ProgressRing';
import { ParentsAlertsTab } from './ParentsAlertsTab';
import { EnterpriseManageTab } from './EnterpriseManageTab';
import { GeofenceMapEditor } from './GeofenceMapEditor';
import {
  appendAttendanceEdit,
  EDIT_REASON_LABELS,
  loadAttendanceEdits,
} from '../lib/enterpriseService';
import type {
  AlertLogRecord,
  AlertRuleRecord,
  AttendanceLogRecord,
  AttendanceStatus,
  CampusSettingsRecord,
  CourseRecord,
  EditReason,
  ParentAuditLogRecord,
  ParentRecord,
  StudentParentLink,
  UserProfile,
  UserRole,
} from '../types';

interface ManagePanelProps {
  actor: UserProfile;
  isAdmin: boolean;
  courses: CourseRecord[];
  logs: AttendanceLogRecord[];
  users: UserProfile[];
  campusSettings: CampusSettingsRecord;
  parents: ParentRecord[];
  parentLinks: StudentParentLink[];
  alertLogs: AlertLogRecord[];
  parentAuditLogs: ParentAuditLogRecord[];
  alertRule: AlertRuleRecord;
  onRefreshParents: () => void;
  onRefreshAlertRule: (rule: AlertRuleRecord) => void;
  onRefreshUsers: () => void;
  onRefreshSettings: (next: CampusSettingsRecord) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

type SubTab = 'overview' | 'records' | 'courses' | 'security' | 'parents' | 'settings';

export function ManagePanel({
  actor,
  isAdmin,
  courses,
  logs,
  users,
  campusSettings,
  parents,
  parentLinks,
  alertLogs,
  parentAuditLogs,
  alertRule,
  onRefreshParents,
  onRefreshAlertRule,
  onRefreshUsers,
  onRefreshSettings,
  onToast,
}: ManagePanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [searchText, setSearchText] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');

  // Create course form
  const [showCourseForm, setShowCourseForm] = useState(false);
  const [cCode, setCCode] = useState('');
  const [cName, setCName] = useState('');
  const [cDept, setCDept] = useState('Computer Science');
  const [cYear, setCYear] = useState('3rd Year');
  const [cSection, setCSection] = useState('A');
  const [cRoom, setCRoom] = useState('');
  const [cSchedule, setCSchedule] = useState('');
  const [busyCourse, setBusyCourse] = useState(false);

  // Edit record modal
  const [editingLog, setEditingLog] = useState<AttendanceLogRecord | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('present');
  const [editReason, setEditReason] = useState<EditReason>('camera_failure');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Manual attendance form
  const [manualStudentUid, setManualStudentUid] = useState('');
  const [manualCourseId, setManualCourseId] = useState('');
  const [manualDate, setManualDate] = useState(getTodayDateString());
  const [manualStatus, setManualStatus] = useState<AttendanceStatus>('present');
  const [manualNote, setManualNote] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  // Settings form
  const [sName, setSName] = useState(campusSettings.campusName);
  const [sLat, setSLat] = useState(String(campusSettings.campusLat));
  const [sLng, setSLng] = useState(String(campusSettings.campusLng));
  const [sRadius, setSRadius] = useState(String(campusSettings.geofenceRadiusMeters));
  const [sLateH, setSLateH] = useState(String(campusSettings.lateAfterHour));
  const [sLateM, setSLateM] = useState(String(campusSettings.lateAfterMinute));
  const [sThreshold, setSThreshold] = useState(String(campusSettings.shortageThresholdPct));
  const [sRetention, setSRetention] = useState(String(campusSettings.retentionDaysAfterExit ?? 90));
  const [savingSettings, setSavingSettings] = useState(false);

  React.useEffect(() => {
    setSName(campusSettings.campusName);
    setSLat(String(campusSettings.campusLat));
    setSLng(String(campusSettings.campusLng));
    setSRadius(String(campusSettings.geofenceRadiusMeters));
    setSLateH(String(campusSettings.lateAfterHour));
    setSLateM(String(campusSettings.lateAfterMinute));
    setSThreshold(String(campusSettings.shortageThresholdPct));
    setSRetention(String(campusSettings.retentionDaysAfterExit ?? 90));
  }, [campusSettings]);

  const today = getTodayDateString();
  const students = useMemo(() => users.filter((u) => u.role === 'student'), [users]);
  const todayLogs = useMemo(() => logs.filter((l) => l.date === today), [logs, today]);
  const presentToday = todayLogs.filter((l) => l.status === 'present' || l.status === 'late').length;

  const overallRate = useMemo(() => {
    const valid = logs.filter((l) => l.status !== 'excused');
    if (!valid.length) return 0;
    const attended = valid.filter((l) => l.status === 'present' || l.status === 'late').length;
    return Math.round((attended / valid.length) * 100);
  }, [logs]);

  const courseAnalytics = useMemo(() => buildCourseAnalytics(courses, logs), [courses, logs]);
  const dailyTrend = useMemo(() => buildDailyTrend(logs, 7), [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return logs.filter((l) => {
      if (courseFilter !== 'all' && l.courseId !== courseFilter) return false;
      if (!q) return true;
      return (
        l.studentId.toLowerCase().includes(q) ||
        l.studentName.toLowerCase().includes(q) ||
        l.courseCode.toLowerCase().includes(q) ||
        l.date.includes(q)
      );
    });
  }, [logs, searchText, courseFilter]);

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cCode.trim() || !cName.trim()) return;
    setBusyCourse(true);
    try {
      await createCourse({
        code: cCode,
        name: cName,
        department: cDept,
        year: cYear,
        section: cSection,
        room: cRoom || 'TBD',
        schedule: cSchedule || 'Mon–Fri',
        teacherUid: actor.uid,
        teacherName: actor.displayName,
      });
      setCCode('');
      setCName('');
      setCRoom('');
      setCSchedule('');
      setShowCourseForm(false);
      onToast('success', 'Course added', `${cCode.toUpperCase()} is now live for attendance.`);
    } catch (err) {
      onToast('error', 'Failed to add course', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyCourse(false);
    }
  };

  const handleSeedCourses = async () => {
    setBusyCourse(true);
    try {
      const added = await seedStarterCoursesIfEmpty(actor.uid, actor.displayName);
      if (added > 0) {
        onToast('success', 'Starter courses created', `${added} college classes are ready for check-in.`);
      } else {
        onToast('info', 'Courses already exist', 'Use New Course to add another class.');
      }
    } catch (err) {
      onToast('error', 'Setup failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyCourse(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog) return;
    setSavingEdit(true);
    try {
      await updateAttendanceRecord({
        actor,
        log: editingLog,
        status: editStatus,
        note: editNote,
        editReason,
      });
      appendAttendanceEdit({
        logId: editingLog.logId,
        studentUid: editingLog.studentUid,
        studentName: editingLog.studentName,
        courseCode: editingLog.courseCode,
        date: editingLog.date,
        oldStatus: editingLog.status,
        newStatus: editStatus,
        reason: editReason,
        note: editNote,
        editedByUid: actor.uid,
        editedByName: actor.displayName,
        actorRole: actor.role,
      });
      setEditingLog(null);
      onToast(
        'success',
        'Record updated & audited',
        `${editingLog.studentName} marked ${editStatus.toUpperCase()} (${EDIT_REASON_LABELS[editReason]}).`,
      );
    } catch (err) {
      onToast('error', 'Update failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = users.find((u) => u.uid === manualStudentUid);
    const crs = courses.find((c) => c.courseId === manualCourseId);
    if (!stu || !crs) {
      onToast('error', 'Select student and course');
      return;
    }
    setSavingManual(true);
    try {
      await markManualAttendance({
        actor,
        student: stu,
        course: crs,
        date: manualDate,
        status: manualStatus,
        note: manualNote,
      });
      setManualNote('');
      onToast('success', 'Attendance logged', `${stu.displayName} · ${crs.code}`);
    } catch (err) {
      onToast('error', 'Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingManual(false);
    }
  };

  const handleUseMyLocation = async () => {
    try {
      const coords = await requestCurrentLocation();
      setSLat(String(coords.latitude));
      setSLng(String(coords.longitude));
      onToast('success', 'Location captured', `${coords.latitude}, ${coords.longitude}`);
    } catch (err) {
      onToast('error', 'GPS unavailable', err instanceof Error ? err.message : undefined);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const next = {
        campusName: sName.trim() || 'SmartAttend Campus',
        campusLat: Number(sLat),
        campusLng: Number(sLng),
        geofenceRadiusMeters: Number(sRadius),
        lateAfterHour: Number(sLateH),
        lateAfterMinute: Number(sLateM),
        shortageThresholdPct: Number(sThreshold),
        retentionDaysAfterExit: Number(sRetention),
        qrBackupEnabled: Boolean(campusSettings.qrBackupEnabled),
        nextStudentSeq: campusSettings.nextStudentSeq,
      };
      await saveCampusSettings(actor.uid, next);
      onRefreshSettings({ ...next, updatedByUid: actor.uid });
      onToast('success', 'Campus settings saved', `Geofence set to ${next.geofenceRadiusMeters}m.`);
    } catch (err) {
      onToast('error', 'Save failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRoleChange = async (targetUid: string, role: UserRole) => {
    try {
      await updateUserRoleByAdmin(targetUid, role);
      onRefreshUsers();
      onToast('success', 'Role updated', `User promoted/assigned to ${role}.`);
    } catch (err) {
      onToast('error', 'Could not change role', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#0F172A] dark:text-white">
            {isAdmin ? 'Admin Console' : 'Faculty Panel'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live class attendance, corrections, analytics, and exports
          </p>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
          {(
            [
              { id: 'overview', label: 'Analytics' },
              { id: 'records', label: 'Records' },
              { id: 'courses', label: 'Classes' },
              { id: 'security', label: 'Security & Ops' },
              { id: 'parents', label: 'Parents & Alerts' },
              ...(isAdmin ? [{ id: 'settings', label: 'Directory' }] : []),
            ] as Array<{ id: SubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition ${
                subTab === t.id
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* OVERVIEW / ANALYTICS */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="surface-soft rounded-3xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Students</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#0F172A] dark:text-white">
                <CountUpNumber value={students.length} />
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {students.filter((s) => s.faceEnrolled).length} face-enrolled
              </p>
            </div>
            <div className="surface-soft rounded-3xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Present Today</p>
              <p className="mt-2 font-display text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                <CountUpNumber value={presentToday} />
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{today}</p>
            </div>
            <div className="surface-soft rounded-3xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Classes</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#4F46E5] dark:text-indigo-400">
                <CountUpNumber value={courses.filter((c) => c.sessionActive).length} />
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                of {courses.length} total
              </p>
            </div>
            <div className="surface-soft rounded-3xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Rate</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#0F172A] dark:text-white">
                <CountUpNumber value={overallRate} suffix="%" />
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {logs.length} total logs
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="surface-card rounded-3xl p-5 sm:p-6">
              <h3 className="mb-4 font-display text-base font-semibold text-[#0F172A] dark:text-white">
                7-Day Attendance Trend
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyTrend}>
                    <defs>
                      <linearGradient id="csPresentFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: 'none',
                        borderRadius: '12px',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                    />
                    <Area type="monotone" dataKey="present" stroke="#10B981" strokeWidth={2.5} fill="url(#csPresentFill)" name="Present" />
                    <Area type="monotone" dataKey="late" stroke="#F59E0B" strokeWidth={2} fill="transparent" name="Late" />
                    <Area type="monotone" dataKey="absent" stroke="#EF4444" strokeWidth={2} fill="transparent" name="Absent" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="surface-card rounded-3xl p-5 sm:p-6">
              <h3 className="mb-4 font-display text-base font-semibold text-[#0F172A] dark:text-white">
                Course-Wise Rate (%)
              </h3>
              {courseAnalytics.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">No courses created yet.</p>
                  <button
                    type="button"
                    onClick={handleSeedCourses}
                    className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Add Starter Courses
                  </button>
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={courseAnalytics}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="code" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          border: 'none',
                          borderRadius: '12px',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="rate" fill="#4F46E5" radius={[8, 8, 0, 0]} name="Attendance %" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* RECORDS & MANUAL ENTRY */}
      {subTab === 'records' && (
        <div className="space-y-5">
          {/* Manual mark row */}
          <form onSubmit={handleManualSubmit} className="surface-card grid gap-3 rounded-3xl p-5 sm:grid-cols-2 lg:grid-cols-6">
            <select
              value={manualStudentUid}
              onChange={(e) => setManualStudentUid(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="">Select student...</option>
              {users.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.studentId ? `${u.studentId} · ` : ''}
                  {u.displayName}
                </option>
              ))}
            </select>

            <select
              value={manualCourseId}
              onChange={(e) => setManualCourseId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="">Select course...</option>
              {courses.map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {c.code} · Sec {c.section}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />

            <select
              value={manualStatus}
              onChange={(e) => setManualStatus(e.target.value as AttendanceStatus)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="absent">Absent</option>
              <option value="excused">Excused</option>
            </select>

            <input
              type="text"
              value={manualNote}
              onChange={(e) => setManualNote(e.target.value)}
              placeholder="Optional note"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />

            <button
              type="submit"
              disabled={savingManual}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white transition hover:bg-[#4338CA] disabled:opacity-50"
            >
              {savingManual ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Mark Entry
            </button>
          </form>

          {/* Search + filters + exports */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search Student ID or name..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="all">All courses</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={filteredLogs.length === 0}
                onClick={() => exportAttendanceToExcel(filteredLogs)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#0F172A] shadow-sm transition hover:bg-slate-50 disabled:opacity-40 dark:bg-slate-800 dark:text-white"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                Excel
              </button>
              <button
                type="button"
                disabled={filteredLogs.length === 0}
                onClick={() => exportAttendanceToPDF(filteredLogs)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 text-xs font-semibold text-white transition hover:bg-[#1E293B] disabled:opacity-40 dark:bg-[#4F46E5]"
              >
                <Download className="h-4 w-4" />
                PDF
              </button>
            </div>
          </div>

          <div className="surface-card overflow-x-auto rounded-3xl">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3.5 font-semibold">Student</th>
                  <th className="px-4 py-3.5 font-semibold">ID</th>
                  <th className="px-4 py-3.5 font-semibold">Course</th>
                  <th className="px-4 py-3.5 font-semibold">Date / Time</th>
                  <th className="px-4 py-3.5 font-semibold">Method</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                      No matching attendance logs.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.logId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3.5 font-semibold text-[#0F172A] dark:text-white">
                        {log.studentName}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {log.studentId}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                        {log.courseCode}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 tabular-nums dark:text-slate-300">
                        {log.date} · {log.timeLabel}
                      </td>
                      <td className="px-4 py-3.5 text-slate-500 dark:text-slate-400">
                        {log.verificationMethod === 'face_liveness'
                          ? `Face ${log.matchConfidence.toFixed(0)}%`
                          : 'Manual'}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`font-semibold uppercase ${
                            log.status === 'present'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : log.status === 'late'
                                ? 'text-amber-600 dark:text-amber-400'
                                : log.status === 'absent'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-indigo-600 dark:text-indigo-400'
                          }`}
                        >
                          {log.status}
                        </span>
                        {(log.editedCount || 0) > 0 && (
                          <span className="ml-1.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                            · Edited
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLog(log);
                            setEditStatus(log.status);
                            setEditNote(log.note);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#4F46E5] transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COURSES */}
      {subTab === 'courses' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {courses.length} course{courses.length === 1 ? '' : 's'} configured
            </p>
            <div className="flex items-center gap-2">
              {courses.length === 0 && (
                <button
                  type="button"
                  onClick={handleSeedCourses}
                  disabled={busyCourse}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-[#0F172A] shadow-sm dark:bg-slate-800 dark:text-white"
                >
                  <Sparkles className="h-4 w-4 text-[#F59E0B]" />
                  Add Starter Courses
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCourseForm((s) => !s)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white transition hover:bg-[#4338CA]"
              >
                <Plus className="h-4 w-4" />
                New Course
              </button>
            </div>
          </div>

          {showCourseForm && (
            <form onSubmit={handleCreateCourse} className="surface-card grid gap-3.5 rounded-3xl p-5 sm:grid-cols-2 lg:grid-cols-3">
              <input
                type="text"
                required
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                placeholder="Course Code (e.g. CS401)"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="Course Name"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={cDept}
                onChange={(e) => setCDept(e.target.value)}
                placeholder="Department"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={cYear}
                onChange={(e) => setCYear(e.target.value)}
                placeholder="Year (e.g. 3rd Year)"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={cSection}
                onChange={(e) => setCSection(e.target.value)}
                placeholder="Section (e.g. A)"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={cRoom}
                onChange={(e) => setCRoom(e.target.value)}
                placeholder="Room (e.g. Block B · 201)"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={cSchedule}
                onChange={(e) => setCSchedule(e.target.value)}
                placeholder="Schedule (e.g. Mon, Wed · 10 AM)"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={busyCourse}
                className="min-h-[44px] rounded-xl bg-[#0F172A] text-sm font-semibold text-white transition hover:bg-[#1E293B] dark:bg-[#4F46E5]"
              >
                {busyCourse ? 'Saving...' : 'Create Course'}
              </button>
            </form>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {courses.map((course) => (
              <div key={course.courseId} className="surface-card flex flex-col justify-between gap-4 rounded-3xl p-5">
                <div>
                  <p className="text-xs font-medium text-[#4F46E5] dark:text-indigo-300">
                    {course.code} · {course.year} · Sec {course.section}
                  </p>
                  <h4 className="mt-1 font-display text-base font-semibold text-[#0F172A] dark:text-white">
                    {course.name}
                  </h4>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {course.room} · {course.schedule}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => toggleCourseSession(course.courseId, !course.sessionActive)}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition ${
                      course.sessionActive
                        ? 'bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {course.sessionActive ? 'Session Open (Pause)' : 'Session Closed (Open)'}
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => deleteCourse(course.courseId)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-rose-500 transition hover:bg-rose-500/10"
                      aria-label={`Delete ${course.code}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECURITY, QR, DEFAULTERS, HOLIDAYS, AUDIT */}
      {subTab === 'security' && (
        <EnterpriseManageTab
          actor={actor}
          isAdmin={isAdmin}
          courses={courses}
          logs={logs}
          users={users}
          thresholdPct={campusSettings.shortageThresholdPct}
          qrBackupEnabled={Boolean(campusSettings.qrBackupEnabled)}
          onToggleQrBackup={async (enabled) => {
            const next = { ...campusSettings, qrBackupEnabled: enabled };
            onRefreshSettings(next);
            try {
              await saveCampusSettings(actor.uid, next);
              onToast('info', enabled ? 'QR backup enabled' : 'QR backup disabled');
            } catch {
              // ignore non-admin toggle warning
            }
          }}
          onToast={onToast}
        />
      )}

      {/* PARENTS & ALERTS */}
      {subTab === 'parents' && (
        <ParentsAlertsTab
          actor={actor}
          isAdmin={isAdmin}
          parents={parents}
          links={parentLinks}
          alertLogs={alertLogs}
          auditLogs={parentAuditLogs}
          alertRule={alertRule}
          allLogs={logs}
          onRefreshParents={onRefreshParents}
          onRefreshAlertRule={onRefreshAlertRule}
          onToast={onToast}
        />
      )}

      {/* DIRECTORY & GEOFENCE (ADMIN ONLY) */}
      {subTab === 'settings' && isAdmin && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleSaveSettings} className="surface-card space-y-4 rounded-3xl p-6 lg:col-span-5">
            <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
              Campus Geofence & Retention
            </h3>
            <GeofenceMapEditor
              lat={Number(sLat) || 28.6139}
              lng={Number(sLng) || 77.209}
              radiusMeters={Number(sRadius) || 200}
              onChangeRadius={(r) => setSRadius(String(r))}
              onUseMyGps={handleUseMyLocation}
            />
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Campus Name</label>
              <input
                type="text"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Latitude</label>
                <input
                  type="number"
                  step="any"
                  value={sLat}
                  onChange={(e) => setSLat(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Longitude</label>
                <input
                  type="number"
                  step="any"
                  value={sLng}
                  onChange={(e) => setSLng(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Radius (meters)</label>
                <input
                  type="number"
                  min={20}
                  max={50000}
                  value={sRadius}
                  onChange={(e) => setSRadius(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Alert Below (%)</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={sThreshold}
                  onChange={(e) => setSThreshold(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Late After Hour (0-23)</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={sLateH}
                  onChange={(e) => setSLateH(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Late After Minute</label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={sLateM}
                  onChange={(e) => setSLateM(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                Biometric Retention After Exit (days, DPDP 2023)
              </label>
              <input
                type="number"
                min={7}
                max={3650}
                value={sRetention}
                onChange={(e) => setSRetention(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-[#0F172A] text-sm font-semibold text-white transition hover:bg-[#1E293B] dark:bg-[#4F46E5]"
            >
              {savingSettings ? 'Saving...' : 'Save Campus Settings'}
            </button>
          </form>

          <div className="surface-card rounded-3xl p-6 lg:col-span-7">
            <h3 className="mb-4 font-display text-base font-semibold text-[#0F172A] dark:text-white">
              Registered Users ({users.length})
            </h3>
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {users.map((u) => (
                <div key={u.uid} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F172A] dark:text-white">
                      {u.displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {u.studentId || 'No ID'} · {u.faceEnrolled ? `${u.enrollmentCount} face samples` : 'Not enrolled'}
                    </p>
                  </div>
                  <select
                    value={u.role}
                    onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="student">Student</option>
                    <option value="parent">Parent</option>
                    <option value="teacher">Teacher</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Attendance Modal */}
      {editingLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 p-4 backdrop-blur-sm">
          <form onSubmit={handleSaveEdit} className="surface-card w-full max-w-md space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
                Correct Attendance Record
              </h3>
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {editingLog.studentName} · {editingLog.studentId} · {editingLog.courseCode} · {editingLog.date}
            </p>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Status
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="absent">Absent</option>
                <option value="leave">Leave</option>
                <option value="excused">Excused</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Correction Reason (Required)
              </label>
              <select
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value as EditReason)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {(Object.keys(EDIT_REASON_LABELS) as EditReason[]).map((k) => (
                  <option key={k} value={k}>
                    {EDIT_REASON_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Reason Note
              </label>
              <input
                type="text"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="e.g. Medical leave approved"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            {editingLog && loadAttendanceEdits(editingLog.logId).length > 0 && (
              <div className="max-h-28 space-y-1.5 overflow-y-auto rounded-xl bg-slate-100/80 p-3 text-[11px] dark:bg-slate-800/70">
                <p className="font-semibold text-slate-500">Edit History</p>
                {loadAttendanceEdits(editingLog.logId).map((ed) => (
                  <p key={ed.editId} className="text-slate-600 dark:text-slate-300">
                    {ed.oldStatus.toUpperCase()} → {ed.newStatus.toUpperCase()} ({EDIT_REASON_LABELS[ed.reason]}) · {ed.editedByName}
                  </p>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="min-h-[42px] rounded-xl px-4 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="min-h-[42px] rounded-xl bg-[#4F46E5] px-5 text-xs font-semibold text-white transition hover:bg-[#4338CA]"
              >
                {savingEdit ? 'Saving...' : 'Save Correction'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
