import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  CheckCircle2,
  Eye,
  Loader2,
  MapPin,
  MoveHorizontal,
  QrCode,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Smile,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  analyzeVideoFrame,
  captureAvatarThumbnail,
  initFaceEngine,
  matchDescriptorAgainstEnrolled,
  resetFaceMotionTracker,
  type FaceEngineMode,
} from '../lib/faceEngine';
import { computeRiskScore, verifyCampusGeofence, type GeoCheckResult } from '../lib/geofence';
import {
  checkDuplicateAttendance,
  loadDecryptedEmbeddings,
  markFaceAttendance,
} from '../lib/attendanceService';
import { bindOrCheckDevice } from '../lib/deviceService';
import { enqueueOfflineScan } from '../lib/offlineQueue';
import {
  submitManualApproval,
  verifyRotatingQrToken,
} from '../lib/enterpriseService';
import { formatTimeLabel, getTodayDateString } from '../lib/analyticsUtils';
import type {
  AttendanceLogRecord,
  CampusSettingsRecord,
  CourseRecord,
  LivenessChallenge,
  UserProfile,
} from '../types';

interface ScanScreenProps {
  user: UserProfile;
  courses: CourseRecord[];
  campusSettings: CampusSettingsRecord;
  todayLogs: AttendanceLogRecord[];
  onOpenEnrollment: () => void;
  onSuccessToast: (title: string, desc: string) => void;
  onErrorToast: (title: string, desc: string) => void;
  onAttendanceMarked: (log: AttendanceLogRecord) => void;
  onOfflineQueued?: () => void;
}

type ScanPhase =
  | 'idle'
  | 'checking_geo'
  | 'scanning'
  | 'liveness'
  | 'verifying'
  | 'success'
  | 'offline_saved'
  | 'failed';

const CHALLENGE_POOL: LivenessChallenge[] = ['blink', 'turn_left', 'turn_right', 'smile'];

function challengePrompt(c: LivenessChallenge): string {
  if (c === 'blink') return 'Blink slowly once';
  if (c === 'turn_left') return 'Turn your head slightly LEFT';
  if (c === 'turn_right') return 'Turn your head slightly RIGHT';
  if (c === 'smile') return 'Smile gently at the camera';
  return 'Move naturally';
}

