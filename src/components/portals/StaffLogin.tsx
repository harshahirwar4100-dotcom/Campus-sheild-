import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { LogoMark } from '../Logo';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  DEMO_ACCOUNTS,
  recordLoginFailure,
  type DemoAccount,
} from '../../lib/portalAuth';
import { getOrCreateDeviceId } from '../../lib/deviceService';

interface StaffLoginProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onDemoLogin: (account: DemoAccount, deviceId: string) => void;
  onGoogleLogin: () => Promise<void>;
  onGoToStudentPortal: () => void;
}

export function StaffLogin({
  darkMode,
  onToggleTheme,
  onDemoLogin,
  onGoogleLogin,
  onGoToStudentPortal,
}: StaffLoginProps) {
  const [email, setEmail] = useState('admin@smartattend.edu');
  const [password, setPassword] = useState('password123');
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState('');
  const [matchedAccount, setMatchedAccount] = useState<DemoAccount | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const key = `staff:${email.trim().toLowerCase()}`;
    const limit = checkLoginRateLimit(key);
    if (!limit.allowed) {
      setError(`Rate limit exceeded. Try again in ${limit.waitSec}s.`);
      return;
    }
    const acct = DEMO_ACCOUNTS.find(
      (a) =>
        a.portal === 'staff' &&
        a.email.toLowerCase() === email.trim().toLowerCase() &&
        a.password === password,
    );
    if (!acct) {
      const res = recordLoginFailure(key);
      setError(
        res.locked
          ? `Locked for ${res.waitSec}s after 5 failed attempts.`
          : `Invalid faculty/admin credentials (${res.attemptsLeft} attempts left).`,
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
      const res = recordLoginFailure(`staff:${matchedAccount.email}`);
      setError(`Invalid 2FA OTP. Demo code: ${matchedAccount.demoOtp} (${res.attemptsLeft} left).`);
      return;
    }
    clearLoginFailures(`staff:${matchedAccount.email}`);
    onDemoLogin(matchedAccount, getOrCreateDeviceId());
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
    <div className="grid min-h-screen bg-[#0F172A] text-white lg:grid-cols-12">
      {/* Left Institutional Brand Showcase */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0F172A] p-12 lg:col-span-7 lg:flex">
        <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-[#4F46E5]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-[#10B981]/15 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <LogoMark size={40} />
          <div>
            <p className="font-display text-xl font-semibold tracking-tight">SmartAttend</p>
            <p className="text-xs font-medium text-indigo-300">Faculty & Administration Console</p>
          </div>
        </div>

        <div className="relative max-w-xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-200">
            <Lock className="h-3.5 w-3.5" />
            URL: /staff · 2FA OTP Required · 15-min Timeout
          </span>
          <h1 className="mt-5 font-display text-4xl font-semibold leading-tight tracking-tight">
            Command center for live attendance, risk alerts & parent messaging.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Teachers manage their assigned classes with masked phone numbers. Administrators oversee all departments, geofence maps, full audit logs, SMS/WhatsApp templates, and backup compliance.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-4 border-t border-white/10 pt-6 text-xs text-slate-300">
            <div>
              <p className="font-display text-lg font-semibold text-white">Real-time</p>
              <p className="mt-0.5">Live class roll & QR</p>
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-[#10B981]">EN / HI</p>
              <p className="mt-0.5">WhatsApp & MSG91 SMS</p>
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-[#F59E0B]">RLS + Audit</p>
              <p className="mt-0.5">Tamper-proof edits</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToStudentPortal}
          className="relative inline-flex w-fit items-center gap-2 text-xs font-medium text-slate-300 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Student Mobile App (/)
        </button>
      </div>

      {/* Right Login Card */}
      <div className="flex flex-col justify-between bg-[#F6F7FB] px-6 py-8 text-[#0F172A] sm:px-10 lg:col-span-5 dark:bg-[#0B1120] dark:text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 lg:hidden">
            <LogoMark size={30} />
            <span className="font-display text-base font-semibold">SmartAttend /staff</span>
          </div>
          <div className="hidden lg:block" />
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto my-auto w-full max-w-sm py-8"
        >
          <h2 className="font-display text-2xl font-semibold">
            {otpStep ? 'Two-Factor OTP' : 'Staff Console Login'}
          </h2>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {otpStep
              ? `Enter 6-digit staff verification code (demo: ${matchedAccount?.demoOtp}).`
              : 'Authorized teachers and administrators only. Student accounts are blocked from /staff.'}
          </p>

          {error && (
            <div className="mt-4 rounded-2xl bg-rose-500/10 p-3 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {!otpStep ? (
            <form onSubmit={handleCredentials} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Official Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <button
                type="submit"
                className="min-h-[48px] w-full rounded-xl bg-[#0F172A] text-sm font-semibold text-white transition hover:bg-[#1E293B] dark:bg-[#4F46E5] dark:hover:bg-[#4338CA]"
              >
                Continue to 2FA OTP
              </button>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Google SSO (Live Admin/Faculty)
              </button>

              <div className="space-y-1.5 rounded-2xl bg-slate-200/60 p-3.5 text-[11px] dark:bg-slate-800/70">
                <p className="font-semibold">Quick Demo Staff Credentials (PW: password123)</p>
                <button
                  type="button"
                  onClick={() => { setEmail('admin@smartattend.edu'); setPassword('password123'); }}
                  className="block w-full text-left font-mono text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  Admin: admin@smartattend.edu · OTP: 998877
                </button>
                <button
                  type="button"
                  onClick={() => { setEmail('teacher1@smartattend.edu'); setPassword('password123'); }}
                  className="block w-full text-left font-mono text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  Teacher 1: teacher1@smartattend.edu · OTP: 112233
                </button>
                <button
                  type="button"
                  onClick={() => { setEmail('teacher2@smartattend.edu'); setPassword('password123'); }}
                  className="block w-full text-left font-mono text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  Teacher 2: teacher2@smartattend.edu · OTP: 445566
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">6-Digit 2FA Code</label>
                <div className="relative">
                  <KeyRound className="absolute top-3.5 left-4 h-4 w-4 text-slate-400" />
                  <input
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    maxLength={6}
                    placeholder={matchedAccount?.demoOtp}
                    required
                    className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 font-mono text-base tracking-[0.25em] outline-none focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#4F46E5] text-sm font-semibold text-white hover:bg-[#4338CA]"
              >
                <ShieldCheck className="h-4 w-4" />
                Verify & Open Staff Dashboard
              </button>
              <button
                type="button"
                onClick={() => setOtpStep(false)}
                className="w-full text-center text-xs text-slate-500 hover:text-[#4F46E5]"
              >
                Use a different staff account
              </button>
            </form>
          )}
        </motion.div>

        <div className="flex items-center justify-between text-xs text-slate-400 lg:justify-center">
          <button type="button" onClick={onGoToStudentPortal} className="lg:hidden font-semibold text-[#4F46E5]">
            ← Student App
          </button>
          <span>SmartAttend · Institutional Governance</span>
        </div>
      </div>
    </div>
  );
}
