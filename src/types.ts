import { Timestamp } from 'firebase/firestore';

export type UserRole = 'student' | 'teacher' | 'admin' | 'parent';

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused' | 'leave';

export type VerificationMethod =
  | 'face_liveness'
  | 'qr'
  | 'offline_sync'
  | 'manual_teacher'
  | 'manual_admin'
  | 'manual_approved';

export type LivenessChallenge =
  | 'blink'
  | 'head_turn'
  | 'turn_left'
  | 'turn_right'
  | 'smile'
  | 'manual';

export type EditReason =
  | 'camera_failure'
  | 'late_entry'
  | 'medical'
  | 'official_duty'
  | 'other';

export type NotificationType =
  | 'attendance_marked'
  | 'shortage_alert'
  | 'enrollment_complete'
  | 'record_corrected'
  | 'leave_update'
  | 'class_reminder'
  | 'device_alert';

export type ParentRelation = 'father' | 'mother' | 'guardian';
export type AlertChannel = 'sms' | 'whatsapp' | 'email' | 'push';
export type AlertLanguage = 'en' | 'hi';
export type AlertType =
  | 'low_attendance'
  | 'absent_today'
  | 'consecutive_absent'
  | 'weekly_report';
export type AlertStatus = 'sent' | 'failed' | 'read';
export type AlertFrequency = 'instant' | 'daily' | 'weekly';

export type LeaveType = 'medical' | 'personal' | 'event';
export type LeaveStatus = 'pending' | 'teacher_approved' | 'approved' | 'rejected';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  studentId?: string;
  rollNo?: string;
  course?: string;
  year?: string;
  section?: string;
  department?: string;
  avatarThumb?: string;
  faceEnrolled: boolean;
  enrollmentCount: number;
  registrationComplete: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StudentPrivateRecord {
  uid: string;
  email: string;
  encryptedPhone: string;
  encryptedEmail: string;
  faceEmbeddingsEncrypted: string;
  embeddingHash: string;
  enrollmentCount: number;
  isEnrolled: boolean;
  updatedAt?: Timestamp;
}

export interface CourseRecord {
  courseId: string;
  code: string;
  name: string;
  department: string;
  year: string;
  section: string;
  teacherUid: string;
  teacherName: string;
  room: string;
  schedule: string;
  sessionActive: boolean;
  activeDate: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceLogRecord {
  logId: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  year: string;
  section: string;
  date: string;
  timeLabel: string;
  status: AttendanceStatus;
  verificationMethod: VerificationMethod;
  livenessPassed: boolean;
  livenessChallenge: LivenessChallenge;
  matchConfidence: number;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  geofenceVerified: boolean;
  markedByUid: string;
  note: string;
  deviceId?: string;
  riskScore?: number; // 0 (clean) .. 100 (high risk)
  riskFlags?: string[];
  mockLocationFlag?: boolean;
  antiSpoofScore?: number;
  offlineSynced?: boolean;
  editedCount?: number;
  lastEditReason?: EditReason;
  markedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceEditRecord {
  editId: string;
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
  deviceInfo: string;
  editedAtIso: string;
}

export interface ConsentRecord {
  consentId: string;
  userUid: string;
  type: 'biometric_face' | 'minor_guardian' | 'parent_alerts';
  version: string;
  isMinor: boolean;
  guardianName?: string;
  acceptedAtIso: string;
  withdrawnAtIso?: string;
}

export interface DeviceBindingRecord {
  bindingId: string;
  deviceId: string;
  userUid: string;
  studentId: string;
  studentName: string;
  platform: string;
  boundAtIso: string;
  flaggedShared: boolean;
  approved: boolean;
}

export interface DeviceChangeRequest {
  requestId: string;
  userUid: string;
  studentName: string;
  oldDeviceId: string;
  newDeviceId: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAtIso: string;
  resolvedByName?: string;
}

export interface LeaveRequestRecord {
  leaveId: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  courseCode: string;
  startDate: string;
  endDate: string;
  dayCount: number;
  type: LeaveType;
  reason: string;
  documentName?: string;
  documentDataUrl?: string;
  status: LeaveStatus;
  teacherComment?: string;
  adminComment?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface HolidayRecord {
  holidayId: string;
  title: string;
  startDate: string;
  endDate: string;
  category: 'holiday' | 'exam' | 'no_class';
  createdByName: string;
}

export interface AuditLogRecord {
  auditId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  category: 'login' | 'edit' | 'export' | 'settings' | 'permission' | 'privacy' | 'qr' | 'device' | 'leave';
  action: string;
  detail: string;
  deviceInfo: string;
  timestampIso: string;
}

export interface ManualApprovalRequest {
  requestId: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  courseId: string;
  courseCode: string;
  date: string;
  reason: string;
  selfieThumb?: string;
  failedAttempts: number;
  status: 'pending' | 'approved' | 'rejected';
  teacherNote?: string;
  createdAtIso: string;
}

export interface TimetableSlot {
  slotId: string;
  courseCode: string;
  subject: string;
  weekday: string; // Mon..Sat
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  room: string;
  teacherName: string;
}

export interface NotificationPreferences {
  pushEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  reminder10m: boolean;
  weeklySummary: boolean;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string; // HH:mm
}

export interface NotificationRecord {
  notifId: string;
  recipientUid: string;
  title: string;
  message: string;
  type: NotificationType;
  courseCode: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface CampusSettingsRecord {
  campusName: string;
  campusLat: number;
  campusLng: number;
  geofenceRadiusMeters: number;
  lateAfterHour: number;
  lateAfterMinute: number;
  shortageThresholdPct: number;
  nextStudentSeq: number;
  retentionDaysAfterExit?: number;
  qrBackupEnabled?: boolean;
  scanWindowBeforeMin?: number;
  scanWindowAfterMin?: number;
  updatedAt?: Timestamp;
  updatedByUid: string;
}

export interface ParentRecord {
  parentId: string; // deterministic par_<10digitPhone>
  userUid: string;
  name: string;
  phone: string;
  email: string;
  relation: ParentRelation;
  occupation: string;
  guardianRelation: string;
  preferredChannel: AlertChannel;
  language: AlertLanguage;
  consentGiven: boolean;
  consentAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StudentParentLink {
  linkId: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  parentId: string;
  parentName: string;
  parentPhone: string;
  relation: ParentRelation;
  isPrimary: boolean;
  canReceiveAlerts: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AlertRuleRecord {
  ruleId: string;
  thresholdPercent: number;
  consecutiveAbsentDays: number;
  frequency: AlertFrequency;
  active: boolean;
  updatedAt?: Timestamp;
  updatedByUid: string;
}

export interface AlertLogRecord {
  alertId: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  parentId: string;
  parentName: string;
  parentPhone: string;
  type: AlertType;
  message: string;
  channel: AlertChannel;
  language: AlertLanguage;
  status: AlertStatus;
  sentByUid: string;
  sentAt?: Timestamp;
}

export interface ParentAuditLogRecord {
  auditId: string;
  entityType: 'parent' | 'link';
  entityRef: string;
  action: 'create' | 'update' | 'delete';
  summary: string;
  changedByUid: string;
  changedAt?: Timestamp;
}

export type AppTab = 'home' | 'scan' | 'history' | 'leave' | 'manage' | 'parent' | 'profile';
