import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  downloadJsonFile,
  loadConsents,
  loadNotifPrefs,
  saveConsent,
  saveNotifPrefs,
  withdrawConsentAndPurgeBiometrics,
} from '../lib/enterpriseService';
import type {
  AttendanceLogRecord,
  NotificationPreferences,
  UserProfile,
} from '../types';

interface DpdpConsentGateProps {
  userUid: string;
  onAccepted: (params: { isMinor: boolean; guardianName?: string }) => void;
}

export function DpdpConsentGate({ userUid, onAccepted }: DpdpConsentGateProps) {
  const [checkedData, setCheckedData] = useState(false);
  const [isMinor, setIsMinor] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);

  const canAccept = checkedData && (!isMinor || (guardianName.trim().length >= 2 && guardianConsent));

  const handleConfirm = () => {
    if (!canAccept) return;
    saveConsent({
      userUid,
      type: 'biometric_face',
      isMinor,
      guardianName: isMinor ? guardianName.trim() : undefined,
    });
    if (isMinor) {
      saveConsent({
        userUid,
        type: 'minor_guardian',
        isMinor: true,
        guardianName: guardianName.trim(),
      });
    }
    onAccepted({ isMinor, guardianName: isMinor ? guardianName.trim() : undefined });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#4F46E5]/8 p-4 dark:bg-[#4F46E5]/15">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#4F46E5] dark:text-indigo-300" />
          <div>
            <h4 className="font-display text-sm font-semibold text-[#0F172A] dark:text-white">
              Face Data Consent Notice (DPDP Act 2023)
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Before enrolling your face, please review how SmartAttend processes your biometric data under India’s Digital Personal Data Protection Act, 2023.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-2.5 text-xs sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 p-3.5 dark:border-slate-800">
          <p className="font-semibold text-[#0F172A] dark:text-white">What is collected</p>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Encrypted numerical face embeddings only. Raw live camera frames are deleted immediately in memory after matching.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 p-3.5 dark:border-slate-800">
          <p className="font-semibold text-[#0F172A] dark:text-white">Why it is used</p>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Solely to verify your identity during college attendance check-ins and prevent proxy marking.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 p-3.5 dark:border-slate-800">
          <p className="font-semibold text-[#0F172A] dark:text-white">Retention & auto-delete</p>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Kept only while you are enrolled and automatically purged after the admin retention period post-graduation.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 p-3.5 dark:border-slate-800">
          <p className="font-semibold text-[#0F172A] dark:text-white">Access & right to withdraw</p>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Accessible only to authorized college admins. Withdraw anytime and delete embeddings in Profile → Privacy.
          </p>
        </div>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
        <input
          type="checkbox"
          checked={checkedData}
          onChange={(e) => setCheckedData(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#4F46E5]"
        />
        <span>
          I consent to SmartAttend generating and storing encrypted face embeddings for college attendance verification (Version DPDP-2023-v1.0).
        </span>
      </label>

      <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          checked={isMinor}
          onChange={(e) => setIsMinor(e.target.checked)}
          className="h-4 w-4 accent-[#4F46E5]"
        />
        <span>Student is under 18 years old (requires verifiable parent/guardian consent)</span>
      </label>

      {isMinor && (
        <div className="space-y-2.5 rounded-2xl bg-amber-500/10 p-3.5 dark:bg-amber-500/15">
          <input
            type="text"
            value={guardianName}
            onChange={(e) => setGuardianName(e.target.value)}
            placeholder="Parent / Legal Guardian full name"
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <label className="flex cursor-pointer items-start gap-2 text-xs text-amber-900 dark:text-amber-100">
            <input
              type="checkbox"
              checked={guardianConsent}
              onChange={(e) => setGuardianConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#4F46E5]"
            />
            <span>As parent/legal guardian, I give verifiable consent for biometric attendance enrollment.</span>
          </label>
        </div>
      )}

      <button
        type="button"
        disabled={!canAccept}
        onClick={handleConfirm}
        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#4F46E5] px-5 text-sm font-semibold text-white transition hover:bg-[#4338CA] disabled:opacity-45"
      >
        <CheckCircle2 className="h-4 w-4" />
        <span>Accept DPDP Consent & Start Camera</span>
      </button>
    </div>
  );
}

interface PrivacyCenterCardProps {
  user: UserProfile;
  userEmail: string;
  logs: AttendanceLogRecord[];
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function PrivacyCenterCard({ user, userEmail, logs, onToast }: PrivacyCenterCardProps) {
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>(() => loadNotifPrefs());
  const consents = loadConsents(user.uid);
  const activeConsent = consents.find((c) => c.type === 'biometric_face' && !c.withdrawnAtIso);

  const handleWithdraw = async () => {
    setBusy(true);
    try {
      await withdrawConsentAndPurgeBiometrics(user.uid, user.displayName);
      setConfirmWithdraw(false);
      onToast('success', 'Consent withdrawn', 'Encrypted biometric face embeddings have been deleted.');
    } catch (err) {
      onToast('error', 'Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    downloadJsonFile(
      {
        exportedAt: new Date().toISOString(),
        framework: 'DPDP Act 2023 Data Portability Export',
        profile: {
          uid: user.uid,
          displayName: user.displayName,
          email: userEmail,
          studentId: user.studentId,
          rollNo: user.rollNo,
          course: user.course,
          department: user.department,
          year: user.year,
          section: user.section,
          faceEnrolled: user.faceEnrolled,
        },
        consents,
        attendanceLogs: logs.map((l) => ({
          date: l.date,
          time: l.timeLabel,
          courseCode: l.courseCode,
          status: l.status,
          method: l.verificationMethod,
          distanceMeters: l.distanceMeters,
        })),
      },
      `SmartAttend-MyData-${user.studentId || user.uid.slice(0, 6)}.json`,
    );
    onToast('success', 'Personal data exported', 'Downloaded DPDP Act 2023 JSON archive.');
  };

  const togglePref = <K extends keyof NotificationPreferences>(
    key: K,
    val: NotificationPreferences[K],
  ) => {
    const next = { ...prefs, [key]: val };
    setPrefs(next);
    saveNotifPrefs(next);
  };

  return (
    <div className="space-y-5">
      <div className="surface-card rounded-3xl p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#4F46E5]" />
            <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
              Privacy & Biometric Data (DPDP 2023)
            </h3>
          </div>
          <span
            className={`text-xs font-semibold ${
              activeConsent ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {activeConsent ? 'Consent active' : 'No active consent'}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {activeConsent
            ? `Accepted ${activeConsent.version} on ${new Date(activeConsent.acceptedAtIso).toLocaleDateString()}. Raw images are never retained — only encrypted embeddings.`
            : 'Enroll your face to grant biometric processing consent or export your existing attendance records.'}
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-100 px-4 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-200 dark:bg-slate-800 dark:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export My Data (JSON)
          </button>

          {user.faceEnrolled && !confirmWithdraw && (
            <button
              type="button"
              onClick={() => setConfirmWithdraw(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-rose-500/10 px-4 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Withdraw Consent & Delete Biometrics
            </button>
          )}
        </div>

        {confirmWithdraw && (
          <div className="mt-3 space-y-2 rounded-2xl bg-rose-500/10 p-3.5 text-xs text-rose-800 dark:text-rose-200">
            <p className="flex items-start gap-2 font-medium">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              This permanently removes your encrypted face embeddings. You will need to re-enroll to scan in.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleWithdraw}
                className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-700"
              >
                {busy ? 'Deleting...' : 'Confirm Deletion'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmWithdraw(false)}
                className="rounded-xl px-3 py-2 font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Notification Channels & Quiet Hours */}
      <div className="surface-card rounded-3xl p-6">
        <h3 className="mb-3 font-display text-base font-semibold text-[#0F172A] dark:text-white">
          Notification Channels & Quiet Hours
        </h3>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          {(
            [
              ['pushEnabled', 'Push Alerts'],
              ['whatsappEnabled', 'WhatsApp'],
              ['smsEnabled', 'SMS'],
              ['emailEnabled', 'Email'],
              ['reminder10m', '10m Class Reminder'],
              ['weeklySummary', 'Weekly Summary'],
            ] as Array<[keyof NotificationPreferences, string]>
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-100/75 px-3 py-2.5 text-[#0F172A] dark:bg-slate-800/60 dark:text-slate-200"
            >
              <input
                type="checkbox"
                checked={Boolean(prefs[key])}
                onChange={(e) => togglePref(key, e.target.checked)}
                className="accent-[#4F46E5]"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="mb-1 block text-slate-500 dark:text-slate-400">Quiet Hours Start</label>
            <input
              type="time"
              value={prefs.quietHoursStart}
              onChange={(e) => togglePref('quietHoursStart', e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-500 dark:text-slate-400">Quiet Hours End</label>
            <input
              type="time"
              value={prefs.quietHoursEnd}
              onChange={(e) => togglePref('quietHoursEnd', e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
