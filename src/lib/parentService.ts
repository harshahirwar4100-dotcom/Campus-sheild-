import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { makeSafeId } from './attendanceService';
import type {
  AlertChannel,
  AlertFrequency,
  AlertLanguage,
  AlertLogRecord,
  AlertRuleRecord,
  AlertType,
  ParentAuditLogRecord,
  ParentRecord,
  ParentRelation,
  StudentParentLink,
} from '../types';

export const INDIAN_PHONE_REGEX = /^[6-9][0-9]{9}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
}

export function isValidIndianPhone(raw: string): boolean {
  return INDIAN_PHONE_REGEX.test(normalizeIndianPhone(raw));
}

export function isValidEmail(raw: string): boolean {
  if (!raw.trim()) return true;
  return EMAIL_REGEX.test(raw.trim());
}

export function getParentDocId(phone: string): string {
  return `par_${normalizeIndianPhone(phone)}`;
}

export const DEFAULT_ALERT_RULE: Omit<AlertRuleRecord, 'updatedAt' | 'updatedByUid'> = {
  ruleId: 'default',
  thresholdPercent: 75,
  consecutiveAbsentDays: 3,
  frequency: 'instant',
  active: true,
};

export interface ParentContactDraft {
  name: string;
  phone: string;
  email: string;
  occupation?: string;
  guardianRelation?: string;
  linkExisting?: boolean;
}

export async function findParentByPhone(phoneRaw: string): Promise<ParentRecord | null> {
  const phone = normalizeIndianPhone(phoneRaw);
  if (!INDIAN_PHONE_REGEX.test(phone)) return null;
  const parentId = getParentDocId(phone);
  try {
    const snap = await getDoc(doc(db, 'parents', parentId));
    return snap.exists() ? (snap.data() as ParentRecord) : null;
  } catch {
    return null;
  }
}

