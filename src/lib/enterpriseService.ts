// Enterprise modules storage & workflow helpers for SmartAttend:
// DPDP Act 2023 consents, attendance edit history, leave requests, holiday calendar,
// rotating 30s QR tokens, manual approval fallbacks, notification preferences, and audit trail.
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { getPlatformLabel } from './deviceService';
import type {
  AttendanceEditRecord,
  AttendanceStatus,
  AuditLogRecord,
  ConsentRecord,
  EditReason,
  HolidayRecord,
  LeaveRequestRecord,
  LeaveStatus,
  LeaveType,
  ManualApprovalRequest,
  NotificationPreferences,
  UserRole,
} from '../types';

const KEYS = {
  consents: 'sa-consents-v1',
  edits: 'sa-attendance-edits-v1',
  leaves: 'sa-leave-requests-v1',
  holidays: 'sa-holidays-v1',
  audit: 'sa-audit-trail-v1',
  manualApprovals: 'sa-manual-approvals-v1',
  notifPrefs: 'sa-notif-prefs-v1',
};

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

export const EDIT_REASON_LABELS: Record<EditReason, string> = {
  camera_failure: 'Camera failure',
  late_entry: 'Late entry',
  medical: 'Medical reason',
  official_duty: 'Official duty / event',
  other: 'Other',
};

// --- DPDP Act 2023 Consents ---
export function loadConsents(userUid?: string): ConsentRecord[] {
  const all = readJson<ConsentRecord[]>(KEYS.consents, []);
  return userUid ? all.filter((c) => c.userUid === userUid) : all;
}

export function saveConsent(params: {
  userUid: string;
  type: ConsentRecord['type'];
  isMinor: boolean;
  guardianName?: string;
}): ConsentRecord {
  const all = readJson<ConsentRecord[]>(KEYS.consents, []);
  const rec: ConsentRecord = {
    consentId: `cns_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userUid: params.userUid,
    type: params.type,
    version: 'DPDP-2023-v1.0',
    isMinor: params.isMinor,
    guardianName: params.guardianName,
    acceptedAtIso: new Date().toISOString(),
  };
  writeJson(KEYS.consents, [rec, ...all]);
  return rec;
}

export async function withdrawConsentAndPurgeBiometrics(uid: string, actorName: string): Promise<void> {
  const all = readJson<ConsentRecord[]>(KEYS.consents, []).map((c) =>
    c.userUid === uid && !c.withdrawnAtIso
      ? { ...c, withdrawnAtIso: new Date().toISOString() }
      : c,
  );
  writeJson(KEYS.consents, all);

  try {
    await updateDoc(doc(db, 'users', uid), {
      faceEnrolled: false,
      enrollmentCount: 0,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'studentPrivate', uid), {
      faceEmbeddingsEncrypted: '',
      embeddingHash: '',
      enrollmentCount: 0,
      isEnrolled: false,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Allow local state cleanup even if offline
  }

  appendAuditLog({
    actorUid: uid,
    actorName,
    actorRole: 'student',
    category: 'privacy',
    action: 'Biometric consent withdrawn',
    detail: 'Deleted encrypted face embeddings and revoked biometric processing consent (DPDP Act 2023).',
  });
}

// --- Attendance Edits Timeline ---
export function loadAttendanceEdits(logId?: string): AttendanceEditRecord[] {
  const all = readJson<AttendanceEditRecord[]>(KEYS.edits, []);
  return logId ? all.filter((e) => e.logId === logId) : all;
}

export function appendAttendanceEdit(params: {
  logId: string;
  studentUid: string;
  studentName: string;
  courseCode: string;
  date: string;
  oldStatus: AttendanceStatus;
  newStatus: AttendanceStatus;
  reason: EditReason;
  note: string;
  editedByUid: string;
  editedByName: string;
  actorRole: UserRole;
}): AttendanceEditRecord {
  const all = readJson<AttendanceEditRecord[]>(KEYS.edits, []);
  const rec: AttendanceEditRecord = {
    editId: `edt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    logId: params.logId,
    studentUid: params.studentUid,
    studentName: params.studentName,
    courseCode: params.courseCode,
    date: params.date,
    oldStatus: params.oldStatus,
    newStatus: params.newStatus,
    reason: params.reason,
    note: params.note.trim(),
    editedByUid: params.editedByUid,
    editedByName: params.editedByName,
    deviceInfo: getPlatformLabel(),
    editedAtIso: new Date().toISOString(),
  };
  writeJson(KEYS.edits, [rec, ...all]);
  appendAuditLog({
    actorUid: params.editedByUid,
    actorName: params.editedByName,
    actorRole: params.actorRole,
    category: 'edit',
    action: `Attendance edited (${params.courseCode})`,
    detail: `${params.studentName} · ${params.date}: ${params.oldStatus.toUpperCase()} -> ${params.newStatus.toUpperCase()} (${EDIT_REASON_LABELS[params.reason]})`,
  });
  return rec;
}

