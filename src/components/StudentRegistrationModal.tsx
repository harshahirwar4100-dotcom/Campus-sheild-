import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Lock,
  RefreshCw,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  analyzeVideoFrame,
  captureAvatarThumbnail,
  compressImageFileToThumb,
  initFaceEngine,
} from '../lib/faceEngine';
import { completeStudentRegistration, loadDecryptedPhone } from '../lib/attendanceService';
import {
  findParentByPhone,
  isValidEmail,
  isValidIndianPhone,
  normalizeIndianPhone,
  saveParentContactsForStudent,
} from '../lib/parentService';
import { DpdpConsentGate } from './DpdpConsentPanel';
import { loadConsents } from '../lib/enterpriseService';
import type {
  AlertChannel,
  AlertLanguage,
  ParentRecord,
  ParentRelation,
  UserProfile,
} from '../types';

interface StudentRegistrationModalProps {
  user: UserProfile;
  userEmail: string;
  onClose?: () => void;
  onComplete: (updatedStudentId: string) => void;
  allowSkipClose?: boolean;
}

const DEPARTMENTS = [
  'Computer Science',
  'Information Tech',
  'AI & Data Science',
  'Electronics & Comm',
  'Mechanical Engineering',
  'Civil Engineering',
  'Business Administration',
];

const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
const SECTIONS = ['A', 'B', 'C', 'D'];
const POSE_PROMPTS = [
  'Look straight ahead',
  'Tilt slightly left',
  'Tilt slightly right',
  'Gentle smile, front view',
  'Look slightly upward',
];