async function writeParentAudit(params: {
  entityType: 'parent' | 'link';
  entityRef: string;
  action: 'create' | 'update' | 'delete';
  summary: string;
  changedByUid: string;
}): Promise<void> {
  const auditId = makeSafeId(`aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  try {
    await setDoc(doc(db, 'parentAuditLogs', auditId), {
      auditId,
      entityType: params.entityType,
      entityRef: params.entityRef.slice(0, 180),
      action: params.action,
      summary: params.summary.slice(0, 240),
      changedByUid: params.changedByUid,
      changedAt: serverTimestamp(),
    });
  } catch {
    // Do not block primary registration on audit write edge errors
  }
}

export async function saveParentContactsForStudent(params: {
  actorUid: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  father: ParentContactDraft;
  mother: ParentContactDraft;
  guardian?: ParentContactDraft;
  primaryRelation: ParentRelation;
  preferredChannel: AlertChannel;
  language: AlertLanguage;
  consentGiven: boolean;
}): Promise<void> {
  const entries: Array<{ relation: ParentRelation; draft: ParentContactDraft }> = [];
  if (params.father.name.trim() && params.father.phone.trim()) {
    entries.push({ relation: 'father', draft: params.father });
  }
  if (params.mother.name.trim() && params.mother.phone.trim()) {
    entries.push({ relation: 'mother', draft: params.mother });
  }
  if (params.guardian && params.guardian.name.trim() && params.guardian.phone.trim()) {
    entries.push({ relation: 'guardian', draft: params.guardian });
  }

  for (const { relation, draft } of entries) {
    const phone = normalizeIndianPhone(draft.phone);
    if (!INDIAN_PHONE_REGEX.test(phone)) continue;
    const parentId = getParentDocId(phone);
    const parentRef = doc(db, 'parents', parentId);
    const existingSnap = await getDoc(parentRef);

    let resolvedName = draft.name.trim().slice(0, 100);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as ParentRecord;
      resolvedName = existingData.name;
      // Sibling link detected — reuse existing parent doc without duplicating
      await writeParentAudit({
        entityType: 'link',
        entityRef: `${params.studentUid}_${parentId}`,
        action: 'create',
        summary: `Linked ${params.studentName} (${params.studentId}) to existing parent ${existingData.name} (${phone})`,
        changedByUid: params.actorUid,
      });
    } else {
      try {
        await setDoc(parentRef, {
          parentId,
          userUid: '',
          name: resolvedName,
          phone,
          email: (draft.email || '').trim().slice(0, 160),
          relation,
          occupation: (draft.occupation || '').trim().slice(0, 80),
          guardianRelation: (draft.guardianRelation || '').trim().slice(0, 40),
          preferredChannel: params.preferredChannel,
          language: params.language,
          consentGiven: params.consentGiven,
          ...(params.consentGiven ? { consentAt: serverTimestamp() } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeParentAudit({
          entityType: 'parent',
          entityRef: parentId,
          action: 'create',
          summary: `Created ${relation} contact ${resolvedName} (${phone})`,
          changedByUid: params.actorUid,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `parents/${parentId}`);
      }
    }

    const linkId = makeSafeId(`${params.studentUid}_${parentId}`);
    const linkRef = doc(db, 'studentParents', linkId);
    const isPrimary = relation === params.primaryRelation;
    const linkSnap = await getDoc(linkRef);

    try {
      if (linkSnap.exists()) {
        await updateDoc(linkRef, {
          studentId: params.studentId,
          studentName: params.studentName.slice(0, 100),
          parentName: resolvedName,
          relation,
          isPrimary,
          canReceiveAlerts: params.consentGiven,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(linkRef, {
          linkId,
          studentUid: params.studentUid,
          studentId: params.studentId || 'STU-PENDING',
          studentName: params.studentName.slice(0, 100),
          parentId,
          parentName: resolvedName,
          parentPhone: phone,
          relation,
          isPrimary,
          canReceiveAlerts: params.consentGiven,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `studentParents/${linkId}`);
    }
  }
}

export async function fetchAlertRule(): Promise<AlertRuleRecord> {
  try {
    const snap = await getDoc(doc(db, 'alertRules', 'default'));
    if (snap.exists()) return snap.data() as AlertRuleRecord;
  } catch {
    // Fallback default
  }
  return { ...DEFAULT_ALERT_RULE, updatedByUid: 'system' };
}

export async function saveAlertRule(
  adminUid: string,
  params: {
    thresholdPercent: number;
    consecutiveAbsentDays: number;
    frequency: AlertFrequency;
    active: boolean;
  },
): Promise<void> {
  try {
    await setDoc(doc(db, 'alertRules', 'default'), {
      ruleId: 'default',
      thresholdPercent: Math.max(10, Math.min(100, Number(params.thresholdPercent))),
      consecutiveAbsentDays: Math.max(1, Math.min(30, Math.round(params.consecutiveAbsentDays))),
      frequency: params.frequency,
      active: Boolean(params.active),
      updatedAt: serverTimestamp(),
      updatedByUid: adminUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'alertRules/default');
  }
}

export function buildBilingualAlertMessage(params: {
  type: AlertType;
  studentName: string;
  studentId: string;
  attendancePct: number;
  language: AlertLanguage;
  thresholdPct?: number;
  consecutiveDays?: number;
}): string {
  const th = params.thresholdPct ?? 75;
  const cd = params.consecutiveDays ?? 3;

  if (params.language === 'hi') {
    switch (params.type) {
      case 'absent_today':
        return `प्रिय अभिभावक, ${params.studentName} (${params.studentId}) आज कॉलेज में अनुपस्थित रहे। कृपया संज्ञान लें। — SmartAttend`;
      case 'consecutive_absent':
        return `अलर्ट: ${params.studentName} (${params.studentId}) लगातार ${cd} दिनों से अनुपस्थित हैं। कृपया कक्षा शिक्षक से संपर्क करें। — SmartAttend`;
      case 'weekly_report':
        return `साप्ताहिक रिपोर्ट: ${params.studentName} (${params.studentId}) की वर्तमान उपस्थिति ${params.attendancePct.toFixed(1)}% है। — SmartAttend`;
      default:
        return `चेतावनी: ${params.studentName} (${params.studentId}) की उपस्थिति ${params.attendancePct.toFixed(1)}% है, जो ${th}% से कम है। — SmartAttend`;
    }
  }

  switch (params.type) {
    case 'absent_today':
      return `SmartAttend Alert: ${params.studentName} (${params.studentId}) was marked absent today. Please confirm if planned.`;
    case 'consecutive_absent':
      return `SmartAttend Alert: ${params.studentName} (${params.studentId}) has been absent for ${cd} consecutive days. Kindly contact the faculty advisor.`;
    case 'weekly_report':
      return `SmartAttend Weekly Summary: ${params.studentName} (${params.studentId}) currently has ${params.attendancePct.toFixed(1)}% attendance.`;
    default:
      return `SmartAttend Shortage Alert: ${params.studentName} (${params.studentId}) is at ${params.attendancePct.toFixed(1)}%, below the ${th}% requirement.`;
  }
}

export async function sendParentAlert(params: {
  actorUid: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  parent: ParentRecord;
  type: AlertType;
  message: string;
}): Promise<AlertLogRecord> {
  const alertId = makeSafeId(`alt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const payload = {
    alertId,
    studentUid: params.studentUid,
    studentId: params.studentId,
    studentName: params.studentName.slice(0, 100),
    parentId: params.parent.parentId,
    parentName: params.parent.name.slice(0, 100),
    parentPhone: params.parent.phone,
    type: params.type,
    message: params.message.slice(0, 500),
    channel: params.parent.preferredChannel,
    language: params.parent.language,
    status: 'sent' as const,
    sentByUid: params.actorUid,
    sentAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'alertLogs', alertId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `alertLogs/${alertId}`);
  }

  const snap = await getDoc(doc(db, 'alertLogs', alertId));
  return snap.data() as AlertLogRecord;
}