// --- Leave Requests ---
export function loadLeaveRequests(): LeaveRequestRecord[] {
  return readJson<LeaveRequestRecord[]>(KEYS.leaves, []);
}

export function submitLeaveRequest(params: {
  studentUid: string;
  studentId: string;
  studentName: string;
  courseCode: string;
  startDate: string;
  endDate: string;
  type: LeaveType;
  reason: string;
  documentName?: string;
  documentDataUrl?: string;
}): LeaveRequestRecord {
  const s = new Date(params.startDate);
  const e = new Date(params.endDate);
  const dayCount = Math.max(1, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  const nowIso = new Date().toISOString();
  const rec: LeaveRequestRecord = {
    leaveId: `lv_${Date.now()}`,
    ...params,
    dayCount,
    status: 'pending',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
  writeJson(KEYS.leaves, [rec, ...loadLeaveRequests()]);
  appendAuditLog({
    actorUid: params.studentUid,
    actorName: params.studentName,
    actorRole: 'student',
    category: 'leave',
    action: 'Leave requested',
    detail: `${params.type} · ${params.startDate} to ${params.endDate} (${dayCount}d)`,
  });
  return rec;
}

export function updateLeaveStatus(params: {
  leaveId: string;
  nextStatus: LeaveStatus;
  comment: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
}): LeaveRequestRecord | null {
  const all = loadLeaveRequests();
  let updated: LeaveRequestRecord | null = null;
  const next = all.map((lv) => {
    if (lv.leaveId !== params.leaveId) return lv;
    updated = {
      ...lv,
      status: params.nextStatus,
      teacherComment: params.actorRole === 'teacher' ? params.comment : lv.teacherComment,
      adminComment: params.actorRole === 'admin' ? params.comment : lv.adminComment,
      updatedAtIso: new Date().toISOString(),
    };
    return updated;
  });
  writeJson(KEYS.leaves, next);
  if (updated) {
    appendAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      category: 'leave',
      action: `Leave ${params.nextStatus.replace('_', ' ')}`,
      detail: `${(updated as LeaveRequestRecord).studentName} · ${params.comment || 'No comment'}`,
    });
  }
  return updated;
}

// --- Holiday Calendar ---
const DEFAULT_HOLIDAYS: HolidayRecord[] = [
  {
    holidayId: 'hol_rep_2026',
    title: 'Republic Day',
    startDate: '2026-01-26',
    endDate: '2026-01-26',
    category: 'holiday',
    createdByName: 'System',
  },
  {
    holidayId: 'hol_holi_2026',
    title: 'Holi Break',
    startDate: '2026-03-04',
    endDate: '2026-03-04',
    category: 'holiday',
    createdByName: 'System',
  },
  {
    holidayId: 'hol_ind_2026',
    title: 'Independence Day',
    startDate: '2026-08-15',
    endDate: '2026-08-15',
    category: 'holiday',
    createdByName: 'System',
  },
  {
    holidayId: 'hol_winter_2026',
    title: 'Winter Break',
    startDate: '2026-12-24',
    endDate: '2026-12-31',
    category: 'no_class',
    createdByName: 'System',
  },
];

export function loadHolidays(): HolidayRecord[] {
  const existing = readJson<HolidayRecord[] | null>(KEYS.holidays, null);
  if (!existing) {
    writeJson(KEYS.holidays, DEFAULT_HOLIDAYS);
    return DEFAULT_HOLIDAYS;
  }
  return existing;
}

export function addHoliday(params: Omit<HolidayRecord, 'holidayId'>, actorUid: string): HolidayRecord {
  const item: HolidayRecord = { holidayId: `hol_${Date.now()}`, ...params };
  writeJson(KEYS.holidays, [item, ...loadHolidays()]);
  appendAuditLog({
    actorUid,
    actorName: params.createdByName,
    actorRole: 'admin',
    category: 'settings',
    action: 'Holiday added',
    detail: `${params.title} (${params.startDate} to ${params.endDate})`,
  });
  return item;
}

export function deleteHoliday(holidayId: string): void {
  writeJson(
    KEYS.holidays,
    loadHolidays().filter((h) => h.holidayId !== holidayId),
  );
}

export function isDateHoliday(dateStr: string, holidays: HolidayRecord[]): HolidayRecord | null {
  return (
    holidays.find((h) => dateStr >= h.startDate && dateStr <= h.endDate) || null
  );
}

// --- Manual Approval Fallback ---
export function loadManualApprovals(): ManualApprovalRequest[] {
  return readJson<ManualApprovalRequest[]>(KEYS.manualApprovals, []);
}

