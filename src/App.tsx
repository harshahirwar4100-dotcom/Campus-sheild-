import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  testConnection,
} from './lib/firebase';
import {
  DEFAULT_CAMPUS_SETTINGS,
  ensureUserProfile,
  fetchAllStudentsAndStaff,
  initDefaultCampusSettings,
  markFaceAttendance,
  saveCampusSettings,
  updateAttendanceRecord,
} from './lib/attendanceService';
import { getTodayDateString } from './lib/analyticsUtils';
import {
  DEFAULT_ALERT_RULE,
  fetchAlertRule,
  fetchAllParentsAndLinks,
} from './lib/parentService';
import { LanguageProvider } from './lib/i18n';
import { listOfflineScans, syncOfflineQueue } from './lib/offlineQueue';
import {
  buildDemoDataset,
  clearPortalSession,
  detectPortalFromPath,
  loadPortalSession,
  navigateToPortal,
  savePortalSession,
  SESSION_TIMEOUT_MS,
  touchPortalSession,
  type DemoAccount,
  type PortalKind,
  type PortalSession,
} from './lib/portalAuth';
import {
  appendAuditLog,
  loadManualApprovals,
  resolveManualApproval,
} from './lib/enterpriseService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SplashScreen } from './components/SplashScreen';
import { LogoMark } from './components/Logo';
import { StudentLogin } from './components/portals/StudentLogin';
import { StaffLogin } from './components/portals/StaffLogin';
import { AccessDenied } from './components/portals/AccessDenied';
import { StudentPortalShell, type StudentTab } from './components/portals/StudentPortalShell';
import { StaffPortalShell } from './components/portals/StaffPortalShell';
import { StudentRegistrationModal } from './components/StudentRegistrationModal';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { BrandAndDbStudio } from './components/BrandAndDbStudio';
import { TestChecklistModal } from './components/TestChecklistModal';
import { ToastHost, type ToastMessage } from './components/ToastHost';
import type {
  AlertLogRecord,
  AlertRuleRecord,
  AttendanceLogRecord,
  AttendanceStatus,
  CampusSettingsRecord,
  CourseRecord,
  EditReason,
  ManualApprovalRequest,
  NotificationRecord,
  ParentRecord,
  StudentParentLink,
  UserProfile,
} from './types';

