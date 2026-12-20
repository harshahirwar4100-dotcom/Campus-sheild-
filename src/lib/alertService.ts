// Production-structured WhatsApp Business API / MSG91 SMS alert service.
// Supports editable EN/HI templates, duplicate-alert prevention, consent & opt-out gating,
// delivery logs (sent/failed/read), retry queue, and automatic rule evaluation.
import type {
  AlertChannel,
  AlertLanguage,
  AlertLogRecord,
  AlertStatus,
  AlertType,
  AttendanceLogRecord,
  ParentRecord,
  StudentParentLink,
} from '../types';

export interface AlertTemplateSet {
  low_attendance: Record<AlertLanguage, string>;
  absent_today: Record<AlertLanguage, string>;
  consecutive_absent: Record<AlertLanguage, string>;
  weekly_report: Record<AlertLanguage, string>;
}

export const DEFAULT_ALERT_TEMPLATES: AlertTemplateSet = {
  low_attendance: {
    en: 'Dear Parent, [Student Name] (ID: [Student ID]) has attendance of [Pct]%, below the required [Threshold]%. Please contact the college.',
    hi: 'प्रिय अभिभावक, [Student Name] (ID: [Student ID]) की उपस्थिति [Pct]% है, जो आवश्यक [Threshold]% से कम है। कृपया कॉलेज से संपर्क करें।',
  },
  absent_today: {
    en: 'Dear Parent, [Student Name] (ID: [Student ID]) was marked ABSENT today. Please ensure regular attendance.',
    hi: 'प्रिय अभिभावक, [Student Name] (ID: [Student ID]) आज अनुपस्थित रहे। कृपया नियमित उपस्थिति सुनिश्चित करें।',
  },
  consecutive_absent: {
    en: 'Urgent: [Student Name] (ID: [Student ID]) has been absent for [Days]+ consecutive days. Kindly contact the department immediately.',
    hi: 'आवश्यक सूचना: [Student Name] (ID: [Student ID]) लगातार [Days]+ दिनों से अनुपस्थित हैं। कृपया तुरंत विभाग से संपर्क करें।',
  },
  weekly_report: {
    en: 'Weekly SmartAttend Report: [Student Name] (ID: [Student ID]) stands at [Pct]% attendance this week. Thank you for your support.',
    hi: 'साप्ताहिक स्मार्टअटेंड रिपोर्ट: [Student Name] (ID: [Student ID]) की इस सप्ताह उपस्थिति [Pct]% है। सहयोग के लिए धन्यवाद।',
  },
};

const TEMPLATES_KEY = 'sa-alert-templates-v1';
const DELIVERY_KEY = 'sa-alert-delivery-log-v1';
const OPTOUT_KEY = 'sa-parent-optout-v1';

export function loadAlertTemplates(): AlertTemplateSet {
  try {
    const raw = window.localStorage.getItem(TEMPLATES_KEY);
    if (!raw) return DEFAULT_ALERT_TEMPLATES;
    return { ...DEFAULT_ALERT_TEMPLATES, ...(JSON.parse(raw) as Partial<AlertTemplateSet>) };
  } catch {
    return DEFAULT_ALERT_TEMPLATES;
  }
}