export function submitManualApproval(params: Omit<ManualApprovalRequest, 'requestId' | 'status' | 'createdAtIso'>): ManualApprovalRequest {
  const rec: ManualApprovalRequest = {
    requestId: `map_${Date.now()}`,
    ...params,
    status: 'pending',
    createdAtIso: new Date().toISOString(),
  };
  writeJson(KEYS.manualApprovals, [rec, ...loadManualApprovals()]);
  appendAuditLog({
    actorUid: params.studentUid,
    actorName: params.studentName,
    actorRole: 'student',
    category: 'edit',
    action: 'Manual approval requested',
    detail: `${params.courseCode} after ${params.failedAttempts} failed face attempts · ${params.reason}`,
  });
  return rec;
}

export function resolveManualApproval(
  requestId: string,
  approved: boolean,
  teacherNote: string,
  actorUid: string,
  actorName: string,
  actorRole: UserRole,
): ManualApprovalRequest | null {
  const all = loadManualApprovals();
  let updated: ManualApprovalRequest | null = null;
  writeJson(
    KEYS.manualApprovals,
    all.map((r) => {
      if (r.requestId !== requestId) return r;
      updated = { ...r, status: approved ? 'approved' : 'rejected', teacherNote };
      return updated;
    }),
  );
  if (updated) {
    appendAuditLog({
      actorUid,
      actorName,
      actorRole,
      category: 'edit',
      action: `Manual approval ${approved ? 'approved' : 'rejected'}`,
      detail: `${(updated as ManualApprovalRequest).studentName} · ${(updated as ManualApprovalRequest).courseCode}`,
    });
  }
  return updated;
}

// --- Admin Audit Trail ---
export function loadAuditLogs(): AuditLogRecord[] {
  return readJson<AuditLogRecord[]>(KEYS.audit, []);
}

export function appendAuditLog(params: {
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  category: AuditLogRecord['category'];
  action: string;
  detail: string;
}): AuditLogRecord {
  const all = loadAuditLogs();
  const entry: AuditLogRecord = {
    auditId: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ...params,
    deviceInfo: getPlatformLabel(),
    timestampIso: new Date().toISOString(),
  };
  writeJson(KEYS.audit, [entry, ...all.slice(0, 299)]);
  return entry;
}

// --- Rotating 30s QR Token ---
export function createRotatingQrToken(courseId: string, courseCode: string, epochMs = Date.now()): {
  token: string;
  slot: number;
  expiresInSec: number;
} {
  const slot = Math.floor(epochMs / 30000);
  const expiresInSec = 30 - Math.floor((epochMs % 30000) / 1000);
  const sigBase = `${courseId}:${courseCode}:${slot}:SA2026`;
  let hash = 2166136261;
  for (let i = 0; i < sigBase.length; i++) {
    hash ^= sigBase.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const code = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return {
    token: `SAQR|${courseId}|${courseCode}|${slot}|${code}`,
    slot,
    expiresInSec,
  };
}

export function verifyRotatingQrToken(rawToken: string, expectedCourseId: string): {
  valid: boolean;
  reason?: string;
} {
  const parts = rawToken.trim().split('|');
  if (parts.length !== 5 || parts[0] !== 'SAQR') {
    return { valid: false, reason: 'Invalid SmartAttend QR token format.' };
  }
  const [, courseId, courseCode, slotStr, sig] = parts;
  if (courseId !== expectedCourseId) {
    return { valid: false, reason: `QR code belongs to ${courseCode}, not the selected class.` };
  }
  const currentSlot = Math.floor(Date.now() / 30000);
  const slot = Number(slotStr);
  // Allow current or immediately preceding 30s slot to absorb network/scan delay
  if (slot !== currentSlot && slot !== currentSlot - 1) {
    return { valid: false, reason: 'QR code expired (rotates every 30s). Scan the latest code on screen.' };
  }
  const expected = createRotatingQrToken(courseId, courseCode, slot * 30000).token.split('|')[4];
  if (sig !== expected) {
    return { valid: false, reason: 'QR signature mismatch.' };
  }
  return { valid: true };
}

// --- Notification Preferences & Quiet Hours ---
export const DEFAULT_NOTIF_PREFS: NotificationPreferences = {
  pushEnabled: true,
  smsEnabled: true,
  whatsappEnabled: true,
  emailEnabled: true,
  reminder10m: true,
  weeklySummary: true,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
};

export function loadNotifPrefs(): NotificationPreferences {
  return { ...DEFAULT_NOTIF_PREFS, ...readJson<Partial<NotificationPreferences>>(KEYS.notifPrefs, {}) };
}

export function saveNotifPrefs(prefs: NotificationPreferences): void {
  writeJson(KEYS.notifPrefs, prefs);
}

// --- Personal Data Export (DPDP Act 2023) ---
export function downloadJsonFile(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
