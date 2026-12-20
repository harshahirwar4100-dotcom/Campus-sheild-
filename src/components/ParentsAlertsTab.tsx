import React, { useMemo, useState } from 'react';
import {
  Bell,
  Loader2,
  Search,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  buildBilingualAlertMessage,
  saveAlertRule,
  sendParentAlert,
} from '../lib/parentService';
import { computeStudentSummary } from '../lib/analyticsUtils';
import type {
  AlertFrequency,
  AlertLogRecord,
  AlertRuleRecord,
  AlertType,
  AttendanceLogRecord,
  ParentAuditLogRecord,
  ParentRecord,
  StudentParentLink,
  UserProfile,
} from '../types';

interface ParentsAlertsTabProps {
  actor: UserProfile;
  isAdmin: boolean;
  parents: ParentRecord[];
  links: StudentParentLink[];
  alertLogs: AlertLogRecord[];
  auditLogs: ParentAuditLogRecord[];
  alertRule: AlertRuleRecord;
  allLogs: AttendanceLogRecord[];
  onRefreshParents: () => void;
  onRefreshAlertRule: (rule: AlertRuleRecord) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function ParentsAlertsTab({
  actor,
  isAdmin,
  parents,
  links,
  alertLogs,
  auditLogs,
  alertRule,
  allLogs,
  onRefreshParents,
  onRefreshAlertRule,
  onToast,
}: ParentsAlertsTabProps) {
  const [searchText, setSearchText] = useState('');
  const [threshold, setThreshold] = useState(String(alertRule.thresholdPercent));
  const [consecutiveDays, setConsecutiveDays] = useState(String(alertRule.consecutiveAbsentDays));
  const [frequency, setFrequency] = useState<AlertFrequency>(alertRule.frequency);
  const [ruleActive, setRuleActive] = useState(alertRule.active);
  const [savingRule, setSavingRule] = useState(false);

  // Composer state
  const [composeTarget, setComposeTarget] = useState<{
    parent: ParentRecord;
    link: StudentParentLink;
    pct: number;
  } | null>(null);
  const [alertType, setAlertType] = useState<AlertType>('low_attendance');
  const [alertMsg, setAlertMsg] = useState('');
  const [sendingAlert, setSendingAlert] = useState(false);

  React.useEffect(() => {
    setThreshold(String(alertRule.thresholdPercent));
    setConsecutiveDays(String(alertRule.consecutiveAbsentDays));
    setFrequency(alertRule.frequency);
    setRuleActive(alertRule.active);
  }, [alertRule]);

  const filteredParents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return parents;
    return parents.filter((p) => {
      const childLinks = links.filter((l) => l.parentId === p.parentId);
      const childMatch = childLinks.some(
        (l) =>
          l.studentName.toLowerCase().includes(q) ||
          l.studentId.toLowerCase().includes(q),
      );
      return (
        p.name.toLowerCase().includes(q) ||
        p.phone.includes(q) ||
        p.email.toLowerCase().includes(q) ||
        childMatch
      );
    });
  }, [parents, links, searchText]);

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRule(true);
    try {
      const next = {
        thresholdPercent: Number(threshold),
        consecutiveAbsentDays: Number(consecutiveDays),
        frequency,
        active: ruleActive,
      };
      await saveAlertRule(actor.uid, next);
      onRefreshAlertRule({
        ruleId: 'default',
        ...next,
        updatedByUid: actor.uid,
      });
      onToast('success', 'Alert rules updated', `Threshold ${next.thresholdPercent}% · ${next.consecutiveAbsentDays} absent days.`);
    } catch (err) {
      onToast('error', 'Failed to save rule', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingRule(false);
    }
  };

  const openComposer = (parent: ParentRecord, link: StudentParentLink) => {
    const sLogs = allLogs.filter((l) => l.studentUid === link.studentUid);
    const pct = computeStudentSummary(sLogs, alertRule.thresholdPercent).percentage;
    const defaultType: AlertType = pct < alertRule.thresholdPercent ? 'low_attendance' : 'weekly_report';
    setAlertType(defaultType);
    setAlertMsg(
      buildBilingualAlertMessage({
        type: defaultType,
        studentName: link.studentName,
        studentId: link.studentId,
        attendancePct: pct,
        language: parent.language,
        thresholdPct: alertRule.thresholdPercent,
        consecutiveDays: alertRule.consecutiveAbsentDays,
      }),
    );
    setComposeTarget({ parent, link, pct });
  };

  const handleAlertTypeChange = (type: AlertType) => {
    setAlertType(type);
    if (!composeTarget) return;
    setAlertMsg(
      buildBilingualAlertMessage({
        type,
        studentName: composeTarget.link.studentName,
        studentId: composeTarget.link.studentId,
        attendancePct: composeTarget.pct,
        language: composeTarget.parent.language,
        thresholdPct: alertRule.thresholdPercent,
        consecutiveDays: alertRule.consecutiveAbsentDays,
      }),
    );
  };

  const handleSendAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTarget || !alertMsg.trim()) return;
    setSendingAlert(true);
    try {
      await sendParentAlert({
        actorUid: actor.uid,
        studentUid: composeTarget.link.studentUid,
        studentId: composeTarget.link.studentId,
        studentName: composeTarget.link.studentName,
        parent: composeTarget.parent,
        type: alertType,
        message: alertMsg.trim(),
      });
      setComposeTarget(null);
      onRefreshParents();
      onToast(
        'success',
        'Alert logged & queued',
        `Sent to ${composeTarget.parent.name} via ${composeTarget.parent.preferredChannel.toUpperCase()}.`,
      );
    } catch (err) {
      onToast('error', 'Failed to send alert', err instanceof Error ? err.message : undefined);
    } finally {
      setSendingAlert(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Alert Rules Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleSaveRule} className="surface-card space-y-4 rounded-3xl p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
              Alert Rules
            </h3>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={ruleActive}
                onChange={(e) => setRuleActive(e.target.checked)}
                className="h-4 w-4 accent-[#4F46E5]"
              />
              Active
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                Shortage Threshold (%)
              </label>
              <input
                type="number"
                min={10}
                max={100}
                disabled={!isAdmin}
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                Consecutive Absent Days
              </label>
              <input
                type="number"
                min={1}
                max={30}
                disabled={!isAdmin}
                value={consecutiveDays}
                onChange={(e) => setConsecutiveDays(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              Frequency
            </label>
            <select
              disabled={!isAdmin}
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as AlertFrequency)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="instant">Instant (on absence / below threshold)</option>
              <option value="daily">Daily digest</option>
              <option value="weekly">Weekly summary report</option>
            </select>
          </div>
          {isAdmin && (
            <button
              type="submit"
              disabled={savingRule}
              className="flex min-h-[44px] w-full items-center justify-center rounded-2xl bg-[#0F172A] text-xs font-semibold text-white transition hover:bg-[#1E293B] dark:bg-[#4F46E5]"
            >
              {savingRule ? 'Saving...' : 'Save Alert Rule'}
            </button>
          )}
        </form>

        {/* Recent Alert Logs */}
        <div className="surface-card rounded-3xl p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-[#0F172A] dark:text-white">
              <Bell className="h-4 w-4 text-[#4F46E5]" />
              Recent Parent Alerts ({alertLogs.length})
            </h3>
          </div>
          {alertLogs.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No parent alerts sent yet. Use “Send Alert” on any parent contact below.
            </p>
          ) : (
            <div className="max-h-60 divide-y divide-slate-200/70 overflow-y-auto text-xs dark:divide-slate-800">
              {alertLogs.slice(0, 12).map((a) => (
                <div key={a.alertId} className="space-y-1 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0F172A] dark:text-white">
                      {a.parentName} (+91 {a.parentPhone}) · {a.studentName}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-600 uppercase dark:text-emerald-400">
                      {a.channel} · {a.status}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{a.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Linked Parents & Siblings Directory */}
      <div className="surface-card rounded-3xl p-6">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h3 className="flex items-center gap-2 font-display text-base font-semibold text-[#0F172A] dark:text-white">
            <Users className="h-4 w-4 text-[#4F46E5]" />
            Parents & Sibling Links ({filteredParents.length})
          </h3>
          <div className="relative sm:max-w-xs sm:flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search parent, phone, or student..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-4 pl-10 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>

        {filteredParents.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No parent contacts registered yet. Students add Father/Mother/Guardian details during registration.
          </p>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {filteredParents.map((parent) => {
              const pLinks = links.filter((l) => l.parentId === parent.parentId);
              return (
                <div key={parent.parentId} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                      {parent.name} ·{' '}
                      <span className="font-mono text-xs font-medium text-slate-600 dark:text-slate-300">
                        +91 {parent.phone}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {parent.relation}
                      {parent.occupation ? ` · ${parent.occupation}` : ''} ·{' '}
                      {parent.preferredChannel.toUpperCase()} ·{' '}
                      {parent.language === 'hi' ? 'Hindi' : 'English'} ·{' '}
                      {parent.consentGiven ? 'Consent verified' : 'No consent'}
                    </p>
                    {pLinks.length > 0 && (
                      <p className="mt-1 text-xs text-[#4F46E5] dark:text-indigo-300">
                        Linked ({pLinks.length}):{' '}
                        {pLinks.map((l) => `${l.studentName} (${l.studentId}${l.isPrimary ? ' · Primary' : ''})`).join(', ')}
                      </p>
                    )}
                  </div>

                  {pLinks[0] && (
                    <button
                      type="button"
                      disabled={!parent.consentGiven}
                      onClick={() => openComposer(parent, pLinks[0])}
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white transition hover:bg-[#4338CA] disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Alert
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Audit Log */}
      {isAdmin && (
        <div className="surface-card rounded-3xl p-6">
          <h3 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-[#0F172A] dark:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Parent Contact & Link Audit Log
          </h3>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All parent contact creations and sibling link events are logged here automatically.
            </p>
          ) : (
            <div className="max-h-52 divide-y divide-slate-200/70 overflow-y-auto text-xs dark:divide-slate-800">
              {auditLogs.slice(0, 20).map((aud) => (
                <div key={aud.auditId} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="truncate text-[#0F172A] dark:text-slate-200">{aud.summary}</span>
                  <span className="shrink-0 font-mono text-[10px] uppercase text-slate-500">
                    {aud.entityType} · {aud.action}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Alert Composer Modal */}
      {composeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 p-4 backdrop-blur-sm">
          <form onSubmit={handleSendAlert} className="surface-card w-full max-w-md space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
                Send Parent Alert
              </h3>
              <button
                type="button"
                onClick={() => setComposeTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              To: {composeTarget.parent.name} (+91 {composeTarget.parent.phone}) · {composeTarget.parent.preferredChannel.toUpperCase()} · {composeTarget.parent.language === 'hi' ? 'Hindi' : 'English'}
            </p>
            <select
              value={alertType}
              onChange={(e) => handleAlertTypeChange(e.target.value as AlertType)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="low_attendance">Low Attendance Alert</option>
              <option value="absent_today">Absent Today</option>
              <option value="consecutive_absent">Consecutive Absent Days</option>
              <option value="weekly_report">Weekly Report</option>
            </select>
            <textarea
              rows={4}
              value={alertMsg}
              onChange={(e) => setAlertMsg(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setComposeTarget(null)}
                className="min-h-[42px] rounded-xl px-4 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingAlert}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-5 text-xs font-semibold text-white hover:bg-[#4338CA]"
              >
                {sendingAlert ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Send Alert
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
