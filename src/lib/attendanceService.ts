import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { decryptForUser, encryptForUser, sha256Hex } from './crypto';
import { formatTimeLabel, getTodayDateString } from './analyticsUtils';
import type {
  AttendanceLogRecord,
  AttendanceStatus,
  CampusSettingsRecord,
  CourseRecord,
  LivenessChallenge,
  NotificationRecord,
  NotificationType,
  UserProfile,
  UserRole,
} from '../types';

export const DEFAULT_CAMPUS_SETTINGS: Omit<CampusSettingsRecord, 'updatedAt' | 'updatedByUid'> = {
  campusName: 'SmartAttend Main Campus',
  campusLat: 28.6139,
  campusLng: 77.209,
  geofenceRadiusMeters: 200,
  lateAfterHour: 9,
  lateAfterMinute: 30,
  shortageThresholdPct: 75,
  nextStudentSeq: 1,
  retentionDaysAfterExit: 90,
  qrBackupEnabled: false,
  scanWindowBeforeMin: 5,
  scanWindowAfterMin: 15,
};

export function makeSafeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 175);
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string,
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const isBootAdmin = email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const role: UserRole = isBootAdmin ? 'admin' : 'student';

    const profile: Record<string, unknown> = {
      uid,
      displayName: (displayName || email.split('@')[0] || 'Student').slice(0, 100),
      role,
      studentId: '',
      rollNo: '',
      course: '',
      year: '1st Year',
      section: 'A',
      department: 'Computer Science',
      avatarThumb: '',
      faceEnrolled: false,
      enrollmentCount: 0,
      registrationComplete: isBootAdmin,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, profile);

    const created = await getDoc(ref);
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCampusSettings(): Promise<CampusSettingsRecord | null> {
  const path = 'campusSettings/default';
  try {
    const snap = await getDoc(doc(db, 'campusSettings', 'default'));
    return snap.exists() ? (snap.data() as CampusSettingsRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function initDefaultCampusSettings(adminUid: string): Promise<CampusSettingsRecord> {
  const path = 'campusSettings/default';
  try {
    const ref = doc(db, 'campusSettings', 'default');
    const existing = await getDoc(ref);
    if (existing.exists()) return existing.data() as CampusSettingsRecord;

    const payload = {
      ...DEFAULT_CAMPUS_SETTINGS,
      updatedAt: serverTimestamp(),
      updatedByUid: adminUid,
    };
    await setDoc(ref, payload);
    const snap = await getDoc(ref);
    return snap.data() as CampusSettingsRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCampusSettings(
  adminUid: string,
  updates: Omit<CampusSettingsRecord, 'updatedAt' | 'updatedByUid'>,
): Promise<void> {
  const path = 'campusSettings/default';
  try {
    await setDoc(doc(db, 'campusSettings', 'default'), {
      campusName: updates.campusName.slice(0, 100),
      campusLat: Number(updates.campusLat),
      campusLng: Number(updates.campusLng),
      geofenceRadiusMeters: Math.max(20, Math.min(50000, Number(updates.geofenceRadiusMeters))),
      lateAfterHour: Math.max(0, Math.min(23, Math.round(updates.lateAfterHour))),
      lateAfterMinute: Math.max(0, Math.min(59, Math.round(updates.lateAfterMinute))),
      shortageThresholdPct: Math.max(10, Math.min(100, Number(updates.shortageThresholdPct))),
      nextStudentSeq: Math.max(1, Math.round(updates.nextStudentSeq)),
      retentionDaysAfterExit: Math.max(7, Math.min(3650, Math.round(updates.retentionDaysAfterExit ?? 90))),
      qrBackupEnabled: Boolean(updates.qrBackupEnabled ?? false),
      scanWindowBeforeMin: Math.max(0, Math.min(60, Math.round(updates.scanWindowBeforeMin ?? 5))),
      scanWindowAfterMin: Math.max(1, Math.min(120, Math.round(updates.scanWindowAfterMin ?? 15))),
      updatedAt: serverTimestamp(),
      updatedByUid: adminUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function allocateNextStudentId(uid: string): Promise<string> {
  const year = new Date().getFullYear();
  try {
    const ref = doc(db, 'campusSettings', 'default');
    const seq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        return null;
      }
      const data = snap.data() as CampusSettingsRecord;
      const assigned = data.nextStudentSeq || 1;
      tx.update(ref, {
        nextStudentSeq: assigned + 1,
        updatedAt: serverTimestamp(),
        updatedByUid: uid,
      });
      return assigned;
    });

    if (seq !== null) {
      return `STU-${year}-${String(seq).padStart(4, '0')}`;
    }
  } catch {
    // Fallback if settings doc hasn't been initialized by admin yet
  }

  // Deterministic short hash from UID if settings doc doesn't exist
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) % 9000;
  }
  return `STU-${year}-${String(1000 + Math.abs(hash)).padStart(4, '0')}`;
}

export async function completeStudentRegistration(params: {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  rollNo: string;
  course: string;
  year: string;
  section: string;
  department: string;
  avatarThumb: string;
  existingStudentId?: string;
  descriptors: number[][];
}): Promise<{ studentId: string }> {
  const {
    uid,
    displayName,
    email,
    phone,
    rollNo,
    course,
    year,
    section,
    department,
    avatarThumb,
    existingStudentId,
    descriptors,
  } = params;

  const studentId =
    existingStudentId && existingStudentId.length > 0
      ? existingStudentId
      : await allocateNextStudentId(uid);

  const embeddingsJson = JSON.stringify(descriptors);
  const [encryptedPhone, encryptedEmail, faceEmbeddingsEncrypted, embeddingHash] =
    await Promise.all([
      encryptForUser(uid, phone.trim()),
      encryptForUser(uid, email.trim()),
      encryptForUser(uid, embeddingsJson),
      sha256Hex(embeddingsJson),
    ]);

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.trim().slice(0, 100),
      studentId,
      rollNo: rollNo.trim().slice(0, 32),
      course: course.trim().slice(0, 80),
      year: year.trim().slice(0, 24),
      section: section.trim().slice(0, 16),
      department: department.trim().slice(0, 80),
      avatarThumb: avatarThumb.slice(0, 28000),
      faceEnrolled: descriptors.length >= 3,
      enrollmentCount: Math.min(10, descriptors.length),
      registrationComplete: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  try {
    await setDoc(doc(db, 'studentPrivate', uid), {
      uid,
      email: email.trim().slice(0, 160),
      encryptedPhone,
      encryptedEmail,
      faceEmbeddingsEncrypted,
      embeddingHash,
      enrollmentCount: Math.min(10, descriptors.length),
      isEnrolled: descriptors.length >= 3,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `studentPrivate/${uid}`);
  }

  if (descriptors.length >= 3) {
    await createNotification({
      recipientUid: uid,
      title: 'Face profile enrolled',
      message: `${descriptors.length} encrypted biometric samples saved for ID ${studentId}.`,
      type: 'enrollment_complete',
      courseCode: '',
    });
  }

  return { studentId };
}

export async function loadDecryptedEmbeddings(uid: string): Promise<number[][]> {
  const path = `studentPrivate/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'studentPrivate', uid));
    if (!snap.exists()) return [];
    const data = snap.data() as { faceEmbeddingsEncrypted?: string };
    if (!data.faceEmbeddingsEncrypted) return [];
    const raw = await decryptForUser(uid, data.faceEmbeddingsEncrypted);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadDecryptedPhone(uid: string): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'studentPrivate', uid));
    if (!snap.exists()) return '';
    const data = snap.data() as { encryptedPhone?: string };
    if (!data.encryptedPhone) return '';
    return await decryptForUser(uid, data.encryptedPhone);
  } catch {
    return '';
  }
}

export async function createNotification(params: {
  recipientUid: string;
  title: string;
  message: string;
  type: NotificationType;
  courseCode: string;
}): Promise<void> {
  const notifId = makeSafeId(`ntf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      notifId,
      recipientUid: params.recipientUid,
      title: params.title.slice(0, 100),
      message: params.message.slice(0, 280),
      type: params.type,
      courseCode: (params.courseCode || '').slice(0, 20),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${notifId}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function markAllNotificationsRead(notifs: NotificationRecord[]): Promise<void> {
  await Promise.all(
    notifs.filter((n) => !n.read).map((n) => markNotificationRead(n.notifId)),
  );
}

export async function createCourse(
  params: Omit<CourseRecord, 'courseId' | 'createdAt' | 'updatedAt' | 'sessionActive' | 'activeDate'>,
): Promise<string> {
  const courseId = makeSafeId(
    `crs_${params.code.toLowerCase()}_${params.section.toLowerCase()}_${Date.now().toString(36)}`,
  );
  try {
    await setDoc(doc(db, 'courses', courseId), {
      courseId,
      code: params.code.trim().toUpperCase().slice(0, 20),
      name: params.name.trim().slice(0, 100),
      department: params.department.trim().slice(0, 80),
      year: params.year.trim().slice(0, 24),
      section: params.section.trim().slice(0, 16),
      teacherUid: params.teacherUid,
      teacherName: params.teacherName.trim().slice(0, 100),
      room: params.room.trim().slice(0, 40),
      schedule: params.schedule.trim().slice(0, 80),
      sessionActive: true,
      activeDate: getTodayDateString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return courseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `courses/${courseId}`);
  }
}

export async function toggleCourseSession(courseId: string, active: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'courses', courseId), {
      sessionActive: active,
      activeDate: getTodayDateString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `courses/${courseId}`);
  }
}

export async function deleteCourse(courseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'courses', courseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `courses/${courseId}`);
  }
}

export async function seedStarterCoursesIfEmpty(teacherUid: string, teacherName: string): Promise<number> {
  const snap = await getDocs(query(collection(db, 'courses'), limit(5)));
  if (!snap.empty) return 0;

  const starters = [
    {
      code: 'CS301',
      name: 'Data Structures & Algorithms',
      department: 'Computer Science',
      year: '3rd Year',
      section: 'A',
      room: 'Block A · 204',
      schedule: 'Mon, Wed, Fri · 09:00 AM',
    },
    {
      code: 'CS304',
      name: 'Database Management Systems',
      department: 'Computer Science',
      year: '3rd Year',
      section: 'A',
      room: 'Lab 03 · 112',
      schedule: 'Tue, Thu · 11:00 AM',
    },
    {
      code: 'AI308',
      name: 'Machine Learning Foundations',
      department: 'AI & Data Science',
      year: '3rd Year',
      section: 'B',
      room: 'Block C · 310',
      schedule: 'Mon, Thu · 02:00 PM',
    },
    {
      code: 'SE205',
      name: 'Software Engineering Studio',
      department: 'Information Tech',
      year: '2nd Year',
      section: 'A',
      room: 'Auditorium 2',
      schedule: 'Tue, Fri · 10:00 AM',
    },
  ];

  for (const s of starters) {
    await createCourse({
      ...s,
      teacherUid,
      teacherName,
    });
  }
  return starters.length;
}

export async function checkDuplicateAttendance(
  courseId: string,
  date: string,
  studentUid: string,
): Promise<boolean> {
  const logId = makeSafeId(`${courseId}_${date}_${studentUid}`);
  const snap = await getDoc(doc(db, 'attendanceLogs', logId));
  return snap.exists();
}

export async function markFaceAttendance(params: {
  user: UserProfile;
  course: CourseRecord;
  livenessChallenge: LivenessChallenge;
  matchConfidence: number;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  geofenceVerified: boolean;
  lateAfterHour: number;
  lateAfterMinute: number;
  verificationMethod?: 'face_liveness' | 'qr' | 'offline_sync';
  deviceId?: string;
  riskScore?: number;
  riskFlags?: string[];
  mockLocationFlag?: boolean;
  antiSpoofScore?: number;
  offlineSynced?: boolean;
  dateOverride?: string;
  timeLabelOverride?: string;
}): Promise<AttendanceLogRecord> {
  const date = params.dateOverride || getTodayDateString();
  const logId = makeSafeId(`${params.course.courseId}_${date}_${params.user.uid}`);
  const ref = doc(db, 'attendanceLogs', logId);

  const alreadyMarked = await getDoc(ref);
  if (alreadyMarked.exists()) {
    throw new Error(`Attendance already marked for ${params.course.code} on ${date}.`);
  }

  const now = new Date();
  const cutoffMinutes = params.lateAfterHour * 60 + params.lateAfterMinute;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const status: AttendanceStatus = nowMinutes > cutoffMinutes ? 'late' : 'present';

  const payload = {
    logId,
    studentUid: params.user.uid,
    studentId: params.user.studentId || 'STU-PENDING',
    studentName: params.user.displayName,
    rollNo: params.user.rollNo || '',
    courseId: params.course.courseId,
    courseCode: params.course.code,
    courseName: params.course.name,
    year: params.user.year || params.course.year,
    section: params.user.section || params.course.section,
    date,
    timeLabel: params.timeLabelOverride || formatTimeLabel(now),
    status,
    verificationMethod: params.verificationMethod || ('face_liveness' as const),
    livenessPassed: true,
    livenessChallenge: params.livenessChallenge,
    matchConfidence: Number(params.matchConfidence.toFixed(1)),
    latitude: Number(params.latitude.toFixed(6)),
    longitude: Number(params.longitude.toFixed(6)),
    distanceMeters: Math.max(0, Math.round(params.distanceMeters)),
    geofenceVerified: params.geofenceVerified,
    markedByUid: params.user.uid,
    note: params.offlineSynced ? 'Synced from offline encrypted queue' : '',
    deviceId: (params.deviceId || 'DEV-WEB').slice(0, 64),
    riskScore: Math.max(0, Math.min(100, Math.round(params.riskScore ?? 0))),
    riskFlags: (params.riskFlags || []).slice(0, 8),
    mockLocationFlag: Boolean(params.mockLocationFlag),
    antiSpoofScore: Math.max(0, Math.min(100, Math.round(params.antiSpoofScore ?? 90))),
    offlineSynced: Boolean(params.offlineSynced),
    editedCount: 0,
    markedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `attendanceLogs/${logId}`);
  }

  await createNotification({
    recipientUid: params.user.uid,
    title: status === 'late' ? `Marked Late · ${params.course.code}` : `Marked Present · ${params.course.code}`,
    message: `Verified at ${payload.timeLabel} via ${(params.verificationMethod || 'face_liveness').replace('_', ' ')} (${payload.distanceMeters}m from campus).`,
    type: 'attendance_marked',
    courseCode: params.course.code,
  });

  const saved = await getDoc(ref);
  return saved.data() as AttendanceLogRecord;
}

export async function markManualAttendance(params: {
  actor: UserProfile;
  student: UserProfile;
  course: CourseRecord;
  date: string;
  status: AttendanceStatus;
  note: string;
}): Promise<AttendanceLogRecord> {
  const logId = makeSafeId(`${params.course.courseId}_${params.date}_${params.student.uid}`);
  const ref = doc(db, 'attendanceLogs', logId);
  const existing = await getDoc(ref);
  const method = params.actor.role === 'admin' ? 'manual_admin' : 'manual_teacher';

  try {
    if (existing.exists()) {
      await updateDoc(ref, {
        status: params.status,
        note: params.note.slice(0, 240),
        verificationMethod: method,
        markedByUid: params.actor.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        logId,
        studentUid: params.student.uid,
        studentId: params.student.studentId || 'STU-MANUAL',
        studentName: params.student.displayName,
        rollNo: params.student.rollNo || '',
        courseId: params.course.courseId,
        courseCode: params.course.code,
        courseName: params.course.name,
        year: params.student.year || params.course.year,
        section: params.student.section || params.course.section,
        date: params.date,
        timeLabel: formatTimeLabel(new Date()),
        status: params.status,
        verificationMethod: method,
        livenessPassed: false,
        livenessChallenge: 'manual',
        matchConfidence: 0,
        latitude: 0,
        longitude: 0,
        distanceMeters: 0,
        geofenceVerified: true,
        markedByUid: params.actor.uid,
        note: params.note.slice(0, 240),
        markedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendanceLogs/${logId}`);
  }

  await createNotification({
    recipientUid: params.student.uid,
    title: `Record updated · ${params.course.code}`,
    message: `${params.actor.displayName} marked ${params.date} as ${params.status.toUpperCase()}${params.note ? ` (${params.note})` : ''}.`,
    type: 'record_corrected',
    courseCode: params.course.code,
  });

  const saved = await getDoc(ref);
  return saved.data() as AttendanceLogRecord;
}

export async function updateAttendanceRecord(params: {
  actor: UserProfile;
  log: AttendanceLogRecord;
  status: AttendanceStatus;
  note: string;
  editReason?: 'camera_failure' | 'late_entry' | 'medical' | 'official_duty' | 'other';
}): Promise<void> {
  const ref = doc(db, 'attendanceLogs', params.log.logId);
  const method = params.actor.role === 'admin' ? 'manual_admin' : 'manual_teacher';
  const nextCount = (params.log.editedCount || 0) + 1;
  try {
    await updateDoc(ref, {
      status: params.status,
      note: params.note.slice(0, 240),
      verificationMethod: method,
      markedByUid: params.actor.uid,
      editedCount: nextCount,
      ...(params.editReason ? { lastEditReason: params.editReason } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `attendanceLogs/${params.log.logId}`);
  }

  await createNotification({
    recipientUid: params.log.studentUid,
    title: `Attendance corrected · ${params.log.courseCode}`,
    message: `${params.log.date} changed to ${params.status.toUpperCase()} by ${params.actor.displayName}${params.editReason ? ` (${params.editReason.replace('_', ' ')})` : ''}.`,
    type: 'record_corrected',
    courseCode: params.log.courseCode,
  });
}

export async function updateUserRoleByAdmin(targetUid: string, role: UserRole): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function fetchAllStudentsAndStaff(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}
