// Dual-portal authentication, rate limiting, OTP simulation, session timeout,
// phone masking (admin vs. teacher), and seeded demo dataset (10 students, 8 parents, 2 teachers, 1 admin).
import type {
  AlertLanguage,
  AlertLogRecord,
  AlertRuleRecord,
  AttendanceLogRecord,
  CampusSettingsRecord,
  CourseRecord,
  LeaveRequestRecord,
  ManualApprovalRequest,
  ParentRecord,
  StudentParentLink,
  UserProfile,
  UserRole,
} from '../types';

export type PortalKind = 'student' | 'staff';

export interface PortalSession {
  portal: PortalKind;
  user: UserProfile;
  email: string;
  authMode: 'firebase' | 'demo';
  loginAtMs: number;
  lastActivityMs: number;
  deviceId: string;
  otpVerified: boolean;
}

export interface DemoAccount {
  id: string;
  role: UserRole;
  portal: PortalKind;
  loginId: string; // Student ID for students, email for staff
  password: string;
  demoOtp: string;
  email: string;
  phone: string;
  profile: UserProfile;
}

export const SESSION_TIMEOUT_MS: Record<PortalKind, number> = {
  student: 30 * 60 * 1000, // 30 minutes
  staff: 15 * 60 * 1000,   // 15 minutes
};

const SESSION_KEY = 'sa-portal-session-v1';
const RATE_LIMIT_KEY = 'sa-login-ratelimit-v1';

// Mask phone numbers for Teachers (only Admin sees full numbers)
export function formatPhoneForRole(phone: string, role: UserRole): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '—';
  if (role === 'admin') return digits;
  if (digits.length >= 10) {
    return `${digits.slice(0, 2)}****${digits.slice(-4)}`;
  }
  return '****';
}

// Client-side rate limiter (mirrors server Redis/Kong limit: 5 attempts per 60s)
interface RateBucket {
  attempts: number;
  lockedUntilMs: number;
}

export function checkLoginRateLimit(key: string): { allowed: boolean; waitSec: number } {
  try {
    const raw = window.localStorage.getItem(RATE_LIMIT_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, RateBucket>) : {};
    const bucket = map[key];
    if (!bucket) return { allowed: true, waitSec: 0 };
    if (bucket.lockedUntilMs > Date.now()) {
      return {
        allowed: false,
        waitSec: Math.ceil((bucket.lockedUntilMs - Date.now()) / 1000),
      };
    }
    return { allowed: true, waitSec: 0 };
  } catch {
    return { allowed: true, waitSec: 0 };
  }
}

export function recordLoginFailure(key: string): { locked: boolean; attemptsLeft: number; waitSec: number } {
  try {
    const raw = window.localStorage.getItem(RATE_LIMIT_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, RateBucket>) : {};
    const current = map[key] && map[key].lockedUntilMs <= Date.now()
      ? map[key]
      : { attempts: 0, lockedUntilMs: 0 };
    const nextAttempts = current.attempts + 1;
    if (nextAttempts >= 5) {
      map[key] = { attempts: 0, lockedUntilMs: Date.now() + 60_000 };
      window.localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(map));
      return { locked: true, attemptsLeft: 0, waitSec: 60 };
    }
    map[key] = { attempts: nextAttempts, lockedUntilMs: 0 };
    window.localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(map));
    return { locked: false, attemptsLeft: 5 - nextAttempts, waitSec: 0 };
  } catch {
    return { locked: false, attemptsLeft: 4, waitSec: 0 };
  }
}