export function StudentRegistrationModal({
  user,
  userEmail,
  onClose,
  onComplete,
  allowSkipClose = false,
}: StudentRegistrationModalProps) {
  const [step, setStep] = useState<'details' | 'parents' | 'enroll'>('details');
  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [rollNo, setRollNo] = useState(user.rollNo || '');
  const [course, setCourse] = useState(user.course || 'B.Tech Computer Science');
  const [department, setDepartment] = useState(user.department || 'Computer Science');
  const [year, setYear] = useState(user.year || '3rd Year');
  const [section, setSection] = useState(user.section || 'A');
  const [phone, setPhone] = useState('');
  const [avatarThumb, setAvatarThumb] = useState(user.avatarThumb || '');

  // Parent / Guardian fields
  const [fatherName, setFatherName] = useState('');
  const [fatherPhone, setFatherPhone] = useState('');
  const [fatherEmail, setFatherEmail] = useState('');
  const [fatherOccupation, setFatherOccupation] = useState('');
  const [fatherExisting, setFatherExisting] = useState<ParentRecord | null>(null);
  const [linkFatherExisting, setLinkFatherExisting] = useState(true);

  const [motherName, setMotherName] = useState('');
  const [motherPhone, setMotherPhone] = useState('');
  const [motherEmail, setMotherEmail] = useState('');
  const [motherExisting, setMotherExisting] = useState<ParentRecord | null>(null);
  const [linkMotherExisting, setLinkMotherExisting] = useState(true);

  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('');
  const [guardianExisting, setGuardianExisting] = useState<ParentRecord | null>(null);
  const [linkGuardianExisting, setLinkGuardianExisting] = useState(true);

  const [primaryRelation, setPrimaryRelation] = useState<ParentRelation>('father');
  const [preferredChannel, setPreferredChannel] = useState<AlertChannel>('whatsapp');
  const [language, setLanguage] = useState<AlertLanguage>('en');
  const [parentConsent, setParentConsent] = useState(true);

  // Camera enrollment state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [faceReady, setFaceReady] = useState(false);
  const [qualityHint, setQualityHint] = useState('Initializing face tracker...');
  const [engineMode, setEngineMode] = useState<'mediapipe' | 'optical_fallback'>('optical_fallback');
  const [samples, setSamples] = useState<number[][]>([]);
  const [sampleThumbs, setSampleThumbs] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(() =>
    loadConsents(user.uid).some((c) => c.type === 'biometric_face' && !c.withdrawnAtIso),
  );

  useEffect(() => {
    loadDecryptedPhone(user.uid).then((saved) => {
      if (saved) setPhone(saved);
    });
  }, [user.uid]);

  // Sibling detection lookups when 10-digit Indian phone is entered
  useEffect(() => {
    if (isValidIndianPhone(fatherPhone)) {
      findParentByPhone(fatherPhone).then(setFatherExisting);
    } else {
      setFatherExisting(null);
    }
  }, [fatherPhone]);

  useEffect(() => {
    if (isValidIndianPhone(motherPhone)) {
      findParentByPhone(motherPhone).then(setMotherExisting);
    } else {
      setMotherExisting(null);
    }
  }, [motherPhone]);

  useEffect(() => {
    if (isValidIndianPhone(guardianPhone)) {
      findParentByPhone(guardianPhone).then(setGuardianExisting);
    } else {
      setGuardianExisting(null);
    }
  }, [guardianPhone]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError('');
    setQualityHint('Requesting camera access...');
    try {
      const mode = await initFaceEngine();
      setEngineMode(mode);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);

      const loop = (ts: number) => {
        if (videoRef.current && videoRef.current.readyState >= 2) {
          const frame = analyzeVideoFrame(videoRef.current, ts);
          setFaceReady(frame.faceDetected);
          setQualityHint(frame.qualityHint);
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Camera access was blocked. Allow camera permission to enroll your face.',
      );
    }
  }, []);

  useEffect(() => {
    if (step === 'enroll' && consentAccepted) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [step, consentAccepted, startCamera, stopCamera]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const thumb = await compressImageFileToThumb(file, 128);
      setAvatarThumb(thumb);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Invalid photo selected.');
    }
  };

  const handleNextFromDetails = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (displayName.trim().length < 2) {
      setFormError('Enter your full name.');
      return;
    }
    if (!rollNo.trim()) {
      setFormError('Enter your college roll number.');
      return;
    }
    if (phone.trim().length < 7) {
      setFormError('Enter a valid phone number.');
      return;
    }
    setStep('parents');
  };

  const handleNextFromParents = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const hasFather = Boolean(fatherName.trim() || fatherPhone.trim());
    const hasMother = Boolean(motherName.trim() || motherPhone.trim());
    const hasGuardian = Boolean(guardianName.trim() || guardianPhone.trim());

    if (!hasFather && !hasMother && !hasGuardian) {
      setFormError('Add at least one parent or guardian contact.');
      return;
    }
    if (hasFather) {
      if (!fatherName.trim() && !fatherExisting) {
        setFormError('Enter father’s full name.');
        return;
      }
      if (!isValidIndianPhone(fatherPhone)) {
        setFormError('Enter a valid 10-digit Indian phone number for Father (starts with 6–9).');
        return;
      }
      if (!isValidEmail(fatherEmail)) {
        setFormError('Enter a valid email address for Father.');
        return;
      }
    }
    if (hasMother) {
      if (!motherName.trim() && !motherExisting) {
        setFormError('Enter mother’s full name.');
        return;
      }
      if (!isValidIndianPhone(motherPhone)) {
        setFormError('Enter a valid 10-digit Indian phone number for Mother (starts with 6–9).');
        return;
      }
      if (!isValidEmail(motherEmail)) {
        setFormError('Enter a valid email address for Mother.');
        return;
      }
    }
    if (hasGuardian) {
      if (!guardianName.trim() && !guardianExisting) {
        setFormError('Enter local guardian’s full name.');
        return;
      }
      if (!isValidIndianPhone(guardianPhone)) {
        setFormError('Enter a valid 10-digit Indian phone number for Local Guardian.');
        return;
      }
    }
    if (!parentConsent) {
      setFormError('Parent consent checkbox is required for attendance alerts.');
      return;
    }

    // Ensure selected primary actually has a phone entry
    if (primaryRelation === 'father' && !hasFather) {
      setPrimaryRelation(hasMother ? 'mother' : 'guardian');
    } else if (primaryRelation === 'mother' && !hasMother) {
      setPrimaryRelation(hasFather ? 'father' : 'guardian');
    } else if (primaryRelation === 'guardian' && !hasGuardian) {
      setPrimaryRelation(hasFather ? 'father' : 'mother');
    }

    setStep('enroll');
  };

  const captureSample = () => {
    if (!videoRef.current || samples.length >= 5) return;
    setFormError('');
    const frame = analyzeVideoFrame(videoRef.current, performance.now());
    if (!frame.faceDetected || !frame.descriptor) {
      setFormError('No face detected clearly. Center your face in good light and try again.');
      return;
    }
    const thumb = captureAvatarThumbnail(videoRef.current, 128);
    setSamples((prev) => [...prev, frame.descriptor!]);
    setSampleThumbs((prev) => [...prev, thumb]);
    if (!avatarThumb && thumb) {
      setAvatarThumb(thumb);
    }
  };

  const handleResetSamples = () => {
    setSamples([]);
    setSampleThumbs([]);
    setFormError('');
  };

  const handleFinish = async () => {
    if (samples.length < 3) {
      setFormError('Capture at least 3 live face photos before completing enrollment.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const { studentId } = await completeStudentRegistration({
        uid: user.uid,
        displayName,
        email: userEmail,
        phone,
        rollNo,
        course,
        year,
        section,
        department,
        avatarThumb,
        existingStudentId: user.studentId,
        descriptors: samples,
      });

      await saveParentContactsForStudent({
        actorUid: user.uid,
        studentUid: user.uid,
        studentId,
        studentName: displayName,
        father: {
          name: fatherExisting && linkFatherExisting ? fatherExisting.name : fatherName,
          phone: normalizeIndianPhone(fatherPhone),
          email: fatherEmail,
          occupation: fatherOccupation,
          linkExisting: Boolean(fatherExisting && linkFatherExisting),
        },
        mother: {
          name: motherExisting && linkMotherExisting ? motherExisting.name : motherName,
          phone: normalizeIndianPhone(motherPhone),
          email: motherEmail,
          linkExisting: Boolean(motherExisting && linkMotherExisting),
        },
        guardian:
          guardianPhone.trim()
            ? {
                name: guardianExisting && linkGuardianExisting ? guardianExisting.name : guardianName,
                phone: normalizeIndianPhone(guardianPhone),
                email: '',
                guardianRelation,
                linkExisting: Boolean(guardianExisting && linkGuardianExisting),
              }
            : undefined,
        primaryRelation,
        preferredChannel,
        language,
        consentGiven: parentConsent,
      });

      stopCamera();
      onComplete(studentId);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save registration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.98 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="surface-card flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/70 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0F172A] dark:text-white">
              {step === 'details'
                ? 'Student Registration'
                : step === 'parents'
                  ? 'Parent / Guardian Details'
                  : 'Live Face Enrollment'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {step === 'details'
                ? 'Step 1 of 3 · Academic profile'
                : step === 'parents'
                  ? 'Step 2 of 3 · Sibling-safe parent contacts & alert consent'
                  : `Step 3 of 3 · Capture ${samples.length}/5 samples (min 3)`}
            </p>
          </div>
          {allowSkipClose && onClose && (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Close registration"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {formError && (
            <div className="mb-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          {step === 'details' && (
            <form id="student-reg-form" onSubmit={handleNextFromDetails} className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-indigo-500/10 text-[#4F46E5] dark:bg-indigo-500/20 dark:text-indigo-300">
                  {avatarThumb ? (
                    <img src={avatarThumb} alt="Profile preview" className="h-full w-full object-cover" />
                  ) : (
                    <span className="font-display text-xl font-semibold">
                      {(displayName || 'S').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </div>
                <div>
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                    <Upload className="h-4 w-4" />
                    <span>Upload Photo (Optional)</span>
                    <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                  </label>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Or auto-captured during face enrollment.
                  </p>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Full Name</label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none transition focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Roll Number</label>
                  <input
                    type="text"
                    required
                    value={rollNo}
                    onChange={(e) => setRollNo(e.target.value)}
                    placeholder="e.g. 26CS042"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] outline-none transition focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Course / Program</label>
                  <input
                    type="text"
                    required
                    value={course}
                    onChange={(e) => setCourse(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Department</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Academic Year</label>
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Section</label>
                  <select
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {SECTIONS.map((s) => <option key={s} value={s}>Section {s}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Email (Verified)</label>
                  <input
                    type="email"
                    value={userEmail}
                    readOnly
                    className="w-full rounded-xl border border-slate-200/70 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Student Phone</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0F172A] outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </form>
          )}

          {step === 'parents' && (
            <form id="parent-reg-form" onSubmit={handleNextFromParents} className="space-y-5">
              {/* Father */}
              <div className="space-y-3 rounded-2xl bg-slate-100/70 p-4 dark:bg-slate-800/45">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-white">Father</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="radio"
                      name="primaryContact"
                      checked={primaryRelation === 'father'}
                      onChange={() => setPrimaryRelation('father')}
                      className="accent-[#4F46E5]"
                    />
                    Primary contact for alerts
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    placeholder="Father's full name"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="tel"
                    maxLength={10}
                    value={fatherPhone}
                    onChange={(e) => setFatherPhone(normalizeIndianPhone(e.target.value))}
                    placeholder="10-digit Indian phone"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="email"
                    value={fatherEmail}
                    onChange={(e) => setFatherEmail(e.target.value)}
                    placeholder="Email (optional)"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={fatherOccupation}
                    onChange={(e) => setFatherOccupation(e.target.value)}
                    placeholder="Occupation"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                {fatherExisting && (
                  <label className="flex items-start gap-2 rounded-xl bg-amber-500/12 p-3 text-xs text-amber-800 dark:text-amber-200">
                    <Users className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="flex-1">
                      Phone matches existing parent <strong>{fatherExisting.name}</strong>. Link to existing parent (sibling sharing)?
                    </span>
                    <input
                      type="checkbox"
                      checked={linkFatherExisting}
                      onChange={(e) => setLinkFatherExisting(e.target.checked)}
                      className="mt-0.5 accent-[#4F46E5]"
                    />
                  </label>
                )}
              </div>

              {/* Mother */}
              <div className="space-y-3 rounded-2xl bg-slate-100/70 p-4 dark:bg-slate-800/45">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-white">Mother</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="radio"
                      name="primaryContact"
                      checked={primaryRelation === 'mother'}
                      onChange={() => setPrimaryRelation('mother')}
                      className="accent-[#4F46E5]"
                    />
                    Primary contact for alerts
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    placeholder="Mother's full name"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="tel"
                    maxLength={10}
                    value={motherPhone}
                    onChange={(e) => setMotherPhone(normalizeIndianPhone(e.target.value))}
                    placeholder="10-digit phone"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="email"
                    value={motherEmail}
                    onChange={(e) => setMotherEmail(e.target.value)}
                    placeholder="Email (optional)"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                {motherExisting && (
                  <label className="flex items-start gap-2 rounded-xl bg-amber-500/12 p-3 text-xs text-amber-800 dark:text-amber-200">
                    <Users className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="flex-1">
                      Phone matches existing parent <strong>{motherExisting.name}</strong>. Link to existing parent (sibling sharing)?
                    </span>
                    <input
                      type="checkbox"
                      checked={linkMotherExisting}
                      onChange={(e) => setLinkMotherExisting(e.target.checked)}
                      className="mt-0.5 accent-[#4F46E5]"
                    />
                  </label>
                )}
              </div>

              {/* Local Guardian (Optional) */}
              <div className="space-y-3 rounded-2xl bg-slate-100/70 p-4 dark:bg-slate-800/45">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-white">
                    Local Guardian (Optional)
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="radio"
                      name="primaryContact"
                      checked={primaryRelation === 'guardian'}
                      onChange={() => setPrimaryRelation('guardian')}
                      className="accent-[#4F46E5]"
                    />
                    Primary
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Guardian name"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="tel"
                    maxLength={10}
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(normalizeIndianPhone(e.target.value))}
                    placeholder="10-digit phone"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={guardianRelation}
                    onChange={(e) => setGuardianRelation(e.target.value)}
                    placeholder="Relation (e.g. Uncle)"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                {guardianExisting && (
                  <label className="flex items-start gap-2 rounded-xl bg-amber-500/12 p-3 text-xs text-amber-800 dark:text-amber-200">
                    <Users className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="flex-1">
                      Matches existing contact <strong>{guardianExisting.name}</strong>. Link instead of duplicating?
                    </span>
                    <input
                      type="checkbox"
                      checked={linkGuardianExisting}
                      onChange={(e) => setLinkGuardianExisting(e.target.checked)}
                      className="mt-0.5 accent-[#4F46E5]"
                    />
                  </label>
                )}
              </div>

              {/* Channel & Language */}
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Preferred Alert Channel
                  </label>
                  <select
                    value={preferredChannel}
                    onChange={(e) => setPreferredChannel(e.target.value as AlertChannel)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="sms">SMS</option>
                    <option value="email">Email</option>
                    <option value="push">Push Notification</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Preferred Language
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as AlertLanguage)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi (हिन्दी)</option>
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={parentConsent}
                  onChange={(e) => setParentConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#4F46E5]"
                />
                <span>
                  I confirm parent/guardian consent to receive attendance confirmations, absence notices, and low-attendance alerts (&lt;75%) on the selected channel.
                </span>
              </label>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" />
                <span>Parent contact records are shared safely across siblings when matching 10-digit phone numbers are detected.</span>
              </div>
            </form>
          )}

          {step === 'enroll' && !consentAccepted && (
            <DpdpConsentGate
              userUid={user.uid}
              onAccepted={() => setConsentAccepted(true)}
            />
          )}

          {step === 'enroll' && consentAccepted && (
            <div className="space-y-4">
              <div className="relative overflow-hidden rounded-3xl bg-[#0F172A]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="aspect-[4/3] w-full -scale-x-100 object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className={`h-[66%] w-[44%] rounded-[50%] border-2 transition-colors duration-200 ${
                      faceReady
                        ? 'border-[#10B981] shadow-[0_0_0_9999px_rgba(15,23,42,0.42)]'
                        : 'border-white/70 shadow-[0_0_0_9999px_rgba(15,23,42,0.52)]'
                    }`}
                  />
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 text-center">
                  <p className="text-sm font-medium text-white">
                    {samples.length < 5
                      ? `Pose ${samples.length + 1}: ${POSE_PROMPTS[samples.length]}`
                      : 'All 5 face samples captured'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-200">
                    {qualityHint} · {engineMode === 'mediapipe' ? 'Landmark tracking' : 'Optical guide'}
                  </p>
                </div>

                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0F172A]/95 p-6 text-center text-white">
                    <Camera className="mb-3 h-8 w-8 text-amber-400" />
                    <p className="text-sm font-medium">{cameraError}</p>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="mt-4 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Retry Camera
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-5 gap-2">
                {[0, 1, 2, 3, 4].map((idx) => {
                  const thumb = sampleThumbs[idx];
                  return (
                    <div
                      key={idx}
                      className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl border ${
                        thumb
                          ? 'border-[#10B981]'
                          : 'border-dashed border-slate-300 bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/50'
                      }`}
                    >
                      {thumb ? (
                        <>
                          <img src={thumb} alt={`Sample ${idx + 1}`} className="h-full w-full -scale-x-100 object-cover" />
                          <CheckCircle2 className="absolute right-1 bottom-1 h-4 w-4 rounded-full bg-white text-[#10B981]" />
                        </>
                      ) : (
                        <span className="font-mono text-xs text-slate-400">{idx + 1}</span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={captureSample}
                  disabled={!cameraReady || samples.length >= 5}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#4F46E5] px-4 text-sm font-semibold text-white transition hover:bg-[#4338CA] active:scale-[0.98] disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  <span>{samples.length >= 5 ? '5/5 Captured' : `Capture Sample (${samples.length}/5)`}</span>
                </button>
                {samples.length > 0 && (
                  <button
                    type="button"
                    onClick={handleResetSamples}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-slate-100 px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200/70 px-6 py-4 dark:border-slate-800">
          {step === 'details' && (
            <>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                ID: <span className="font-mono">STU-{new Date().getFullYear()}-XXXX</span>
              </span>
              <button
                type="submit"
                form="student-reg-form"
                className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#0F172A] px-5 text-sm font-semibold text-white dark:bg-[#4F46E5]"
              >
                <span>Next: Parent / Guardian</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
          {step === 'parents' && (
            <>
              <button
                type="button"
                onClick={() => setStep('details')}
                className="min-h-[46px] rounded-2xl px-4 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Back
              </button>
              <button
                type="submit"
                form="parent-reg-form"
                className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#0F172A] px-5 text-sm font-semibold text-white dark:bg-[#4F46E5]"
              >
                <span>Next: Enroll Face</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
          {step === 'enroll' && (
            <>
              <button
                type="button"
                onClick={() => setStep('parents')}
                className="min-h-[46px] rounded-2xl px-4 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleFinish}
                disabled={samples.length < 3 || saving}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#10B981] px-5 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                <span>{saving ? 'Encrypting & Saving...' : 'Complete Enrollment'}</span>
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