export async function fetchAllParentsAndLinks(): Promise<{
  parents: ParentRecord[];
  links: StudentParentLink[];
  alertLogs: AlertLogRecord[];
  auditLogs: ParentAuditLogRecord[];
}> {
  const [pSnap, lSnap, aSnap, audSnap] = await Promise.all([
    getDocs(query(collection(db, 'parents'), limit(200))).catch(() => null),
    getDocs(query(collection(db, 'studentParents'), limit(300))).catch(() => null),
    getDocs(query(collection(db, 'alertLogs'), limit(200))).catch(() => null),
    getDocs(query(collection(db, 'parentAuditLogs'), limit(150))).catch(() => null),
  ]);

  return {
    parents: pSnap ? pSnap.docs.map((d) => d.data() as ParentRecord) : [],
    links: lSnap ? lSnap.docs.map((d) => d.data() as StudentParentLink) : [],
    alertLogs: aSnap
      ? aSnap.docs
          .map((d) => d.data() as AlertLogRecord)
          .sort((a, b) => (b.sentAt?.toMillis?.() || 0) - (a.sentAt?.toMillis?.() || 0))
      : [],
    auditLogs: audSnap
      ? audSnap.docs
          .map((d) => d.data() as ParentAuditLogRecord)
          .sort((a, b) => (b.changedAt?.toMillis?.() || 0) - (a.changedAt?.toMillis?.() || 0))
      : [],
  };
}

export async function fetchLinksForStudent(studentUid: string): Promise<StudentParentLink[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'studentParents'), where('studentUid', '==', studentUid), limit(20)),
    );
    return snap.docs.map((d) => d.data() as StudentParentLink);
  } catch {
    return [];
  }
}

export async function linkParentAccountByPhone(userUid: string, phoneRaw: string): Promise<ParentRecord | null> {
  const phone = normalizeIndianPhone(phoneRaw);
  if (!INDIAN_PHONE_REGEX.test(phone)) {
    throw new Error('Enter a valid 10-digit Indian mobile number starting with 6–9.');
  }
  const parentId = getParentDocId(phone);
  const ref = doc(db, 'parents', parentId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error('No student is linked to this phone number yet.');
  }
  const data = snap.data() as ParentRecord;
  if (!data.userUid) {
    await updateDoc(ref, {
      userUid,
      updatedAt: serverTimestamp(),
    });
  }
  const refreshed = await getDoc(ref);
  return refreshed.data() as ParentRecord;
}
