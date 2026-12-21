import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Database,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { LogoMark } from '../Logo';
import { PWAInstallButton } from '../PWAInstallButton';
import { StaffLiveClassView } from '../staff/StaffLiveClassView';
import { StaffWarningsAndAnalytics } from '../staff/StaffWarningsAndAnalytics';
import { StaffParentAlerts } from '../staff/StaffParentAlerts';
import { LeaveRequestsScreen } from '../LeaveRequestsScreen';
import { GeofenceMapEditor } from '../GeofenceMapEditor';
import { computeStudentSummary } from '../../lib/analyticsUtils';
import { requestCurrentLocation } from '../../lib/geofence';
import { formatPhoneForRole, STUDENT_PHONE_MAP } from '../../lib/portalAuth';
import { loadAuditLogs, loadHolidays } from '../../lib/enterpriseService';
import type {
  AlertLogRecord,
  AlertRuleRecord,
  AttendanceLogRecord,
  AttendanceStatus,
  CampusSettingsRecord,
  CourseRecord,
  EditReason,
  ManualApprovalRequest,
  ParentRecord,
  StudentParentLink,
  UserProfile,
} from '../../types';

export type StaffSection =
  | 'dashboard'
  | 'live'
  | 'students'
  | 'leaves'
  | 'warnings'
  | 'alerts'
  | 'reports'
  | 'settings';