function DualPortalApp() {
  const [showSplash, setShowSplash] = useState(true);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem('cs-theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  // URL-based portal route: '/' => student, '/staff' => staff
  const [portalRoute, setPortalRoute] = useState<PortalKind>(() => detectPortalFromPath());
  const [demoSession, setDemoSession] = useState<PortalSession | null>(() => loadPortalSession());
  const [studentTab, setStudentTab] = useState<StudentTab>('home');

  // Firebase live auth state
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [fbProfile, setFbProfile] = useState<UserProfile | null>(null);

  // Live Firestore collections
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [myLogs, setMyLogs] = useState<AttendanceLogRecord[]>([]);
  const [allLogs, setAllLogs] = useState<AttendanceLogRecord[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [campusSettings, setCampusSettings] = useState<CampusSettingsRecord>({
    ...DEFAULT_CAMPUS_SETTINGS,
    updatedByUid: 'system',
  });
  const [parents, setParents] = useState<ParentRecord[]>([]);
  const [parentLinks, setParentLinks] = useState<StudentParentLink[]>([]);
  const [alertLogs, setAlertLogs] = useState<AlertLogRecord[]>([]);
  const [alertRule, setAlertRule] = useState<AlertRuleRecord>({
    ...DEFAULT_ALERT_RULE,
    updatedByUid: 'system',
  });
  const [dataLoading, setDataLoading] = useState(true);

  // Rich local demo dataset state (used when signed in with Demo Student ID / Staff Email+OTP)
  const [demoData, setDemoData] = useState(() => buildDemoDataset());
  const [demoManualApprovals, setDemoManualApprovals] = useState<ManualApprovalRequest[]>(() => {
    const existing = loadManualApprovals();
    return existing.length > 0 ? existing : buildDemoDataset().manualApprovals;
  });

  // Overlays & connectivity
  const [showRegistration, setShowRegistration] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showBrandKit, setShowBrandKit] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const lastTouchRef = useRef(Date.now());

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  // Sync Tailwind dark class
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    window.localStorage.setItem('cs-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Browser URL route listener
  useEffect(() => {
    const onPop = () => setPortalRoute(detectPortalFromPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Idle session timeout enforcement for demo sessions
  useEffect(() => {
    if (!demoSession) return;
    const onActivity = () => {
      if (Date.now() - lastTouchRef.current > 15_000) {
        lastTouchRef.current = Date.now();
        touchPortalSession();
      }
    };
    window.addEventListener('click', onActivity);
    window.addEventListener('keydown', onActivity);
    const id = window.setInterval(() => {
      const maxIdle = SESSION_TIMEOUT_MS[demoSession.portal];
      if (Date.now() - lastTouchRef.current > maxIdle) {
        clearPortalSession();
        setDemoSession(null);
        pushToast('info', 'Session timed out', 'Please sign in again for security.');
      }
    }, 30_000);
    return () => {
      window.removeEventListener('click', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.clearInterval(id);
    };
  }, [demoSession, pushToast]);

  useEffect(() => {
    testConnection();
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user) {
        setFbProfile(null);
        setAuthReady(true);
        setDataLoading(false);
        return;
      }
      try {
        const ensured = await ensureUserProfile(user.uid, user.displayName || '', user.email || '');
        setFbProfile(ensured);
        if (ensured.role === 'admin') {
          const settings = await initDefaultCampusSettings(user.uid);
          setCampusSettings(settings);
        }
      } catch (err) {
        pushToast('error', 'Profile sync issue', err instanceof Error ? err.message : undefined);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [pushToast]);

  const isDemoMode = Boolean(demoSession);
  const activeProfile = isDemoMode ? demoSession!.user : fbProfile;
  const activeEmail = isDemoMode ? demoSession!.email : fbUser?.email || '';
  const activeUid = activeProfile?.uid || '';
  const activeRole = activeProfile?.role || 'student';
  const isStaffUser = activeRole === 'teacher' || activeRole === 'admin';

  // Firestore listeners (active only in real Google Auth mode)
  useEffect(() => {
    if (isDemoMode || !authReady || !fbUser?.uid) return;
    const uid = fbUser.uid;
    setDataLoading(true);
    const unsubCourses = onSnapshot(query(collection(db, 'courses'), limit(100)), (snap) => {
      setCourses(snap.docs.map((d) => d.data() as CourseRecord).sort((a, b) => a.code.localeCompare(b.code)));
    }, () => {});
    const unsubSettings = onSnapshot(doc(db, 'campusSettings', 'default'), (snap) => {
      if (snap.exists()) setCampusSettings(snap.data() as CampusSettingsRecord);
    }, () => {});
    const unsubLogs = onSnapshot(
      query(collection(db, 'attendanceLogs'), where('studentUid', '==', uid), limit(250)),
      (snap) => {
        setMyLogs(
          snap.docs
            .map((d) => d.data() as AttendanceLogRecord)
            .sort((a, b) => b.date.localeCompare(a.date) || b.timeLabel.localeCompare(a.timeLabel)),
        );
        setDataLoading(false);
      },
      () => setDataLoading(false),
    );
    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('recipientUid', '==', uid), limit(40)),
      (snap) => {
        setNotifications(snap.docs.map((d) => d.data() as NotificationRecord));
      },
      () => {},
    );
    return () => {
      unsubCourses();
      unsubSettings();
      unsubLogs();
      unsubNotifs();
    };
  }, [isDemoMode, authReady, fbUser?.uid]);

  useEffect(() => {
    if (isDemoMode || !authReady || !fbUser?.uid || !isStaffUser) return;
    fetchAllStudentsAndStaff().then(setDirectoryUsers).catch(() => {});
    fetchAlertRule().then(setAlertRule).catch(() => {});
    fetchAllParentsAndLinks()
      .then((bundle) => {
        setParents(bundle.parents);
        setParentLinks(bundle.links);
        setAlertLogs(bundle.alertLogs);
      })
      .catch(() => {});
    const unsubAll = onSnapshot(query(collection(db, 'attendanceLogs'), limit(400)), (snap) => {
      setAllLogs(snap.docs.map((d) => d.data() as AttendanceLogRecord));
    }, () => {});
    return unsubAll;
  }, [isDemoMode, authReady, fbUser?.uid, isStaffUser]);

  // Offline encrypted queue count & auto-sync
  const refreshOfflineCount = useCallback(async () => {
    if (!activeUid) {
      setPendingOfflineCount(0);
      return;
    }
    const items = await listOfflineScans(activeUid);
    setPendingOfflineCount(items.length);
  }, [activeUid]);

  const effectiveCourses = isDemoMode ? demoData.courses : courses;
  const effectiveSettings = isDemoMode ? demoData.campusSettings : campusSettings;
  const effectiveLogsAll = isDemoMode ? demoData.logs : allLogs;
  const effectiveMyLogs = useMemo(
    () => (isDemoMode ? demoData.logs.filter((l) => l.studentUid === activeUid) : myLogs),
    [isDemoMode, demoData.logs, activeUid, myLogs],
  );
  const effectiveUsers = isDemoMode ? demoData.users : directoryUsers;
  const effectiveParents = isDemoMode ? demoData.parents : parents;
  const effectiveParentLinks = isDemoMode ? demoData.parentLinks : parentLinks;
  const effectiveAlertLogs = isDemoMode ? demoData.alertLogs : alertLogs;
  const effectiveAlertRule = isDemoMode ? demoData.alertRule : alertRule;

  const handleSyncOffline = useCallback(async () => {
    if (!activeUid || !activeProfile || syncingOffline || !navigator.onLine) return;
    setSyncingOffline(true);
    try {
      const result = await syncOfflineQueue({
        studentUid: activeUid,
        submitOne: async (scan) => {
          if (isDemoMode) {
            setDemoData((prev) => ({
              ...prev,
              logs: [
                {
                  logId: scan.queueId,
                  studentUid: activeProfile.uid,
                  studentId: activeProfile.studentId || 'STU-DEMO',
                  studentName: activeProfile.displayName,
                  rollNo: activeProfile.rollNo || '',
                  courseId: scan.courseId,
                  courseCode: scan.courseCode,
                  courseName: scan.courseName,
                  year: activeProfile.year || '',
                  section: activeProfile.section || '',
                  date: scan.date,
                  timeLabel: scan.timeLabel,
                  status: 'present',
                  verificationMethod: 'offline_sync',
                  livenessPassed: true,
                  livenessChallenge: scan.livenessChallenge,
                  matchConfidence: scan.matchConfidence,
                  latitude: scan.latitude,
                  longitude: scan.longitude,
                  distanceMeters: scan.distanceMeters,
                  geofenceVerified: scan.geofenceVerified,
                  markedByUid: activeProfile.uid,
                  note: 'Synced from offline encrypted queue',
                  deviceId: scan.deviceId,
                  riskScore: scan.riskScore,
                  riskFlags: scan.riskFlags,
                  offlineSynced: true,
                },
                ...prev.logs,
              ],
            }));
            return;
          }
          const course =
            effectiveCourses.find((c) => c.courseId === scan.courseId) ||
            ({
              courseId: scan.courseId,
              code: scan.courseCode,
              name: scan.courseName,
              department: '',
              year: '',
              section: '',
              teacherUid: '',
              teacherName: '',
              room: '',
              schedule: '',
              sessionActive: false,
              activeDate: scan.date,
            } as CourseRecord);
          await markFaceAttendance({
            user: activeProfile,
            course,
            livenessChallenge: scan.livenessChallenge,
            matchConfidence: scan.matchConfidence,
            latitude: scan.latitude,
            longitude: scan.longitude,
            distanceMeters: scan.distanceMeters,
            geofenceVerified: scan.geofenceVerified,
            lateAfterHour: effectiveSettings.lateAfterHour,
            lateAfterMinute: effectiveSettings.lateAfterMinute,
            verificationMethod: 'offline_sync',
            deviceId: scan.deviceId,
            riskScore: scan.riskScore,
            riskFlags: scan.riskFlags,
            offlineSynced: true,
            dateOverride: scan.date,
            timeLabelOverride: scan.timeLabel,
          });
        },
      });
      await refreshOfflineCount();
      if (result.synced > 0) {
        pushToast('success', 'Offline scans synced', `${result.synced} record(s) uploaded.`);
      }
      if (result.expiredForApproval > 0) {
        pushToast('info', 'Expired scans queued', `${result.expiredForApproval} scan(s) older than 24h need teacher approval.`);
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [activeUid, activeProfile, syncingOffline, isDemoMode, effectiveCourses, effectiveSettings, refreshOfflineCount, pushToast]);

  useEffect(() => {
    refreshOfflineCount();
  }, [refreshOfflineCount]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      handleSyncOffline();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncOffline]);

  // Auth handlers
  const handleDemoLogin = (account: DemoAccount, deviceId: string) => {
    const session: PortalSession = {
      portal: account.portal,
      user: account.profile,
      email: account.email,
      authMode: 'demo',
      loginAtMs: Date.now(),
      lastActivityMs: Date.now(),
      deviceId,
      otpVerified: true,
    };
    savePortalSession(session);
    lastTouchRef.current = Date.now();
    setDemoSession(session);
    navigateToPortal(account.portal);
    appendAuditLog({
      actorUid: account.profile.uid,
      actorName: account.profile.displayName,
      actorRole: account.role,
      category: 'login',
      action: `Signed into ${account.portal} portal`,
      detail: `OTP verified · Device ${deviceId.slice(0, 12)}`,
    });
    pushToast('success', `Welcome, ${account.profile.displayName}`, `Signed into ${account.portal === 'staff' ? 'Staff Panel (/staff)' : 'Student App'}.`);
  };

  const handleGoogleLogin = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    clearPortalSession();
    setDemoSession(null);
    if (fbUser) await signOut(auth);
    setShowNotifications(false);
    setShowRegistration(false);
    setStudentTab('home');
  };

  // Staff actions (sync local demo state OR live Firestore)
  const handleCorrectRecord = async (
    logId: string,
    status: AttendanceStatus,
    reason: EditReason,
    note: string,
  ) => {
    if (isDemoMode) {
      setDemoData((prev) => ({
        ...prev,
        logs: prev.logs.map((l) =>
          l.logId === logId
            ? { ...l, status, note, lastEditReason: reason, editedCount: (l.editedCount || 0) + 1 }
            : l,
        ),
      }));
    } else if (activeProfile) {
      const target = effectiveLogsAll.find((l) => l.logId === logId);
      if (target) {
        await updateAttendanceRecord({
          actor: activeProfile,
          log: target,
          status,
          note,
          editReason: reason,
        });
      }
    }
  };

  const handleResolveManual = (req: ManualApprovalRequest, decision: 'approved' | 'rejected') => {
    if (!activeProfile) return;
    resolveManualApproval(
      req.requestId,
      decision === 'approved',
      decision === 'approved' ? 'Approved via Staff Panel' : 'Rejected via Staff Panel',
      activeProfile.uid,
      activeProfile.displayName,
      activeProfile.role,
    );
    setDemoManualApprovals((prev) =>
      prev.map((m) => (m.requestId === req.requestId ? { ...m, status: decision } : m)),
    );
    if (decision === 'approved') {
      const course = effectiveCourses.find((c) => c.courseId === req.courseId);
      if (isDemoMode && course) {
        setDemoData((prev) => ({
          ...prev,
          logs: [
            {
              logId: `man_${req.requestId}`,
              studentUid: req.studentUid,
              studentId: req.studentId,
              studentName: req.studentName,
              rollNo: '',
              courseId: course.courseId,
              courseCode: course.code,
              courseName: course.name,
              year: course.year,
              section: course.section,
              date: req.date,
              timeLabel: 'Manual',
              status: 'present',
              verificationMethod: 'manual_approved',
              livenessPassed: false,
              livenessChallenge: 'manual',
              matchConfidence: 0,
              latitude: 0,
              longitude: 0,
              distanceMeters: 0,
              geofenceVerified: true,
              markedByUid: activeProfile.uid,
              note: `Manual fallback approved: ${req.reason}`,
            },
            ...prev.logs,
          ],
        }));
      }
    }
    pushToast('success', `Request ${decision}`, `${req.studentName} · ${req.courseCode}`);
  };

  const handleSaveSettings = async (next: CampusSettingsRecord) => {
    if (isDemoMode) {
      setDemoData((prev) => ({ ...prev, campusSettings: next }));
    } else if (activeProfile) {
      await saveCampusSettings(activeProfile.uid, next);
      setCampusSettings(next);
    }
    appendAuditLog({
      actorUid: activeUid,
      actorName: activeProfile?.displayName || 'Admin',
      actorRole: activeRole,
      category: 'settings',
      action: 'Updated campus settings',
      detail: `Min ${next.shortageThresholdPct}%, geofence ${next.geofenceRadiusMeters}m, window +${next.scanWindowAfterMin ?? 15}m`,
    });
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );
  const todayLogs = useMemo(
    () => effectiveMyLogs.filter((l) => l.date === getTodayDateString()),
    [effectiveMyLogs],
  );

  // Loading gate
  if (!authReady && !isDemoMode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7FB] dark:bg-[#0B1120]">
        <LogoMark size={52} />
      </div>
    );
  }

  // Unauthenticated: show the login screen matching the active portal URL
  if (!activeProfile) {
    return (
      <>
        <AnimatePresence>
          {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
        </AnimatePresence>
        <ToastHost
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
        {portalRoute === 'staff' ? (
          <StaffLogin
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode((d) => !d)}
            onDemoLogin={handleDemoLogin}
            onGoogleLogin={handleGoogleLogin}
            onGoToStudentPortal={() => navigateToPortal('student')}
          />
        ) : (
          <StudentLogin
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode((d) => !d)}
            onDemoLogin={handleDemoLogin}
            onGoogleLogin={handleGoogleLogin}
            onGoToStaffPortal={() => navigateToPortal('staff')}
          />
        )}
      </>
    );
  }

  // Strict Role Guard: Block students from /staff with clean Access Denied screen
  if (portalRoute === 'staff' && !isStaffUser) {
    return (
      <AccessDenied
        role={activeRole}
        targetPortal="staff"
        onGoBack={() => navigateToPortal('student')}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <>
      <AnimatePresence>
        {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
      </AnimatePresence>
      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {portalRoute === 'staff' && isStaffUser ? (
        <StaffPortalShell
          actor={activeProfile}
          courses={effectiveCourses}
          users={effectiveUsers}
          logs={effectiveLogsAll}
          parents={effectiveParents}
          parentLinks={effectiveParentLinks}
          alertLogs={effectiveAlertLogs}
          manualApprovals={demoManualApprovals}
          alertRule={effectiveAlertRule}
          campusSettings={effectiveSettings}
          darkMode={darkMode}
          unreadCount={unreadCount}
          onToggleTheme={() => setDarkMode((d) => !d)}
          onOpenNotifications={() => setShowNotifications(true)}
          onOpenBrandKit={() => setShowBrandKit(true)}
          onCorrectRecord={handleCorrectRecord}
          onResolveManualApproval={handleResolveManual}
          onSaveSettings={handleSaveSettings}
          onSignOut={handleSignOut}
          onToast={pushToast}
        />
      ) : (
        <StudentPortalShell
          user={activeProfile}
          userEmail={activeEmail}
          courses={effectiveCourses}
          myLogs={effectiveMyLogs}
          todayLogs={todayLogs}
          campusSettings={effectiveSettings}
          dataLoading={!isDemoMode && dataLoading}
          darkMode={darkMode}
          unreadCount={unreadCount}
          isOnline={isOnline}
          pendingOfflineCount={pendingOfflineCount}
          syncingOffline={syncingOffline}
          activeTab={studentTab}
          onChangeTab={setStudentTab}
          onToggleTheme={() => setDarkMode((d) => !d)}
          onOpenNotifications={() => setShowNotifications(true)}
          onOpenEnrollment={() => setShowRegistration(true)}
          onOpenChecklist={() => setShowChecklist(true)}
          onSyncOffline={handleSyncOffline}
          onOfflineQueued={refreshOfflineCount}
          onAttendanceMarked={(log) => {
            if (isDemoMode) {
              setDemoData((prev) => ({ ...prev, logs: [log, ...prev.logs] }));
            }
          }}
          onSignOut={handleSignOut}
          onToast={pushToast}
        />
      )}

      <NotificationsDrawer
        open={showNotifications}
        notifications={notifications}
        onClose={() => setShowNotifications(false)}
      />

      <AnimatePresence>
        {showRegistration && (
          <StudentRegistrationModal
            user={activeProfile}
            userEmail={activeEmail}
            allowSkipClose
            onClose={() => setShowRegistration(false)}
            onComplete={(studentId) => {
              setShowRegistration(false);
              pushToast('success', 'Enrollment complete', `Student ID ${studentId} saved.`);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showBrandKit && <BrandAndDbStudio onClose={() => setShowBrandKit(false)} />}
      </AnimatePresence>

      <AnimatePresence>
        {showChecklist && <TestChecklistModal onClose={() => setShowChecklist(false)} />}
      </AnimatePresence>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <DualPortalApp />
      </LanguageProvider>
    </ErrorBoundary>
  );
}