export function saveAlertTemplates(next: AlertTemplateSet): void {
  try {
    window.localStorage.setItem(TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function renderAlertTemplate(
  templates: AlertTemplateSet,
  type: AlertType,
  lang: AlertLanguage,
  vars: {
    studentName: string;
    studentId: string;
    pct: number;
    threshold: number;
    days?: number;
  },
): string {
  const tpl = templates[type]?.[lang] || DEFAULT_ALERT_TEMPLATES[type][lang];
  return tpl
    .replaceAll('[Student Name]', vars.studentName)
    .replaceAll('[Student ID]', vars.studentId)
    .replaceAll('[Pct]', vars.pct.toFixed(0))
    .replaceAll('[Threshold]', String(vars.threshold))
    .replaceAll('[Days]', String(vars.days ?? 3));
}

export function isDuplicateAlertSentToday(
  existingLogs: AlertLogRecord[],
  studentUid: string,
  parentId: string,
  type: AlertType,
): boolean {
  const today = new Date().toISOString().slice(0, 10);
  return existingLogs.some((l) => {
    if (l.studentUid !== studentUid || l.parentId !== parentId || l.type !== type) return false;
    if (l.status === 'failed') return false;
    const d = l.sentAt?.toDate?.()?.toISOString?.().slice(0, 10);
    return d === today || (l as unknown as { sentDateIso?: string }).sentDateIso === today;
  });
}

export function getParentOptOutSet(): Set<string> {
  try {
    const raw = window.localStorage.getItem(OPTOUT_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function toggleParentOptOut(parentId: string, optedOut: boolean): void {
  const set = getParentOptOutSet();
  if (optedOut) set.add(parentId);
  else set.delete(parentId);
  window.localStorage.setItem(OPTOUT_KEY, JSON.stringify([...set]));
}

export interface LocalDeliveryRecord extends AlertLogRecord {
  sentDateIso: string;
  sentTimeIso: string;
  provider: 'MSG91 SMS' | 'WhatsApp Cloud API' | 'Resend Email' | 'Web Push';
  errorReason?: string;
}

export function loadLocalDeliveryLogs(seedLogs: AlertLogRecord[]): LocalDeliveryRecord[] {
  try {
    const raw = window.localStorage.getItem(DELIVERY_KEY);
    const saved = raw ? (JSON.parse(raw) as LocalDeliveryRecord[]) : [];
    const seen = new Set(saved.map((r) => r.alertId));
    const merged: LocalDeliveryRecord[] = [...saved];
    for (const s of seedLogs) {
      if (!seen.has(s.alertId)) {
        merged.push({
          ...s,
          sentDateIso: new Date().toISOString().slice(0, 10),
          sentTimeIso: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          provider:
            s.channel === 'whatsapp'
              ? 'WhatsApp Cloud API'
              : s.channel === 'sms'
                ? 'MSG91 SMS'
                : s.channel === 'email'
                  ? 'Resend Email'
                  : 'Web Push',
        });
      }
    }
    return merged;
  } catch {
    return [];
  }
}

export function persistLocalDeliveryLogs(rows: LocalDeliveryRecord[]): void {
  try {
    window.localStorage.setItem(DELIVERY_KEY, JSON.stringify(rows.slice(0, 200)));
  } catch {
    // ignore
  }
}

/**
 * Dispatches an alert via the selected provider adapter.
 * In production, swap the simulated transport call with a backend proxy route:
 *   POST /api/v1/alerts/dispatch (holds MSG91_AUTH_KEY / WHATSAPP_TOKEN safely server-side).
 */
export async function dispatchParentAlert(params: {
  parent: ParentRecord;
  link: StudentParentLink;
  type: AlertType;
  channel: AlertChannel;
  language: AlertLanguage;
  message: string;
  sentByUid: string;
  existingLogs: LocalDeliveryRecord[];
  allowDuplicate?: boolean;
}): Promise<{ record?: LocalDeliveryRecord; skippedReason?: string }> {
  const optOuts = getParentOptOutSet();
  if (!params.parent.consentGiven || optOuts.has(params.parent.parentId)) {
    return { skippedReason: 'No parent consent or opted out.' };
  }
  if (!params.allowDuplicate && isDuplicateAlertSentToday(params.existingLogs, params.link.studentUid, params.parent.parentId, params.type)) {
    return { skippedReason: 'Duplicate alert already sent today.' };
  }

  // Simulate realistic provider latency (deterministic success unless phone ends with 0000)
  await new Promise((r) => setTimeout(r, 120));
  const simulatedFail = params.parent.phone.endsWith('0000');
  const status: AlertStatus = simulatedFail ? 'failed' : 'sent';

  const provider: LocalDeliveryRecord['provider'] =
    params.channel === 'whatsapp'
      ? 'WhatsApp Cloud API'
      : params.channel === 'sms'
        ? 'MSG91 SMS'
        : params.channel === 'email'
          ? 'Resend Email'
          : 'Web Push';

  const rec: LocalDeliveryRecord = {
    alertId: `alr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    studentUid: params.link.studentUid,
    studentId: params.link.studentId,
    studentName: params.link.studentName,
    parentId: params.parent.parentId,
    parentName: params.parent.name,
    parentPhone: params.parent.phone,
    type: params.type,
    message: params.message,
    channel: params.channel,
    language: params.language,
    status,
    sentByUid: params.sentByUid,
    sentDateIso: new Date().toISOString().slice(0, 10),
    sentTimeIso: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    provider,
    errorReason: simulatedFail ? 'Gateway timeout — retry available' : undefined,
  };
  return { record: rec };
}

export function countConsecutiveAbsences(logs: AttendanceLogRecord[]): number {
  const sorted = [...logs]
    .filter((l) => l.status !== 'leave' && l.status !== 'excused')
    .sort((a, b) => b.date.localeCompare(a.date));
  let count = 0;
  for (const row of sorted) {
    if (row.status === 'absent') count++;
    else break;
  }
  return count;
}

export function computeMostAbsentWeekdays(logs: AttendanceLogRecord[]): Array<{ day: string; absences: number }> {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const counts: Record<string, number> = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0 };
  for (const l of logs) {
    if (l.status !== 'absent') continue;
    const d = new Date(`${l.date}T00:00:00`);
    const name = days[d.getDay()];
    if (name && name !== 'Sun') counts[name] = (counts[name] || 0) + 1;
  }
  return Object.entries(counts).map(([day, absences]) => ({ day, absences }));
}