interface StaffPortalShellProps {
  actor: UserProfile;
  courses: CourseRecord[];
  users: UserProfile[];
  logs: AttendanceLogRecord[];
  parents: ParentRecord[];
  parentLinks: StudentParentLink[];
  alertLogs: AlertLogRecord[];
  manualApprovals: ManualApprovalRequest[];
  alertRule: AlertRuleRecord;
  campusSettings: CampusSettingsRecord;
  darkMode: boolean;
  unreadCount: number;
  onToggleTheme: () => void;
  onOpenNotifications: () => void;
  onOpenBrandKit: () => void;
  onCorrectRecord: (logId: string, status: AttendanceStatus, reason: EditReason, note: string) => void;
  onResolveManualApproval: (req: ManualApprovalRequest, decision: 'approved' | 'rejected') => void;
  onSaveSettings: (next: CampusSettingsRecord) => void;
  onSignOut: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function StaffPortalShell({
  actor,
  courses,
  users,
  logs,
  parents,
  parentLinks,
  alertLogs,
  manualApprovals,
  alertRule,
  campusSettings,
  darkMode,
  unreadCount,
  onToggleTheme,
  onOpenNotifications,
  onOpenBrandKit,
  onCorrectRecord,
  onResolveManualApproval,
  onSaveSettings,
  onSignOut,
  onToast,
}: StaffPortalShellProps) {
  const isAdmin = actor.role === 'admin';
  const [section, setSection] = useState<StaffSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');

  // Teacher sees only own classes; Admin sees all
  const visibleCourses = useMemo(
    () => (isAdmin ? courses : courses.filter((c) => c.teacherUid === actor.uid)),
    [isAdmin, courses, actor.uid],
  );
  const visibleCourseIds = useMemo(
    () => new Set(visibleCourses.map((c) => c.courseId)),
    [visibleCourses],
  );
  const visibleLogs = useMemo(
    () => (isAdmin ? logs : logs.filter((l) => visibleCourseIds.has(l.courseId))),
    [isAdmin, logs, visibleCourseIds],
  );
  const visibleStudents = useMemo(() => {
    const allStudents = users.filter((u) => u.role === 'student');
    if (isAdmin) return allStudents;
    const allowedUids = new Set(visibleLogs.map((l) => l.studentUid));
    return allStudents.filter((s) => allowedUids.has(s.uid));
  }, [isAdmin, users, visibleLogs]);
  const visibleLinks = useMemo(() => {
    if (isAdmin) return parentLinks;
    const allowedUids = new Set(visibleStudents.map((s) => s.uid));
    return parentLinks.filter((l) => allowedUids.has(l.studentUid));
  }, [isAdmin, parentLinks, visibleStudents]);

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return visibleStudents;
    return visibleStudents.filter(
      (s) =>
        s.displayName.toLowerCase().includes(q) ||
        (s.studentId || '').toLowerCase().includes(q) ||
        (s.rollNo || '').toLowerCase().includes(q),
    );
  }, [visibleStudents, studentQuery]);

  // Settings form state (Admin only)
  const [draftSettings, setDraftSettings] = useState<CampusSettingsRecord>(campusSettings);
  const auditLogs = useMemo(() => loadAuditLogs(), [section]);
  const holidays = useMemo(() => loadHolidays(), [section]);

  const navItems: Array<{ id: StaffSection; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'live', label: 'Live Class', icon: Radio },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'leaves', label: 'Leave Requests', icon: FileText },
    { id: 'warnings', label: 'Warnings', icon: AlertTriangle },
    { id: 'alerts', label: 'Parent Alerts', icon: MessageSquare },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleQuickWarning = (student: UserProfile, pct: number, consecutiveAbs: number) => {
    onToast(
      'info',
      `Warning queued for ${student.displayName}`,
      `Attendance ${pct.toFixed(1)}% · ${consecutiveAbs} consecutive absences. Review in Parent Alerts.`,
    );
    setSection('alerts');
  };

  const handleSettingsSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draftSettings);
    onToast('success', 'Settings updated', 'Geofence, thresholds, and scan windows saved.');
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#0F172A] text-slate-200">
      <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <LogoMark size={30} />
        <div className="leading-tight">
          <p className="font-display text-sm font-semibold text-white">SmartAttend</p>
          <p className="text-[10px] font-medium text-indigo-300">
            {isAdmin ? 'Admin Console' : 'Teacher Panel'}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition ${
                active
                  ? 'bg-[#4F46E5] text-white shadow-lg shadow-indigo-950/50'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4 text-xs">
        <div className="mb-3 rounded-xl bg-white/5 p-3">
          <p className="truncate font-semibold text-white">{actor.displayName}</p>
          <p className="mt-0.5 capitalize text-indigo-300">
            {actor.role} · {isAdmin ? 'Full Access' : `${visibleCourses.length} Classes`}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenBrandKit}
          className="mb-2 flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl bg-white/10 text-xs font-medium text-white hover:bg-white/15"
        >
          <Database className="h-3.5 w-3.5" />
          SQL, Seed & Brand Kit
        </button>
        <button
          type="button"
          onClick={onSignOut}
          className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl text-xs font-medium text-rose-300 hover:bg-rose-500/10"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F6F7FB] text-[#0F172A] dark:bg-[#0B1120] dark:text-[#F1F5F9]">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{SidebarContent}</aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-[#0F172A]/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-64 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="absolute top-4 right-3 rounded-lg p-1 text-slate-300 hover:bg-white/10"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
              {SidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Right Main Panel */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-bar sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/80 px-4 sm:px-6 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/70 lg:hidden dark:text-slate-300"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="font-display text-base font-semibold capitalize sm:text-lg">
                {navItems.find((n) => n.id === section)?.label}
              </h1>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                Route: /staff · {isAdmin ? 'Admin unrestricted view' : 'Teacher scoped to own classes'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={section}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {section === 'dashboard' && (
                <StaffWarningsAndAnalytics
                  mode="dashboard"
                  students={visibleStudents}
                  logs={visibleLogs}
                  thresholdPct={campusSettings.shortageThresholdPct}
                  consecutiveLimit={alertRule.consecutiveAbsentDays}
                  onQuickSendWarning={handleQuickWarning}
                />
              )}

              {section === 'live' && (
                <StaffLiveClassView
                  actor={actor}
                  courses={visibleCourses}
                  students={visibleStudents}
                  logs={visibleLogs}
                  manualApprovals={manualApprovals}
                  onCorrectRecord={onCorrectRecord}
                  onResolveManualApproval={onResolveManualApproval}
                  onToast={onToast}
                />
              )}

              {section === 'students' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative w-full max-w-sm">
                      <Search className="absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        value={studentQuery}
                        onChange={(e) => setStudentQuery(e.target.value)}
                        placeholder="Search by name, Student ID, or roll no..."
                        className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                    <span className="text-xs text-slate-500">
                      {isAdmin ? 'Full phone numbers visible' : 'Phone numbers masked for teacher privacy'}
                    </span>
                  </div>

                  <div className="surface-card overflow-hidden rounded-3xl">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-900/60">
                          <tr>
                            <th className="px-4 py-3">Student</th>
                            <th className="px-4 py-3">Roll / Course</th>
                            <th className="px-4 py-3">Phone</th>
                            <th className="px-4 py-3">Attendance %</th>
                            <th className="px-4 py-3">Face Profile</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredStudents.map((s) => {
                            const sum = computeStudentSummary(
                              visibleLogs.filter((l) => l.studentUid === s.uid),
                              campusSettings.shortageThresholdPct,
                            );
                            const rawPhone = STUDENT_PHONE_MAP[s.uid] || '9876500000';
                            return (
                              <tr key={s.uid}>
                                <td className="px-4 py-3">
                                  <p className="font-semibold">{s.displayName}</p>
                                  <p className="font-mono text-[10px] text-slate-500">{s.studentId}</p>
                                </td>
                                <td className="px-4 py-3">
                                  {s.rollNo} · {s.course} ({s.section})
                                </td>
                                <td className="px-4 py-3 font-mono">
                                  {formatPhoneForRole(rawPhone, actor.role)}
                                </td>
                                <td className={`px-4 py-3 font-mono font-semibold ${sum.percentage < campusSettings.shortageThresholdPct ? 'text-rose-500' : 'text-emerald-600'}`}>
                                  {sum.percentage.toFixed(1)}%
                                </td>
                                <td className="px-4 py-3">
                                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${s.faceEnrolled ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/10 text-amber-700'}`}>
                                    {s.faceEnrolled ? 'Enrolled (AES)' : 'Pending'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {section === 'leaves' && (
                <LeaveRequestsScreen
                  user={actor}
                  courses={visibleCourses}
                  isStaff
                  onToast={onToast}
                />
              )}

              {section === 'warnings' && (
                <StaffWarningsAndAnalytics
                  mode="warnings"
                  students={visibleStudents}
                  logs={visibleLogs}
                  thresholdPct={campusSettings.shortageThresholdPct}
                  consecutiveLimit={alertRule.consecutiveAbsentDays}
                  onQuickSendWarning={handleQuickWarning}
                />
              )}

              {section === 'alerts' && (
                <StaffParentAlerts
                  actor={actor}
                  parents={parents}
                  links={visibleLinks}
                  logs={visibleLogs}
                  seedAlertLogs={alertLogs}
                  thresholdPct={campusSettings.shortageThresholdPct}
                  onToast={onToast}
                />
              )}

              {section === 'reports' && (
                <StaffWarningsAndAnalytics
                  mode="reports"
                  students={visibleStudents}
                  logs={visibleLogs}
                  thresholdPct={campusSettings.shortageThresholdPct}
                  consecutiveLimit={alertRule.consecutiveAbsentDays}
                  onQuickSendWarning={handleQuickWarning}
                />
              )}

              {section === 'settings' && (
                isAdmin ? (
                  <div className="space-y-6">
                    <form onSubmit={handleSettingsSave} className="surface-card space-y-5 rounded-3xl p-6">
                      <h2 className="font-display text-base font-semibold">Admin Rules, Scan Windows & Geofence</h2>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-xs font-semibold">Min Attendance %</label>
                          <input
                            type="number"
                            value={draftSettings.shortageThresholdPct}
                            onChange={(e) => setDraftSettings({ ...draftSettings, shortageThresholdPct: Number(e.target.value) })}
                            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold">Late Cutoff (HH:mm)</label>
                          <input
                            type="time"
                            value={`${String(draftSettings.lateAfterHour).padStart(2, '0')}:${String(draftSettings.lateAfterMinute).padStart(2, '0')}`}
                            onChange={(e) => {
                              const [h, m] = e.target.value.split(':').map(Number);
                              setDraftSettings({ ...draftSettings, lateAfterHour: h || 9, lateAfterMinute: m || 0 });
                            }}
                            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold">Scan Window After (min)</label>
                          <input
                            type="number"
                            value={draftSettings.scanWindowAfterMin ?? 15}
                            onChange={(e) => setDraftSettings({ ...draftSettings, scanWindowAfterMin: Number(e.target.value) })}
                            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold">DPDP Retention (days)</label>
                          <input
                            type="number"
                            value={draftSettings.retentionDaysAfterExit ?? 90}
                            onChange={(e) => setDraftSettings({ ...draftSettings, retentionDaysAfterExit: Number(e.target.value) })}
                            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      </div>

                      <GeofenceMapEditor
                        lat={draftSettings.campusLat}
                        lng={draftSettings.campusLng}
                        radiusMeters={draftSettings.geofenceRadiusMeters}
                        onChangeRadius={(radiusMeters) =>
                          setDraftSettings((prev) => ({ ...prev, geofenceRadiusMeters: radiusMeters }))
                        }
                        onUseMyGps={() => {
                          requestCurrentLocation()
                            .then((coords) => {
                              setDraftSettings((prev) => ({
                                ...prev,
                                campusLat: Number(coords.latitude.toFixed(6)),
                                campusLng: Number(coords.longitude.toFixed(6)),
                              }));
                              onToast('success', 'GPS updated', 'Campus pin moved to your current location.');
                            })
                            .catch((err) => {
                              onToast('error', 'GPS unavailable', err instanceof Error ? err.message : 'Enable location permission.');
                            });
                        }}
                      />

                      <button type="submit" className="min-h-[44px] rounded-xl bg-[#4F46E5] px-5 text-sm font-semibold text-white hover:bg-[#4338CA]">
                        Save Campus Settings
                      </button>
                    </form>

                    <div className="grid gap-6 lg:grid-cols-2">
                      <div className="surface-card rounded-3xl p-5">
                        <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                          <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                          Backup Status & Holidays
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Automated daily snapshot policy: <span className="font-semibold text-emerald-600">30-day retention</span> · Encrypted AES-256 storage.
                        </p>
                        <div className="mt-3 space-y-1.5 text-xs">
                          {holidays.map((h) => (
                            <div key={h.holidayId} className="flex justify-between rounded-lg bg-slate-100 px-3 py-2 dark:bg-slate-800">
                              <span>{h.title}</span>
                              <span className="font-mono text-slate-500">{h.startDate}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="surface-card rounded-3xl p-5">
                        <h3 className="mb-3 font-display text-sm font-semibold">Recent Audit Trail ({auditLogs.length})</h3>
                        <div className="max-h-52 space-y-2 overflow-y-auto text-xs">
                          {auditLogs.length === 0 ? (
                            <p className="text-slate-400">Corrections and security events appear here.</p>
                          ) : (
                            auditLogs.slice(0, 12).map((a) => (
                              <div key={a.auditId} className="rounded-lg bg-slate-100 p-2.5 dark:bg-slate-800">
                                <p className="font-semibold">{a.action}</p>
                                <p className="text-[11px] text-slate-500">{a.actorName} · {a.detail}</p>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="surface-card rounded-3xl p-8 text-center">
                    <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-amber-500" />
                    <h3 className="font-display text-lg font-semibold">Admin-Only Settings</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Only administrators can edit campus geofence rules, scan windows, templates, backups, and audit logs.
                    </p>
                  </div>
                )
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
