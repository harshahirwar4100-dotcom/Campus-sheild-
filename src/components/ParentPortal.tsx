import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Phone,
  Users,
} from 'lucide-react';
import { ProgressRing } from './ProgressRing';
import { computeStudentSummary } from '../lib/analyticsUtils';
import {
  linkParentAccountByPhone,
  normalizeIndianPhone,
} from '../lib/parentService';
import type {
  AlertLogRecord,
  AttendanceLogRecord,
  ParentRecord,
  StudentParentLink,
  UserProfile,
} from '../types';

interface ParentPortalProps {
  actor: UserProfile;
  isAdminPreview: boolean;
  allParents: ParentRecord[];
  allLinks: StudentParentLink[];
  allLogs: AttendanceLogRecord[];
  allAlertLogs: AlertLogRecord[];
  thresholdPercent: number;
  onRefreshParents: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function ParentPortal({
  actor,
  isAdminPreview,
  allParents,
  allLinks,
  allLogs,
  allAlertLogs,
  thresholdPercent,
  onRefreshParents,
  onToast,
}: ParentPortalProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [linking, setLinking] = useState(false);

  const myParent = useMemo(
    () =>
      allParents.find((p) => p.userUid === actor.uid) ||
      (isAdminPreview ? allParents[0] || null : null),
    [allParents, actor.uid, isAdminPreview],
  );

  const linkedChildren = useMemo(() => {
    if (!myParent) return [];
    return allLinks.filter((l) => l.parentId === myParent.parentId);
  }, [allLinks, myParent]);

  const handleLinkPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinking(true);
    try {
      const linked = await linkParentAccountByPhone(actor.uid, phoneInput);
      if (linked) {
        onRefreshParents();
        onToast('success', 'Parent profile linked', `Connected to ${linked.name} (+91 ${linked.phone}).`);
        setPhoneInput('');
      }
    } catch (err) {
      onToast('error', 'Could not link phone', err instanceof Error ? err.message : undefined);
    } finally {
      setLinking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#0F172A] dark:text-white">
            Parent Portal
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {myParent
              ? `${myParent.name} · +91 ${myParent.phone} · ${myParent.preferredChannel.toUpperCase()} · ${myParent.language === 'hi' ? 'Hindi' : 'English'}`
              : 'Link your registered 10-digit mobile number to view your linked children'}
          </p>
        </div>
      </div>

      {!myParent ? (
        <form onSubmit={handleLinkPhone} className="surface-card mx-auto max-w-md space-y-4 rounded-3xl p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#4F46E5]/10 text-[#4F46E5] dark:bg-[#4F46E5]/20 dark:text-indigo-300">
            <Phone className="h-6 w-6" />
          </div>
          <h3 className="font-display text-lg font-semibold text-[#0F172A] dark:text-white">
            Link Parent Phone Number
          </h3>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Enter the 10-digit Indian mobile number submitted during student registration to securely connect your children’s attendance (siblings share one account).
          </p>
          <input
            type="tel"
            maxLength={10}
            required
            value={phoneInput}
            onChange={(e) => setPhoneInput(normalizeIndianPhone(e.target.value))}
            placeholder="9876543210"
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center font-mono text-base tracking-wider text-[#0F172A] outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={linking || phoneInput.length !== 10}
            className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#4F46E5] text-sm font-semibold text-white transition hover:bg-[#4338CA] disabled:opacity-50"
          >
            {linking ? 'Linking...' : 'Connect Linked Children'}
          </button>
        </form>
      ) : (
        <div className="space-y-6">
          {linkedChildren.length === 0 ? (
            <div className="surface-card rounded-3xl p-8 text-center">
              <Users className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No students are linked to this parent record yet.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {linkedChildren.map((link) => {
                const childLogs = allLogs.filter((l) => l.studentUid === link.studentUid);
                const summary = computeStudentSummary(childLogs, thresholdPercent);
                const childAlerts = allAlertLogs.filter(
                  (a) => a.studentUid === link.studentUid && a.parentId === myParent.parentId,
                );

                return (
                  <div key={link.linkId} className="surface-card space-y-5 rounded-3xl p-6">
                    <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                      <div className="text-center sm:text-left">
                        <p className="text-xs font-medium text-[#4F46E5] dark:text-indigo-300">
                          {link.studentId} · {link.isPrimary ? 'Primary alert contact' : link.relation}
                        </p>
                        <h3 className="mt-1 font-display text-xl font-semibold text-[#0F172A] dark:text-white">
                          {link.studentName}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {summary.presentDays} present · {summary.lateDays} late · {summary.absentDays} absent · {summary.streak}d streak
                        </p>
                      </div>
                      <ProgressRing value={summary.percentage} threshold={thresholdPercent} size={118} strokeWidth={10} />
                    </div>

                    {summary.belowThreshold && (
                      <div className="flex items-start gap-2.5 rounded-2xl bg-amber-500/12 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          {myParent.language === 'hi'
                            ? `उपस्थिति ${thresholdPercent}% से कम है। अगले ${summary.classesNeededFor75} क्लास लगातार अटेंड करना ज़रूरी है।`
                            : `Attendance is below ${thresholdPercent}%. ${summary.classesNeededFor75} consecutive class${summary.classesNeededFor75 === 1 ? '' : 'es'} needed to recover.`}
                        </span>
                      </div>
                    )}

                    {/* Recent attendance rows */}
                    <div>
                      <h4 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Recent Sessions
                      </h4>
                      {childLogs.length === 0 ? (
                        <p className="text-xs text-slate-400">No attendance logged yet.</p>
                      ) : (
                        <div className="divide-y divide-slate-200/70 text-xs dark:divide-slate-800">
                          {childLogs.slice(0, 4).map((log) => (
                            <div key={log.logId} className="flex items-center justify-between py-2.5">
                              <span className="truncate font-medium text-[#0F172A] dark:text-white">
                                {log.courseCode} · {log.date} · {log.timeLabel}
                              </span>
                              <span
                                className={`font-semibold uppercase ${
                                  log.status === 'present'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : log.status === 'late'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {log.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Recent alerts sent */}
                    <div>
                      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <Bell className="h-3.5 w-3.5" />
                        Alerts Received ({childAlerts.length})
                      </h4>
                      {childAlerts.length === 0 ? (
                        <p className="text-xs text-slate-400">No alerts sent for this student yet.</p>
                      ) : (
                        <div className="space-y-2">
                          {childAlerts.slice(0, 3).map((a) => (
                            <div key={a.alertId} className="rounded-xl bg-slate-100/80 p-3 text-xs dark:bg-slate-800/60">
                              <p className="text-[#0F172A] dark:text-white">{a.message}</p>
                              <p className="mt-1 text-[11px] text-slate-500 uppercase">
                                {a.channel} · {a.status} · {a.type.replace('_', ' ')}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
