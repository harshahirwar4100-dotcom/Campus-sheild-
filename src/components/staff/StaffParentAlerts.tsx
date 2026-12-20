import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  dispatchParentAlert,
  getParentOptOutSet,
  loadAlertTemplates,
  loadLocalDeliveryLogs,
  persistLocalDeliveryLogs,
  renderAlertTemplate,
  saveAlertTemplates,
  toggleParentOptOut,
  type AlertTemplateSet,
  type LocalDeliveryRecord,
} from '../../lib/alertService';
import { computeStudentSummary } from '../../lib/analyticsUtils';
import { formatPhoneForRole } from '../../lib/portalAuth';
import type {
  AlertChannel,
  AlertLanguage,
  AlertLogRecord,
  AlertType,
  AttendanceLogRecord,
  ParentRecord,
  StudentParentLink,
  UserProfile,
} from '../../types';

interface StaffParentAlertsProps {
  actor: UserProfile;
  parents: ParentRecord[];
  links: StudentParentLink[];
  logs: AttendanceLogRecord[];
  seedAlertLogs: AlertLogRecord[];
  thresholdPct: number;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function StaffParentAlerts({
  actor,
  parents,
  links,
  logs,
  seedAlertLogs,
  thresholdPct,
  onToast,
}: StaffParentAlertsProps) {
  const [templates, setTemplates] = useState<AlertTemplateSet>(() => loadAlertTemplates());
  const [deliveryLogs, setDeliveryLogs] = useState<LocalDeliveryRecord[]>(() =>
    loadLocalDeliveryLogs(seedAlertLogs),
  );
  const [optOutNonce, setOptOutNonce] = useState(0);
  const [selectedLinkIds, setSelectedLinkIds] = useState<string[]>([]);
  const [alertType, setAlertType] = useState<AlertType>('low_attendance');
  const [lang, setLang] = useState<AlertLanguage>('en');
  const [channel, setChannel] = useState<AlertChannel>('whatsapp');
  const [sending, setSending] = useState(false);

  const optOuts = useMemo(() => getParentOptOutSet(), [optOutNonce]);

  const rows = useMemo(() => {
    return links.map((link) => {
      const parent = parents.find((p) => p.parentId === link.parentId);
      const stuLogs = logs.filter((l) => l.studentUid === link.studentUid);
      const summary = computeStudentSummary(stuLogs, thresholdPct);
      return { link, parent, pct: summary.percentage };
    });
  }, [links, parents, logs, thresholdPct]);

  const previewRow = rows.find((r) => selectedLinkIds.includes(r.link.linkId)) || rows[0];
  const previewText = previewRow
    ? renderAlertTemplate(templates, alertType, lang, {
        studentName: previewRow.link.studentName,
        studentId: previewRow.link.studentId,
        pct: previewRow.pct,
        threshold: thresholdPct,
        days: 3,
      })
    : '';

  const toggleSelect = (id: string) => {
    setSelectedLinkIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkSend = async () => {
    const targets = rows.filter((r) => selectedLinkIds.includes(r.link.linkId) && r.parent);
    if (targets.length === 0) {
      onToast('info', 'Select recipients', 'Tick one or more students to send alerts.');
      return;
    }
    setSending(true);
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    const nextLogs = [...deliveryLogs];
    try {
      for (const t of targets) {
        if (!t.parent) continue;
        const msg = renderAlertTemplate(templates, alertType, t.parent.language || lang, {
          studentName: t.link.studentName,
          studentId: t.link.studentId,
          pct: t.pct,
          threshold: thresholdPct,
          days: 3,
        });
        const res = await dispatchParentAlert({
          parent: t.parent,
          link: t.link,
          type: alertType,
          channel,
          language: t.parent.language || lang,
          message: msg,
          sentByUid: actor.uid,
          existingLogs: nextLogs,
        });
        if (res.skippedReason) {
          skipped++;
        } else if (res.record) {
          nextLogs.unshift(res.record);
          if (res.record.status === 'failed') failed++;
          else sent++;
        }
      }
      setDeliveryLogs(nextLogs);
      persistLocalDeliveryLogs(nextLogs);
      setSelectedLinkIds([]);
      onToast(
        sent > 0 ? 'success' : 'info',
        `Alerts processed: ${sent} sent`,
        `${skipped} skipped (duplicate/no consent) · ${failed} failed (retryable).`,
      );
    } finally {
      setSending(false);
    }
  };

  const handleRetryFailed = async (rec: LocalDeliveryRecord) => {
    const parent = parents.find((p) => p.parentId === rec.parentId);
    const link = links.find((l) => l.studentUid === rec.studentUid && l.parentId === rec.parentId);
    if (!parent || !link) return;
    const res = await dispatchParentAlert({
      parent: { ...parent, phone: parent.phone.replace(/0000$/, '9999') },
      link,
      type: rec.type,
      channel: rec.channel,
      language: rec.language,
      message: rec.message,
      sentByUid: actor.uid,
      existingLogs: deliveryLogs,
      allowDuplicate: true,
    });
    if (res.record) {
      const next = deliveryLogs.map((d) =>
        d.alertId === rec.alertId ? { ...res.record!, status: 'sent' as const, errorReason: undefined } : d,
      );
      setDeliveryLogs(next);
      persistLocalDeliveryLogs(next);
      onToast('success', 'Retry succeeded', `Delivered to ${rec.parentName}.`);
    }
  };

  const handleSaveTemplate = (val: string) => {
    const next: AlertTemplateSet = {
      ...templates,
      [alertType]: { ...templates[alertType], [lang]: val },
    };
    setTemplates(next);
    saveAlertTemplates(next);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#0F172A] dark:text-white">
            Parent SMS & WhatsApp Alerts
          </h2>
          <p className="text-xs text-slate-500">
            {actor.role === 'admin'
              ? 'Admin view: full parent phone numbers visible'
              : 'Teacher view: parent phone numbers masked for privacy (e.g. 98****3210)'}
          </p>
        </div>
        <button
          type="button"
          disabled={sending || selectedLinkIds.length === 0}
          onClick={handleBulkSend}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {sending ? 'Dispatching...' : `Send to Selected (${selectedLinkIds.length})`}
        </button>
      </div>

      {/* Template Editor & Live Preview */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="surface-card space-y-3 rounded-3xl p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#4F46E5]" />
            <h3 className="font-display text-sm font-semibold">Editable Bilingual Templates</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <select
              value={alertType}
              onChange={(e) => setAlertType(e.target.value as AlertType)}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="low_attendance">Below Threshold</option>
              <option value="absent_today">Absent Today</option>
              <option value="consecutive_absent">Absent 3+ Days</option>
              <option value="weekly_report">Weekly Sunday Report</option>
            </select>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as AlertChannel)}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="whatsapp">WhatsApp Business API</option>
              <option value="sms">MSG91 SMS</option>
              <option value="email">Email</option>
            </select>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as AlertLanguage)}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="en">English (EN)</option>
              <option value="hi">Hindi (HI)</option>
            </select>
          </div>
          <textarea
            value={templates[alertType][lang]}
            onChange={(e) => handleSaveTemplate(e.target.value)}
            rows={3}
            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900"
          />
          <p className="text-[11px] text-slate-400">
            Tokens: [Student Name], [Student ID], [Pct], [Threshold], [Days]
          </p>
        </div>

