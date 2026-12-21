import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  KeyRound,
  Loader2,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import { LogoMark } from '../Logo';
import { PWAInstallButton } from '../PWAInstallButton';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  DEMO_ACCOUNTS,
  recordLoginFailure,
  type DemoAccount,
} from '../../lib/portalAuth';
import { getOrCreateDeviceId } from '../../lib/deviceService';

interface StudentLoginProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onDemoLogin: (account: DemoAccount, deviceId: string) => void;
  onGoogleLogin: () => Promise<void>;
  onGoToStaffPortal: () => void;
}

export function StudentLogin({
  darkMode,
  onToggleTheme,
  onDemoLogin,
  onGoogleLogin,
  onGoToStaffPortal,
}: StudentLoginProps) {
  const [studentId, setStudentId] = useState('STU-2026-0001');
  const [password, setPassword] = useState('password123');
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState('');
  const [matchedAccount, setMatchedAccount] = useState<DemoAccount | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const key = `student:${studentId.trim().toUpperCase()}`;
    const limit = checkLoginRateLimit(key);
    if (!limit.allowed) {
      setError(`Too many attempts. Locked for ${limit.waitSec}s.`);
      return;
    }
    const acct = DEMO_ACCOUNTS.find(
      (a) =>
        a.portal === 'student' &&
        a.loginId.toUpperCase() === studentId.trim().toUpperCase() &&
        a.password === password,
    );
    if (!acct) {
      const res = recordLoginFailure(key);
      setError(
        res.locked
          ? `Account locked for ${res.waitSec}s due to repeated failures.`
          : `Invalid Student ID or password (${res.attemptsLeft} attempts left).`,
      );
      return;
    }
    setMatchedAccount(acct);
    setOtpStep(true);
    setOtp('');
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedAccount) return;
    setError('');
    if (otp.trim() !== matchedAccount.demoOtp && otp.trim() !== '123456') {
      const res = recordLoginFailure(`student:${matchedAccount.loginId}`);
      setError(`Invalid OTP. Demo code: ${matchedAccount.demoOtp} (${res.attemptsLeft} left).`);
      return;
    }
    clearLoginFailures(`student:${matchedAccount.loginId}`);
    const deviceId = getOrCreateDeviceId();
    onDemoLogin(matchedAccount, deviceId);
  };

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      await onGoogleLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-gradient-to-br from-[#F6F7FB] via-indigo-50/40 to-emerald-50/30 px-5 py-6 text-[#0F172A] dark:from-[#0B1120] dark:via-[#0F172A] dark:to-[#0B1120] dark:text-white">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <div className="flex items-center gap-2.5">
          <LogoMark size={34} />
          <div>
            <p className="font-display text-base font-semibold leading-none">SmartAttend</p>
            <p className="text-[11px] font-medium text-[#4F46E5] dark:text-indigo-400">
              Student App
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="surface-card mx-auto my-6 w-full max-w-md rounded-3xl p-6 sm:p-8"
      >
        <div className="mb-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#4F46E5]/10 px-3 py-1 text-[11px] font-semibold text-[#4F46E5] dark:text-indigo-300">
            <Smartphone className="h-3.5 w-3.5" />
            Mobile-first · 1 Device Bound
          </span>
          <h1 className="mt-3 font-display text-2xl font-semibold">
            {otpStep ? 'Verify student OTP' : 'Student sign in'}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {otpStep
              ? `Enter the 6-digit OTP sent to your registered phone (demo: ${matchedAccount?.demoOtp}).`
              : 'Use your auto-generated Student ID and password. Attendance scans are bound to this phone.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl bg-rose-500/10 p-3 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {!otpStep ? (
          <form onSubmit={handleCredentials} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Student ID
              </label>
              <input
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="STU-2026-0001"
                required
                className="min-h-[48px] w-full rounded-2xl border border-slate-200 bg-white px-4 font-mono text-sm outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="min-h-[48px] w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <button
              type="submit"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#4F46E5] text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-[#4338CA] active:scale-[0.99]"
            >
              Send OTP & Continue
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="relative py-1 text-center text-[11px] text-slate-400">
              <span className="bg-white px-2 dark:bg-slate-900">or college Google account</span>
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Continue with Google (Live Firestore)
            </button>

            <div className="rounded-2xl bg-slate-100/80 p-3 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
              <p className="font-semibold text-[#0F172A] dark:text-white">Demo Student Credentials</p>
              <p className="mt-1 font-mono">
                ID: STU-2026-0001 · PW: password123 · OTP: 482910
              </p>
              <p className="mt-0.5 text-slate-500">
                Try STU-2026-0001 (68% low) or STU-2026-0002 (92% healthy).
              </p>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                6-Digit OTP
              </label>
              <div className="relative">
                <KeyRound className="absolute top-3.5 left-4 h-4 w-4 text-slate-400" />
                <input
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  maxLength={6}
                  placeholder={matchedAccount?.demoOtp}
                  required
                  className="min-h-[48px] w-full rounded-2xl border border-slate-200 bg-white pl-11 pr-4 font-mono text-base tracking-[0.25em] outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>
            <button
              type="submit"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#10B981] text-sm font-semibold text-white transition hover:bg-emerald-600"
            >
              <ShieldCheck className="h-4 w-4" />
              Verify & Enter Student App
            </button>
            <button
              type="button"
              onClick={() => setOtpStep(false)}
              className="w-full text-center text-xs font-medium text-slate-500 hover:text-[#4F46E5]"
            >
              Change Student ID
            </button>
          </form>
        )}
      </motion.div>

      <div className="mx-auto flex w-full max-w-md items-center justify-between text-xs text-slate-500">
        <span>Protected by DPDP Act 2023</span>
        <button
          type="button"
          onClick={onGoToStaffPortal}
          className="font-semibold text-[#4F46E5] hover:underline dark:text-indigo-400"
        >
          Faculty / Admin Portal →
        </button>
      </div>
    </div>
  );
}