export function ScanScreen({
  user,
  courses,
  campusSettings,
  todayLogs,
  onOpenEnrollment,
  onSuccessToast,
  onErrorToast,
  onAttendanceMarked,
  onOfflineQueued,
}: ScanScreenProps) {
  const activeCourses = useMemo(
    () => courses.filter((c) => c.sessionActive),
    [courses],
  );
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    activeCourses[0]?.courseId || courses[0]?.courseId || '',
  );

  useEffect(() => {
    if (!selectedCourseId && (activeCourses[0] || courses[0])) {
      setSelectedCourseId(activeCourses[0]?.courseId || courses[0]?.courseId || '');
    }
  }, [activeCourses, courses, selectedCourseId]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.courseId === selectedCourseId) || null,
    [courses, selectedCourseId],
  );

  const today = getTodayDateString();
  const alreadyMarkedForSelected = useMemo(
    () =>
      Boolean(
        selectedCourse &&
          todayLogs.some(
            (l) =>
              l.courseId === selectedCourse.courseId &&
              l.date === today &&
              l.studentUid === user.uid,
          ),
      ),
    [selectedCourse, todayLogs, today, user.uid],
  );

  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [challenge, setChallenge] = useState<LivenessChallenge>('blink');
  const [engineMode, setEngineMode] = useState<FaceEngineMode>('optical_fallback');
  const [geoResult, setGeoResult] = useState<GeoCheckResult | null>(null);
  const [statusMessage, setStatusMessage] = useState('Select a class and start live check-in.');
  const [livenessProgress, setLivenessProgress] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const [attemptsUsed, setAttemptsUsed] = useState(0);
  const [confidenceShown, setConfidenceShown] = useState(0);
  const [antiSpoofShown, setAntiSpoofShown] = useState(90);
  const [lowResMode, setLowResMode] = useState(false);
  const [qrTokenInput, setQrTokenInput] = useState('');
  const [showQrInput, setShowQrInput] = useState(false);
  const [manualReason, setManualReason] = useState('');
  const [manualSent, setManualSent] = useState(false);
  const [resultLog, setResultLog] = useState<AttendanceLogRecord | null>(null);
  const [errorDetail, setErrorDetail] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const activeRunRef = useRef(false);

  const stopCamera = useCallback(() => {
    activeRunRef.current = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startLiveScan = async () => {
    if (!selectedCourse) {
      onErrorToast('Select a course', 'Choose an active class session before scanning.');
      return;
    }
    if (!user.faceEnrolled) {
      onOpenEnrollment();
      return;
    }
    if (attemptsUsed >= 3) {
      setErrorDetail('3 attempts used. Submit a manual approval request below.');
      setPhase('failed');
      return;
    }

    // If teacher enabled QR backup and student entered a token, verify token first
    let method: 'face_liveness' | 'qr' = 'face_liveness';
    if (showQrInput && qrTokenInput.trim()) {
      const qrCheck = verifyRotatingQrToken(qrTokenInput, selectedCourse.courseId);
      if (!qrCheck.valid) {
        onErrorToast('QR Backup Invalid', qrCheck.reason || 'Token expired.');
        return;
      }
      method = 'qr';
    }

    setErrorDetail('');
    setResultLog(null);
    setLivenessProgress(0);
    setSecondsLeft(5);
    setConfidenceShown(0);
    setPhase('checking_geo');
    setStatusMessage('Checking device binding, duplicate logs & campus GPS...');

    const devCheck = bindOrCheckDevice({
      userUid: user.uid,
      studentId: user.studentId || 'STU',
      studentName: user.displayName,
    });

    try {
      if (navigator.onLine) {
        const dup = await checkDuplicateAttendance(selectedCourse.courseId, today, user.uid);
        if (dup) {
          setPhase('failed');
          setErrorDetail(`You have already marked attendance for ${selectedCourse.code} today.`);
          return;
        }
      }

      const geo = await verifyCampusGeofence(
        campusSettings.campusLat,
        campusSettings.campusLng,
        campusSettings.geofenceRadiusMeters,
      );
      setGeoResult(geo);

      if (!geo.withinRadius) {
        setPhase('failed');
        setErrorDetail(
          `Outside campus geofence (${geo.distanceMeters}m away; allowed radius is ${campusSettings.geofenceRadiusMeters}m).`,
        );
        return;
      }

      const enrolled = await loadDecryptedEmbeddings(user.uid);
      if (!enrolled.length) {
        setPhase('failed');
        setErrorDetail('No enrolled face profile found. Please re-enroll in Profile.');
        return;
      }

      const mode = await initFaceEngine();
      setEngineMode(mode);
      resetFaceMotionTracker();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: lowResMode ? 320 : 640 },
          height: { ideal: lowResMode ? 240 : 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const pickedChallenge = CHALLENGE_POOL[Math.floor(Math.random() * CHALLENGE_POOL.length)];
      setChallenge(pickedChallenge);
      setPhase('scanning');
      setStatusMessage('Align your face inside the oval frame');
      activeRunRef.current = true;

      let sawFaceStable = 0;
      let eyeClosedFrames = 0;
      let blinkComplete = false;
      let yawMin = 0;
      let yawMax = 0;
      let motionAccum = 0;
      let latestSpoof = 90;
      const matchSamples: number[][] = [];
      let challengeStartTime = 0;
      const scanStartTime = performance.now();

      const failAttempt = (reason: string) => {
        stopCamera();
        setAttemptsUsed((c) => c + 1);
        setPhase('failed');
        setErrorDetail(reason);
      };

      const runLoop = async (ts: number) => {
        if (!activeRunRef.current || !videoRef.current) return;

        // Hard 15s cap before face locks
        if (challengeStartTime === 0 && ts - scanStartTime > 15000) {
          failAttempt('No stable face detected. Move to better light and try again.');
          return;
        }

        const frame = analyzeVideoFrame(videoRef.current, ts);
        latestSpoof = frame.antiSpoofScore;
        setAntiSpoofShown(latestSpoof);

        if (!frame.faceDetected) {
          setStatusMessage(frame.qualityHint);
          rafRef.current = requestAnimationFrame(runLoop);
          return;
        }

        if (frame.isSpoofSuspected && sawFaceStable > 10) {
          failAttempt('Possible photo/screen replay detected. Use your live face directly in front of the camera.');
          return;
        }

        sawFaceStable++;
        if (frame.descriptor && matchSamples.length < 6) {
          matchSamples.push(frame.descriptor);
        }

        if (sawFaceStable >= 6 && challengeStartTime === 0) {
          challengeStartTime = ts;
          setPhase('liveness');
          setStatusMessage(challengePrompt(pickedChallenge));
        }

        if (challengeStartTime > 0) {
          const elapsed = ts - challengeStartTime;
          setSecondsLeft(Math.max(0, Math.ceil((5000 - elapsed) / 1000)));
          if (elapsed > 5000) {
            failAttempt('5-second liveness challenge timed out. Static photos are blocked — try again.');
            return;
          }

          let passed = false;
          if (frame.mode === 'mediapipe') {
            if (pickedChallenge === 'blink') {
              const ear = frame.earAvg ?? 0.3;
              if (ear < 0.21) {
                eyeClosedFrames++;
                setLivenessProgress((p) => Math.max(p, 60));
              } else if (eyeClosedFrames >= 1 && ear > 0.25) {
                blinkComplete = true;
              }
              passed = blinkComplete;
            } else if (pickedChallenge === 'turn_left') {
              const yaw = frame.yaw ?? 0;
              yawMin = Math.min(yawMin, yaw);
              setLivenessProgress(Math.min(100, Math.round((Math.abs(yawMin) / 0.22) * 100)));
              passed = yawMin <= -0.2;
            } else if (pickedChallenge === 'turn_right') {
              const yaw = frame.yaw ?? 0;
              yawMax = Math.max(yawMax, yaw);
              setLivenessProgress(Math.min(100, Math.round((yawMax / 0.22) * 100)));
              passed = yawMax >= 0.2;
            } else if (pickedChallenge === 'smile') {
              const s = frame.smileScore ?? 0;
              setLivenessProgress(Math.min(100, Math.round((s / 0.45) * 100)));
              passed = s >= 0.45;
            }
          } else {
            if (frame.motionDelta >= 2.5) motionAccum += frame.motionDelta;
            const pct = Math.min(100, Math.round((motionAccum / 30) * 100));
            setLivenessProgress(pct);
            passed = motionAccum >= 30 && elapsed >= 900;
          }

          if (passed) {
            setLivenessProgress(100);
            activeRunRef.current = false;
            setPhase('verifying');
            setStatusMessage('Matching encrypted face embedding...');

            const candidates = frame.descriptor ? [frame.descriptor, ...matchSamples] : matchSamples;
            let bestPct = 0;
            let anyMatched = false;
            for (const cand of candidates) {
              const res = matchDescriptorAgainstEnrolled(cand, enrolled);
              if (res.confidencePct > bestPct) bestPct = res.confidencePct;
              if (res.matched) anyMatched = true;
            }
            setConfidenceShown(bestPct);
            stopCamera();

            if (!anyMatched) {
              setAttemptsUsed((c) => c + 1);
              setPhase('failed');
              setErrorDetail(
                `Face match confidence too low (${bestPct.toFixed(1)}%). Attempt ${attemptsUsed + 1}/3.`,
              );
              onErrorToast('Verification failed', 'Face did not match your enrolled profile.');
              return;
            }

            const risk = computeRiskScore({
              geofenceVerified: true,
              mockLocationFlag: geo.mockLocationFlag,
              antiSpoofScore: latestSpoof,
              sharedDevice: devCheck.sharedAcrossStudents,
              deviceMismatch: devCheck.mismatch,
              offlineDelayed: !navigator.onLine,
            });

            // Offline encrypted IndexedDB fallback
            if (!navigator.onLine) {
              await enqueueOfflineScan({
                studentUid: user.uid,
                courseId: selectedCourse.courseId,
                courseCode: selectedCourse.code,
                courseName: selectedCourse.name,
                date: today,
                originalTimestampMs: Date.now(),
                timeLabel: formatTimeLabel(new Date()),
                livenessChallenge: pickedChallenge,
                matchConfidence: bestPct,
                latitude: geo.latitude,
                longitude: geo.longitude,
                distanceMeters: geo.distanceMeters,
                geofenceVerified: true,
                deviceId: devCheck.deviceId,
                riskScore: risk.riskScore,
                riskFlags: risk.riskFlags,
                verificationMethod: 'offline_sync',
              });
              setPhase('offline_saved');
              onOfflineQueued?.();
              onSuccessToast(
                'Saved offline (encrypted)',
                'Will sync automatically when internet returns.',
              );
              return;
            }

            try {
              const savedLog = await markFaceAttendance({
                user,
                course: selectedCourse,
                livenessChallenge: pickedChallenge,
                matchConfidence: bestPct,
                latitude: geo.latitude,
                longitude: geo.longitude,
                distanceMeters: geo.distanceMeters,
                geofenceVerified: true,
                lateAfterHour: campusSettings.lateAfterHour,
                lateAfterMinute: campusSettings.lateAfterMinute,
                verificationMethod: method,
                deviceId: devCheck.deviceId,
                riskScore: risk.riskScore,
                riskFlags: risk.riskFlags,
                mockLocationFlag: geo.mockLocationFlag,
                antiSpoofScore: latestSpoof,
              });
              setResultLog(savedLog);
              setAttemptsUsed(0);
              setPhase('success');
              setStatusMessage(`Marked ${savedLog.status.toUpperCase()} for ${selectedCourse.code}`);
              onAttendanceMarked(savedLog);
              onSuccessToast(
                `Attendance marked · ${selectedCourse.code}`,
                `${savedLog.status.toUpperCase()} (${bestPct.toFixed(1)}% match · Risk ${risk.riskScore})`,
              );
            } catch (err) {
              setPhase('failed');
              setErrorDetail(err instanceof Error ? err.message : 'Could not save attendance log.');
            }
            return;
          }
        }

        rafRef.current = requestAnimationFrame(runLoop);
      };

      rafRef.current = requestAnimationFrame(runLoop);
    } catch (err) {
      stopCamera();
      setAttemptsUsed((c) => c + 1);
      setPhase('failed');
      setErrorDetail(err instanceof Error ? err.message : 'Scan could not start.');
    }
  };

  const handleManualRequest = () => {
    if (!selectedCourse || !manualReason.trim()) return;
    const thumb = videoRef.current ? captureAvatarThumbnail(videoRef.current, 96) : '';
    submitManualApproval({
      studentUid: user.uid,
      studentId: user.studentId || 'STU',
      studentName: user.displayName,
      courseId: selectedCourse.courseId,
      courseCode: selectedCourse.code,
      date: today,
      reason: manualReason.trim(),
      selfieThumb: thumb || user.avatarThumb,
      failedAttempts: attemptsUsed,
    });
    setManualSent(true);
    onSuccessToast('Manual approval requested', 'Sent to faculty for review.');
  };

  const handleReset = () => {
    stopCamera();
    setPhase('idle');
    setErrorDetail('');
    setLivenessProgress(0);
    setConfidenceShown(0);
    setStatusMessage('Select a class and start live check-in.');
  };

  const isCameraActive = phase === 'scanning' || phase === 'liveness' || phase === 'verifying';

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <div className="surface-card overflow-hidden rounded-3xl p-4 sm:p-5">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#0F172A]">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full -scale-x-100 object-cover transition-opacity duration-300 ${
                isCameraActive ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {isCameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <motion.div
                  animate={{ scale: phase === 'liveness' ? [1, 1.03, 1] : 1, opacity: [0.85, 1, 0.85] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                  className={`relative h-[68%] w-[46%] rounded-[50%] border-2 transition-colors ${
                    phase === 'verifying'
                      ? 'border-[#10B981]'
                      : phase === 'liveness'
                        ? 'border-[#F59E0B]'
                        : 'border-[#818CF8]'
                  } shadow-[0_0_0_9999px_rgba(15,23,42,0.48)]`}
                >
                  <div className="absolute inset-x-4 top-6 bottom-6 overflow-hidden rounded-[50%]">
                    <div className="scan-laser h-0.5 w-full bg-gradient-to-r from-transparent via-[#10B981] to-transparent shadow-[0_0_12px_#10B981]" />
                  </div>
                </motion.div>

                <div className="absolute top-3 right-3 rounded-xl bg-black/60 px-2.5 py-1 font-mono text-[11px] text-white backdrop-blur-sm">
                  {phase === 'liveness' ? `${secondsLeft}s · ` : ''}
                  Depth {antiSpoofShown}%
                </div>

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-8 pb-4 text-center">
                  <div className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                    {phase === 'liveness' && challenge === 'blink' && <Eye className="h-4 w-4 text-[#F59E0B]" />}
                    {phase === 'liveness' && (challenge === 'turn_left' || challenge === 'turn_right') && (
                      <MoveHorizontal className="h-4 w-4 text-[#F59E0B]" />
                    )}
                    {phase === 'liveness' && challenge === 'smile' && <Smile className="h-4 w-4 text-[#F59E0B]" />}
                    {phase === 'verifying' && <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />}
                    <span>{statusMessage}</span>
                  </div>
                  {phase === 'liveness' && (
                    <div className="mx-auto mt-2.5 h-1.5 w-44 overflow-hidden rounded-full bg-white/20">
                      <motion.div className="h-full bg-[#10B981]" animate={{ width: `${livenessProgress}%` }} />
                    </div>
                  )}
                  <p className="mt-1.5 text-[11px] text-slate-300">
                    Attempt {Math.min(3, attemptsUsed + 1)}/3 · {engineMode === 'mediapipe' ? 'MediaPipe 3D landmarks' : 'Texture + optical check'}
                  </p>
                </div>
              </div>
            )}

            <AnimatePresence mode="wait">
              {phase === 'idle' && (
                <motion.div
                  key="idle"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white"
                >
                  <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-[#4F46E5]/20 text-[#818CF8]">
                    <ScanFace className="h-10 w-10" />
                  </div>
                  <h3 className="font-display text-lg font-semibold">Anti-Proxy Face Check-In</h3>
                  <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-300">
                    Random blink, head-turn, or smile challenge (5s timeout, 3 attempts), texture spoof check, device binding, and campus geofence.
                  </p>
                </motion.div>
              )}

              {phase === 'checking_geo' && (
                <motion.div
                  key="geo"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white"
                >
                  <Loader2 className="mb-4 h-10 w-10 animate-spin text-[#818CF8]" />
                  <p className="text-xs text-slate-300">{statusMessage}</p>
                </motion.div>
              )}

              {phase === 'offline_saved' && (
                <motion.div
                  key="offline"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#0F172A] via-[#78350F] to-[#0F172A] p-6 text-center text-white"
                >
                  <WifiOff className="mb-3 h-14 w-14 text-[#F59E0B]" />
                  <h3 className="font-display text-xl font-semibold">Saved Offline (Encrypted)</h3>
                  <p className="mt-1.5 max-w-xs text-xs text-amber-100">
                    Stored securely in your device vault. It will auto-sync with its original timestamp once internet returns (valid 24 hours).
                  </p>
                </motion.div>
              )}

              {phase === 'success' && resultLog && (
                <motion.div
                  key="success"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#0F172A] via-[#064E3B] to-[#0F172A] p-6 text-center text-white"
                >
                  <CheckCircle2 className="mb-3 h-14 w-14 text-[#10B981]" />
                  <h3 className="font-display text-2xl font-semibold">
                    {resultLog.status === 'late' ? 'Marked Late' : 'Attendance Marked'}
                  </h3>
                  <p className="mt-1.5 text-sm text-emerald-100">
                    {resultLog.courseCode} · {resultLog.timeLabel} · {resultLog.date}
                  </p>
                  <p className="mt-2 font-mono text-xs text-emerald-200/80 tabular-nums">
                    Match {confidenceShown.toFixed(1)}% · {resultLog.distanceMeters}m · Risk {resultLog.riskScore ?? 0}
                  </p>
                </motion.div>
              )}

              {phase === 'failed' && (
                <motion.div
                  key="failed"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#0F172A] via-[#4C0519] to-[#0F172A] p-6 text-center text-white"
                >
                  <XCircle className="mb-3 h-14 w-14 text-rose-400" />
                  <h3 className="font-display text-xl font-semibold">Check-In Blocked</h3>
                  <p className="mt-2 max-w-sm text-xs leading-relaxed text-rose-100">{errorDetail}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {isCameraActive ? (
              <button
                type="button"
                onClick={handleReset}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-2xl bg-slate-100 px-5 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel Scan
              </button>
            ) : (
              <button
                type="button"
                onClick={phase === 'success' || phase === 'offline_saved' ? handleReset : startLiveScan}
                disabled={phase === 'checking_geo' || !selectedCourse || alreadyMarkedForSelected}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#4F46E5] px-5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-[#4338CA] disabled:opacity-50"
              >
                <Camera className="h-4 w-4" />
                <span>
                  {!user.faceEnrolled
                    ? 'Enroll Face First'
                    : alreadyMarkedForSelected
                      ? 'Already Marked Today'
                      : phase === 'success' || phase === 'offline_saved'
                        ? 'Scan Another Class'
                        : attemptsUsed >= 3
                          ? '3 Attempts Used'
                          : 'Start Live Check-In'}
                </span>
              </button>
            )}
          </div>

          {/* Low-end mode & QR Backup controls */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={lowResMode}
                onChange={(e) => setLowResMode(e.target.checked)}
                className="accent-[#4F46E5]"
              />
              Low-end phone mode (320×240)
            </label>
            {campusSettings.qrBackupEnabled && (
              <button
                type="button"
                onClick={() => setShowQrInput((s) => !s)}
                className="inline-flex items-center gap-1 font-semibold text-[#4F46E5] dark:text-indigo-300"
              >
                <QrCode className="h-3.5 w-3.5" />
                {showQrInput ? 'Hide QR Backup' : 'Use QR Backup'}
              </button>
            )}
          </div>

          {showQrInput && (
            <input
              type="text"
              value={qrTokenInput}
              onChange={(e) => setQrTokenInput(e.target.value)}
              placeholder="Paste live rotating QR code token (SAQR|...)"
              className="mt-2.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          )}

          {/* Manual Approval Fallback after 3 failed attempts */}
          {attemptsUsed >= 3 && !manualSent && (
            <div className="mt-4 space-y-2.5 rounded-2xl bg-amber-500/10 p-4 text-xs">
              <p className="font-semibold text-amber-800 dark:text-amber-200">
                Face mismatch fallback: Request manual teacher approval
              </p>
              <input
                type="text"
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder="Reason (e.g., dim light, camera glitch, glasses)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleManualRequest}
                disabled={!manualReason.trim()}
                className="rounded-xl bg-amber-500 px-4 py-2 font-semibold text-[#0F172A] disabled:opacity-50"
              >
                Request Manual Approval
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Side Controls */}
      <div className="space-y-5 lg:col-span-5">
        <div className="surface-card rounded-3xl p-5 sm:p-6">
          <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
            Select Class Session
          </h3>
          <div className="mt-3 space-y-2">
            {courses.slice(0, 6).map((course) => {
              const isSelected = course.courseId === selectedCourseId;
              const markedToday = todayLogs.some(
                (l) => l.courseId === course.courseId && l.date === today && l.studentUid === user.uid,
              );
              return (
                <button
                  key={course.courseId}
                  type="button"
                  onClick={() => {
                    setSelectedCourseId(course.courseId);
                    if (phase !== 'idle') handleReset();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl p-3.5 text-left transition ${
                    isSelected
                      ? 'bg-[#4F46E5]/10 ring-1.5 ring-[#4F46E5] dark:bg-[#4F46E5]/20'
                      : 'bg-slate-100/70 hover:bg-slate-200/70 dark:bg-slate-800/60 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F172A] dark:text-white">
                      {course.code} · {course.name}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {course.room} · {course.sessionActive ? 'Session open' : 'Session paused'}
                    </p>
                  </div>
                  {markedToday ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#10B981]" />
                  ) : (
                    <span className="text-xs font-medium text-slate-400">Sec {course.section}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="surface-card rounded-3xl p-5 sm:p-6">
          <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
            Anti-Proxy Checks
          </h3>
          <div className="mt-3 divide-y divide-slate-200/70 text-xs dark:divide-slate-800">
            <div className="flex items-center justify-between py-2.5">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <ScanFace className="h-4 w-4 text-[#4F46E5]" /> Face Liveness
              </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                5s · 3 attempts
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <MapPin className="h-4 w-4 text-[#4F46E5]" /> Campus Geofence
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                {geoResult ? `${geoResult.distanceMeters}m / ` : ''}
                {campusSettings.geofenceRadiusMeters}m
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <ShieldCheck className="h-4 w-4 text-[#4F46E5]" /> Texture Anti-Spoof
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                {antiSpoofShown}%
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <ShieldAlert className="h-4 w-4 text-[#F59E0B]" /> Mock GPS Guard
              </span>
              <span className={geoResult?.mockLocationFlag ? 'font-semibold text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}>
                {geoResult?.mockLocationFlag ? 'Flagged' : 'Clean'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