export function clearLoginFailures(key: string): void {
  try {
    const raw = window.localStorage.getItem(RATE_LIMIT_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, RateBucket>) : {};
    delete map[key];
    window.localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

// Portal session persistence with idle timeout
export function savePortalSession(session: PortalSession): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function loadPortalSession(): PortalSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as PortalSession;
    const maxIdle = SESSION_TIMEOUT_MS[s.portal] || 15 * 60 * 1000;
    if (Date.now() - s.lastActivityMs > maxIdle) {
      window.sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function touchPortalSession(): void {
  const cur = loadPortalSession();
  if (!cur) return;
  cur.lastActivityMs = Date.now();
  savePortalSession(cur);
}

export function clearPortalSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

// Route helpers
export function detectPortalFromPath(): PortalKind {
  if (typeof window === 'undefined') return 'student';
  return window.location.pathname.startsWith('/staff') ? 'staff' : 'student';
}

export function navigateToPortal(portal: PortalKind): void {
  if (typeof window === 'undefined') return;
  const target = portal === 'staff' ? '/staff' : '/';
  if (window.location.pathname !== target) {
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

// Seeded Demo Accounts (10 students, 2 teachers, 1 admin)
const STUDENT_SEED: Array<{
  uid: string;
  studentId: string;
  rollNo: string;
  name: string;
  course: string;
  year: string;
  section: string;
  dept: string;
  phone: string;
  email: string;
  pctTarget: number; // for realistic attendance log generation
}> = [
  { uid: 'demo_stu_01', studentId: 'STU-2026-0001', rollNo: '24CS01', name: 'Aarav Sharma', course: 'B.Tech CSE', year: '3rd Year', section: 'A', dept: 'Computer Science', phone: '9876543210', email: 'aarav.sharma@college.edu', pctTarget: 68 },
  { uid: 'demo_stu_02', studentId: 'STU-2026-0002', rollNo: '24CS02', name: 'Diya Patel', course: 'B.Tech CSE', year: '3rd Year', section: 'A', dept: 'Computer Science', phone: '9876501122', email: 'diya.patel@college.edu', pctTarget: 92 },
  { uid: 'demo_stu_03', studentId: 'STU-2026-0003', rollNo: '24CS03', name: 'Rohan Verma', course: 'B.Tech CSE', year: '3rd Year', section: 'A', dept: 'Computer Science', phone: '9820012345', email: 'rohan.verma@college.edu', pctTarget: 78 },
  { uid: 'demo_stu_04', studentId: 'STU-2026-0004', rollNo: '24CS04', name: 'Ananya Nair', course: 'B.Tech CSE', year: '3rd Year', section: 'A', dept: 'Computer Science', phone: '9811223344', email: 'ananya.nair@college.edu', pctTarget: 88 },
  { uid: 'demo_stu_05', studentId: 'STU-2026-0005', rollNo: '24CS05', name: 'Kabir Mehta', course: 'B.Tech CSE', year: '3rd Year', section: 'A', dept: 'Computer Science', phone: '9845098765', email: 'kabir.mehta@college.edu', pctTarget: 62 },
  { uid: 'demo_stu_06', studentId: 'STU-2026-0006', rollNo: '24AI01', name: 'Meera Iyer', course: 'B.Tech AI', year: '3rd Year', section: 'B', dept: 'AI & Data Science', phone: '9765432190', email: 'meera.iyer@college.edu', pctTarget: 95 },
  { uid: 'demo_stu_07', studentId: 'STU-2026-0007', rollNo: '24AI02', name: 'Vikram Singh', course: 'B.Tech AI', year: '3rd Year', section: 'B', dept: 'AI & Data Science', phone: '9910099100', email: 'vikram.singh@college.edu', pctTarget: 71 },
  { uid: 'demo_stu_08', studentId: 'STU-2026-0008', rollNo: '24AI03', name: 'Priya Gupta', course: 'B.Tech AI', year: '3rd Year', section: 'B', dept: 'AI & Data Science', phone: '9823456789', email: 'priya.gupta@college.edu', pctTarget: 81 },
  { uid: 'demo_stu_09', studentId: 'STU-2026-0009', rollNo: '24AI04', name: 'Siddharth Rao', course: 'B.Tech AI', year: '3rd Year', section: 'B', dept: 'AI & Data Science', phone: '9898981212', email: 'siddharth.rao@college.edu', pctTarget: 86 },
  { uid: 'demo_stu_10', studentId: 'STU-2026-0010', rollNo: '24AI05', name: 'Neha Joshi', course: 'B.Tech AI', year: '3rd Year', section: 'B', dept: 'AI & Data Science', phone: '9712345678', email: 'neha.joshi@college.edu', pctTarget: 58 },
];

export const DEMO_ACCOUNTS: DemoAccount[] = [
  ...STUDENT_SEED.map((s) => ({
    id: s.uid,
    role: 'student' as const,
    portal: 'student' as const,
    loginId: s.studentId,
    password: 'password123',
    demoOtp: '482910',
    email: s.email,
    phone: s.phone,
    profile: {
      uid: s.uid,
      displayName: s.name,
      role: 'student' as const,
      studentId: s.studentId,
      rollNo: s.rollNo,
      course: s.course,
      year: s.year,
      section: s.section,
      department: s.dept,
      faceEnrolled: true,
      enrollmentCount: 4,
      registrationComplete: true,
    },
  })),
  {
    id: 'demo_tch_01',
    role: 'teacher',
    portal: 'staff',
    loginId: 'teacher1@smartattend.edu',
    password: 'password123',
    demoOtp: '112233',
    email: 'teacher1@smartattend.edu',
    phone: '9810011122',
    profile: {
      uid: 'demo_tch_01',
      displayName: 'Prof. Rajesh Kulkarni',
      role: 'teacher',
      department: 'Computer Science',
      faceEnrolled: false,
      enrollmentCount: 0,
      registrationComplete: true,
    },
  },
  {
    id: 'demo_tch_02',
    role: 'teacher',
    portal: 'staff',
    loginId: 'teacher2@smartattend.edu',
    password: 'password123',
    demoOtp: '445566',
    email: 'teacher2@smartattend.edu',
    phone: '9810033344',
    profile: {
      uid: 'demo_tch_02',
      displayName: 'Dr. Kavita Deshmukh',
      role: 'teacher',
      department: 'AI & Data Science',
      faceEnrolled: false,
      enrollmentCount: 0,
      registrationComplete: true,
    },
  },
  {
    id: 'demo_adm_01',
    role: 'admin',
    portal: 'staff',
    loginId: 'admin@smartattend.edu',
    password: 'password123',
    demoOtp: '998877',
    email: 'admin@smartattend.edu',
    phone: '9800000001',
    profile: {
      uid: 'demo_adm_01',
      displayName: 'Dr. Harish Malhotra (Admin)',
      role: 'admin',
      department: 'Administration',
      faceEnrolled: false,
      enrollmentCount: 0,
      registrationComplete: true,
    },
  },
];

export const STUDENT_PHONE_MAP: Record<string, string> = Object.fromEntries(
  STUDENT_SEED.map((s) => [s.uid, s.phone]),
);

// Build rich local demo dataset for instant testing of both portals
export function buildDemoDataset(): {
  users: UserProfile[];
  courses: CourseRecord[];
  logs: AttendanceLogRecord[];
  parents: ParentRecord[];
  parentLinks: StudentParentLink[];
  alertLogs: AlertLogRecord[];
  leaves: LeaveRequestRecord[];
  manualApprovals: ManualApprovalRequest[];
  alertRule: AlertRuleRecord;
  campusSettings: CampusSettingsRecord;
} {
  const today = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const todayStr = fmt(today);

  const courses: CourseRecord[] = [
    {
      courseId: 'crs_cs301_a',
      code: 'CS301',
      name: 'Data Structures & Algorithms',
      department: 'Computer Science',
      year: '3rd Year',
      section: 'A',
      teacherUid: 'demo_tch_01',
      teacherName: 'Prof. Rajesh Kulkarni',
      room: 'Block A · 204',
      schedule: 'Mon, Wed, Fri · 09:00 AM',
      sessionActive: true,
      activeDate: todayStr,
    },
    {
      courseId: 'crs_cs304_a',
      code: 'CS304',
      name: 'Database Management Systems',
      department: 'Computer Science',
      year: '3rd Year',
      section: 'A',
      teacherUid: 'demo_tch_01',
      teacherName: 'Prof. Rajesh Kulkarni',
      room: 'Lab 03 · 112',
      schedule: 'Tue, Thu · 11:00 AM',
      sessionActive: true,
      activeDate: todayStr,
    },
    {
      courseId: 'crs_ai308_b',
      code: 'AI308',
      name: 'Machine Learning Foundations',
      department: 'AI & Data Science',
      year: '3rd Year',
      section: 'B',
      teacherUid: 'demo_tch_02',
      teacherName: 'Dr. Kavita Deshmukh',
      room: 'Block C · 310',
      schedule: 'Mon, Thu · 02:00 PM',
      sessionActive: true,
      activeDate: todayStr,
    },
    {
      courseId: 'crs_ai310_b',
      code: 'AI310',
      name: 'Deep Learning Lab',
      department: 'AI & Data Science',
      year: '3rd Year',
      section: 'B',
      teacherUid: 'demo_tch_02',
      teacherName: 'Dr. Kavita Deshmukh',
      room: 'AI Lab · 402',
      schedule: 'Wed, Fri · 03:00 PM',
      sessionActive: false,
      activeDate: todayStr,
    },
  ];

  // Generate 20 recent weekday attendance logs per student
  const logs: AttendanceLogRecord[] = [];
  const pastDates: string[] = [];
  const cursor = new Date(today);
  while (pastDates.length < 20) {
    if (cursor.getDay() !== 0) {
      pastDates.push(fmt(cursor));
    }
    cursor.setDate(cursor.getDate() - 1);
  }

  STUDENT_SEED.forEach((stu, sIdx) => {
    const course = stu.section === 'A' ? courses[0] : courses[2];
    pastDates.forEach((date, dIdx) => {
      const hash = (sIdx * 17 + dIdx * 31) % 100;
      let status: AttendanceLogRecord['status'] = hash < stu.pctTarget ? 'present' : 'absent';
      // Ensure low-attendance students have recent 3+ consecutive absences for Warning Center
      if ((stu.studentId === 'STU-2026-0001' || stu.studentId === 'STU-2026-0005' || stu.studentId === 'STU-2026-0010') && dIdx < 3) {
        status = 'absent';
      } else if (stu.studentId === 'STU-2026-0003' && dIdx === 1) {
        status = 'leave';
      } else if (status === 'present' && hash % 11 === 0) {
        status = 'late';
      }

      // Inject 2 realistic suspicious scans for Staff review
      const isSuspicious =
        (stu.studentId === 'STU-2026-0007' && dIdx === 0) ||
        (stu.studentId === 'STU-2026-0005' && dIdx === 4);

      logs.push({
        logId: `${course.courseId}_${date}_${stu.uid}`,
        studentUid: stu.uid,
        studentId: stu.studentId,
        studentName: stu.name,
        rollNo: stu.rollNo,
        courseId: course.courseId,
        courseCode: course.code,
        courseName: course.name,
        year: stu.year,
        section: stu.section,
        date,
        timeLabel: status === 'late' ? '09:18 AM' : '08:56 AM',
        status,
        verificationMethod: isSuspicious ? 'face_liveness' : status === 'leave' ? 'manual_teacher' : 'face_liveness',
        livenessPassed: status !== 'absent' && !isSuspicious,
        livenessChallenge: dIdx % 2 === 0 ? 'blink' : 'turn_left',
        matchConfidence: isSuspicious ? 61.2 : 94.5,
        latitude: isSuspicious ? 28.6295 : 28.6139,
        longitude: isSuspicious ? 77.2295 : 77.2090,
        distanceMeters: isSuspicious ? 640 : 42,
        geofenceVerified: !isSuspicious,
        markedByUid: status === 'leave' ? 'demo_tch_01' : stu.uid,
        note: status === 'leave' ? 'Approved medical leave' : '',
        deviceId: stu.studentId === 'STU-2026-0007' ? 'DEV-SHARED-991' : `DEV-${stu.rollNo}`,
        riskScore: isSuspicious ? 78 : 4,
        riskFlags: isSuspicious
          ? stu.studentId === 'STU-2026-0007'
            ? ['Mock GPS accuracy anomaly', 'Shared device ID', 'Liveness low score']
            : ['Outside geofence (640m)']
          : [],
        mockLocationFlag: isSuspicious && stu.studentId === 'STU-2026-0007',
        antiSpoofScore: isSuspicious ? 42 : 93,
        editedCount: status === 'leave' ? 1 : 0,
        lastEditReason: status === 'leave' ? 'medical' : undefined,
      });
    });
  });

  // 8 seeded parents (siblings share 2 parents!)
  const parentSeed: Array<{ id: string; name: string; phone: string; email: string; rel: 'father' | 'mother' | 'guardian'; ch: 'whatsapp' | 'sms' | 'email'; lang: AlertLanguage; consent: boolean }> = [
    { id: 'par_9876543210', name: 'Ramesh Sharma', phone: '9876543210', email: 'ramesh.sharma@mail.com', rel: 'father', ch: 'whatsapp', lang: 'hi', consent: true },
    { id: 'par_9876501122', name: 'Sunita Patel', phone: '9876501122', email: 'sunita.patel@mail.com', rel: 'mother', ch: 'whatsapp', lang: 'en', consent: true },
    { id: 'par_9820012345', name: 'Mahesh Verma', phone: '9820012345', email: 'mahesh.verma@mail.com', rel: 'father', ch: 'sms', lang: 'hi', consent: true },
    { id: 'par_9811223344', name: 'Lakshmi Nair', phone: '9811223344', email: 'lakshmi.nair@mail.com', rel: 'mother', ch: 'email', lang: 'en', consent: true },
    { id: 'par_9845098765', name: 'Sanjay Mehta', phone: '9845098765', email: 'sanjay.mehta@mail.com', rel: 'father', ch: 'sms', lang: 'en', consent: true },
    { id: 'par_9765432190', name: 'Padma Iyer', phone: '9765432190', email: 'padma.iyer@mail.com', rel: 'mother', ch: 'whatsapp', lang: 'en', consent: true },
    { id: 'par_9910099100', name: 'Ajay Singh', phone: '9910099100', email: 'ajay.singh@mail.com', rel: 'father', ch: 'whatsapp', lang: 'hi', consent: false }, // Opted out!
    { id: 'par_9712345678', name: 'Deepak Joshi', phone: '9712345678', email: 'deepak.joshi@mail.com', rel: 'father', ch: 'sms', lang: 'hi', consent: true },
  ];

  const parents: ParentRecord[] = parentSeed.map((p) => ({
    parentId: p.id,
    userUid: '',
    name: p.name,
    phone: p.phone,
    email: p.email,
    relation: p.rel,
    occupation: 'Service',
    guardianRelation: '',
    preferredChannel: p.ch,
    language: p.lang,
    consentGiven: p.consent,
  }));

  const parentLinks: StudentParentLink[] = [
    { linkId: 'demo_stu_01_par_9876543210', studentUid: 'demo_stu_01', studentId: 'STU-2026-0001', studentName: 'Aarav Sharma', parentId: 'par_9876543210', parentName: 'Ramesh Sharma', parentPhone: '9876543210', relation: 'father', isPrimary: true, canReceiveAlerts: true },
    { linkId: 'demo_stu_02_par_9876501122', studentUid: 'demo_stu_02', studentId: 'STU-2026-0002', studentName: 'Diya Patel', parentId: 'par_9876501122', parentName: 'Sunita Patel', parentPhone: '9876501122', relation: 'mother', isPrimary: true, canReceiveAlerts: true },
    { linkId: 'demo_stu_03_par_9820012345', studentUid: 'demo_stu_03', studentId: 'STU-2026-0003', studentName: 'Rohan Verma', parentId: 'par_9820012345', parentName: 'Mahesh Verma', parentPhone: '9820012345', relation: 'father', isPrimary: true, canReceiveAlerts: true },
    { linkId: 'demo_stu_04_par_9811223344', studentUid: 'demo_stu_04', studentId: 'STU-2026-0004', studentName: 'Ananya Nair', parentId: 'par_9811223344', parentName: 'Lakshmi Nair', parentPhone: '9811223344', relation: 'mother', isPrimary: true, canReceiveAlerts: true },
    { linkId: 'demo_stu_05_par_9845098765', studentUid: 'demo_stu_05', studentId: 'STU-2026-0005', studentName: 'Kabir Mehta', parentId: 'par_9845098765', parentName: 'Sanjay Mehta', parentPhone: '9845098765', relation: 'father', isPrimary: true, canReceiveAlerts: true },
    { linkId: 'demo_stu_06_par_9765432190', studentUid: 'demo_stu_06', studentId: 'STU-2026-0006', studentName: 'Meera Iyer', parentId: 'par_9765432190', parentName: 'Padma Iyer', parentPhone: '9765432190', relation: 'mother', isPrimary: true, canReceiveAlerts: true },
    { linkId: 'demo_stu_07_par_9910099100', studentUid: 'demo_stu_07', studentId: 'STU-2026-0007', studentName: 'Vikram Singh', parentId: 'par_9910099100', parentName: 'Ajay Singh', parentPhone: '9910099100', relation: 'father', isPrimary: true, canReceiveAlerts: false },
    { linkId: 'demo_stu_08_par_9876543210', studentUid: 'demo_stu_08', studentId: 'STU-2026-0008', studentName: 'Priya Gupta', parentId: 'par_9876543210', parentName: 'Ramesh Sharma', parentPhone: '9876543210', relation: 'guardian', isPrimary: true, canReceiveAlerts: true },
    { linkId: 'demo_stu_09_par_9820012345', studentUid: 'demo_stu_09', studentId: 'STU-2026-0009', studentName: 'Siddharth Rao', parentId: 'par_9820012345', parentName: 'Mahesh Verma', parentPhone: '9820012345', relation: 'guardian', isPrimary: true, canReceiveAlerts: true },
    { linkId: 'demo_stu_10_par_9712345678', studentUid: 'demo_stu_10', studentId: 'STU-2026-0010', studentName: 'Neha Joshi', parentId: 'par_9712345678', parentName: 'Deepak Joshi', parentPhone: '9712345678', relation: 'father', isPrimary: true, canReceiveAlerts: true },
  ];

  const alertLogs: AlertLogRecord[] = [
    {
      alertId: 'alr_demo_1',
      studentUid: 'demo_stu_01',
      studentId: 'STU-2026-0001',
      studentName: 'Aarav Sharma',
      parentId: 'par_9876543210',
      parentName: 'Ramesh Sharma',
      parentPhone: '9876543210',
      type: 'low_attendance',
      message: 'Dear Parent, Aarav Sharma (ID: STU-2026-0001) has attendance of 68%, below the required 75%. Please contact the college.',
      channel: 'whatsapp',
      language: 'en',
      status: 'read',
      sentByUid: 'demo_adm_01',
    },
    {
      alertId: 'alr_demo_2',
      studentUid: 'demo_stu_05',
      studentId: 'STU-2026-0005',
      studentName: 'Kabir Mehta',
      parentId: 'par_9845098765',
      parentName: 'Sanjay Mehta',
      parentPhone: '9845098765',
      type: 'consecutive_absent',
      message: 'Dear Parent, Kabir Mehta (ID: STU-2026-0005) has been absent for 3 consecutive days.',
      channel: 'sms',
      language: 'en',
      status: 'failed',
      sentByUid: 'demo_tch_01',
    },
  ];

  const leaves: LeaveRequestRecord[] = [
    {
      leaveId: 'lv_demo_1',
      studentUid: 'demo_stu_01',
      studentId: 'STU-2026-0001',
      studentName: 'Aarav Sharma',
      courseCode: 'CS301',
      startDate: todayStr,
      endDate: todayStr,
      dayCount: 1,
      type: 'medical',
      reason: 'Dental appointment with clinic slip',
      status: 'pending',
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    },
  ];

  const manualApprovals: ManualApprovalRequest[] = [
    {
      requestId: 'man_demo_1',
      studentUid: 'demo_stu_03',
      studentId: 'STU-2026-0003',
      studentName: 'Rohan Verma',
      courseId: 'crs_cs301_a',
      courseCode: 'CS301',
      date: todayStr,
      reason: 'Dim lighting in Block A; face scan failed 3 times',
      failedAttempts: 3,
      status: 'pending',
      createdAtIso: new Date().toISOString(),
    },
  ];

  return {
    users: DEMO_ACCOUNTS.map((a) => a.profile),
    courses,
    logs,
    parents,
    parentLinks,
    alertLogs,
    leaves,
    manualApprovals,
    alertRule: {
      ruleId: 'default',
      thresholdPercent: 75,
      consecutiveAbsentDays: 3,
      frequency: 'daily',
      active: true,
      updatedByUid: 'demo_adm_01',
    },
    campusSettings: {
      campusName: 'SmartAttend Engineering Campus',
      campusLat: 28.6139,
      campusLng: 77.2090,
      geofenceRadiusMeters: 200,
      lateAfterHour: 9,
      lateAfterMinute: 10,
      shortageThresholdPct: 75,
      nextStudentSeq: 11,
      retentionDaysAfterExit: 90,
      qrBackupEnabled: true,
      scanWindowBeforeMin: 5,
      scanWindowAfterMin: 15,
      updatedByUid: 'demo_adm_01',
    },
  };
}