        <div className="surface-card flex flex-col justify-between rounded-3xl p-5 lg:col-span-5">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <Eye className="h-4 w-4 text-[#10B981]" />
              Live Message Preview
            </div>
            <div className="rounded-2xl bg-emerald-500/10 p-4 text-xs leading-relaxed text-[#0F172A] dark:text-emerald-100">
              {previewText || 'Select a student below to preview.'}
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            Duplicate alerts blocked per student/day · Consent required
          </div>
        </div>
      </div>

      {/* Bulk Select Recipient Table */}
      <div className="surface-card overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-[#4F46E5]" />
            Linked Parents & Consent ({rows.length})
          </div>
          <button
            type="button"
            onClick={() => setSelectedLinkIds(rows.filter((r) => r.pct < thresholdPct).map((r) => r.link.linkId))}
            className="text-xs font-semibold text-[#4F46E5] hover:underline"
          >
            Select all below {thresholdPct}%
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-900/60">
              <tr>
                <th className="px-4 py-3">Sel</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Parent / Guardian</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Rate</th>
                <th className="px-4 py-3">Consent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map(({ link, parent, pct }) => {
                const isOptedOut = parent ? optOuts.has(parent.parentId) : false;
                const allowed = Boolean(parent?.consentGiven && !isOptedOut);
                return (
                  <tr key={link.linkId}>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedLinkIds.includes(link.linkId)}
                        disabled={!allowed}
                        onChange={() => toggleSelect(link.linkId)}
                        className="h-4 w-4 rounded accent-[#4F46E5]"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{link.studentName}</p>
                      <p className="font-mono text-[10px] text-slate-500">{link.studentId}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{parent?.name || link.parentName}</p>
                      <p className="text-[10px] uppercase text-slate-500">
                        {parent?.preferredChannel || 'sms'} · {parent?.language || 'en'}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {formatPhoneForRole(parent?.phone || link.parentPhone, actor.role)}
                    </td>
                    <td className={`px-4 py-3 font-mono font-semibold ${pct < thresholdPct ? 'text-rose-500' : 'text-emerald-600'}`}>
                      {pct.toFixed(0)}%
                    </td>
                    <td className="px-4 py-3">
                      {parent && (
                        <button
                          type="button"
                          onClick={() => {
                            toggleParentOptOut(parent.parentId, !isOptedOut);
                            setOptOutNonce((n) => n + 1);
                          }}
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            allowed
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {allowed ? 'Consented' : 'Opted out'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delivery Log with Retry */}
      <div className="surface-card overflow-hidden rounded-3xl">
        <div className="border-b border-slate-200/80 px-5 py-3.5 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold">Delivery Log ({deliveryLogs.length})</h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {deliveryLogs.slice(0, 15).map((log) => (
            <div key={log.alertId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
              <div className="max-w-xl">
                <p className="font-semibold">
                  {log.parentName} ({formatPhoneForRole(log.parentPhone, actor.role)}) ·{' '}
                  <span className="font-normal text-slate-500">{log.provider} · {log.language.toUpperCase()}</span>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{log.message}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${
                  log.status === 'read'
                    ? 'bg-indigo-500/10 text-indigo-700'
                    : log.status === 'sent'
                      ? 'bg-emerald-500/10 text-emerald-700'
                      : 'bg-rose-500/10 text-rose-700'
                }`}>
                  {log.status === 'read' && <CheckCircle2 className="h-3 w-3" />}
                  {log.status}
                </span>
                {log.status === 'failed' && (
                  <button
                    type="button"
                    onClick={() => handleRetryFailed(log)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 text-[10px] font-semibold text-amber-700 hover:bg-amber-500/25"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
