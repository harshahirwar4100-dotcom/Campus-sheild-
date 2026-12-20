import { useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Loader2, Lock, MapPin, ScanFace, Sun, Moon } from 'lucide-react';
import { LogoMark } from './Logo';

interface AuthScreenProps {
  onSignIn: () => Promise<void>;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export function AuthScreen({ onSignIn, darkMode, onToggleTheme }: AuthScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      await onSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7FB] text-[#0F172A] dark:bg-[#0B1120] dark:text-[#F1F5F9]">
      <div className="mx-auto grid min-h-screen max-w-7xl items-stretch lg:grid-cols-12">
        {/* Visual campus architectural showcase */}
        <div className="relative hidden overflow-hidden lg:col-span-7 lg:flex lg:flex-col lg:justify-between">
          <img
            src="/src/assets/images/campus_login_hero_1797714697457.jpg"
            alt="Modern university glass atrium campus"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/95 via-[#0F172A]/60 to-[#0F172A]/40" />

          <div className="relative z-10 flex items-center gap-3 p-10">
            <LogoMark size={40} />
            <span className="font-display text-xl font-semibold tracking-tight text-white">
              CampusShield
            </span>
          </div>

          <div className="relative z-10 max-w-xl p-10 pb-12">
            <h2 className="font-display text-3xl leading-tight font-semibold tracking-tight text-white text-balance xl:text-4xl">
              Verified college attendance, built for speed and trust.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-200">
              Live face-liveness check-ins, campus geofence verification, encrypted biometric profiles, and instant Excel or PDF reports for faculty.
            </p>

            <div className="mt-8 grid grid-cols-3 gap-6 border-t border-white/15 pt-6 text-sm text-slate-200">
              <div className="flex flex-col gap-1.5">
                <ScanFace className="h-5 w-5 text-[#10B981]" />
                <span className="font-medium text-white">Liveness Check</span>
                <span className="text-xs text-slate-300">Blink or head-turn</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <MapPin className="h-5 w-5 text-[#818CF8]" />
                <span className="font-medium text-white">GPS Geofence</span>
                <span className="text-xs text-slate-300">On-campus radius</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <Lock className="h-5 w-5 text-[#F59E0B]" />
                <span className="font-medium text-white">Encrypted Vault</span>
                <span className="text-xs text-slate-300">AES-256 biometrics</span>
              </div>
            </div>
          </div>
        </div>

        {/* Sign-in panel */}
        <div className="relative flex flex-col justify-between px-6 py-8 sm:px-10 lg:col-span-5 lg:px-14">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 lg:hidden">
              <LogoMark size={36} />
              <span className="font-display text-lg font-semibold tracking-tight text-[#0F172A] dark:text-white">
                CampusShield
              </span>
            </div>
            <div className="hidden lg:block" />
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex h-11 w-11 items-center justify-center rounded-2xl text-slate-600 transition hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto my-auto w-full max-w-sm py-10"
          >
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl dark:text-white">
              Sign in to CampusShield
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Use your verified Google account to access your student dashboard, live face check-in, or faculty console.
            </p>

            {/* Mobile compact feature preview */}
            <div className="mt-6 space-y-2.5 border-y border-slate-200/80 py-4 text-sm text-slate-600 lg:hidden dark:border-slate-800 dark:text-slate-300">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                <span>Duplicate-blocked face + liveness attendance</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                <span>Live GPS campus geofence verification</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                <span>75% shortage alerts and Excel/PDF exports</span>
              </div>
            </div>

            {error && (
              <div className="mt-5 rounded-2xl bg-rose-500/10 p-3.5 text-sm text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleLogin}
              disabled={loading}
              className="mt-7 flex min-h-[52px] w-full items-center justify-center gap-3 rounded-2xl bg-[#0F172A] px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-slate-900/15 transition hover:bg-[#1E293B] active:scale-[0.98] disabled:opacity-60 dark:bg-[#4F46E5] dark:shadow-indigo-950/50 dark:hover:bg-[#4338CA]"
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5.04c1.68 0 3.19.58 4.38 1.72l3.27-3.27C17.68 1.65 15.08.5 12 .5 7.42.5 3.48 3.13 1.56 6.96l3.82 2.97C6.28 7.05 8.9 5.04 12 5.04z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.45c-.28 1.48-1.12 2.74-2.38 3.58l3.7 2.87c2.16-1.99 3.72-4.93 3.72-8.69z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.38 14.07c-.24-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29L1.56 6.52C.57 8.49 0 10.71 0 13.07c0 2.36.57 4.58 1.56 6.55l3.82-2.97c0 0 0-2.58 0-2.58z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23.5c3.24 0 5.95-1.07 7.93-2.91l-3.7-2.87c-1.07.72-2.44 1.15-4.23 1.15-3.1 0-5.72-2.01-6.62-4.89L1.56 16.95C3.48 20.87 7.42 23.5 12 23.5z"
                  />
                </svg>
              )}
              <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
            </button>

            <p className="mt-5 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Verified emails only · Roles are enforced server-side. New students complete face enrollment after sign-in.
            </p>
          </motion.div>

          <div className="text-center text-xs text-slate-400 dark:text-slate-500">
            CampusShield · Institutional Attendance Platform
          </div>
        </div>
      </div>
    </div>
  );
}
