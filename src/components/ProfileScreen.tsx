import { useEffect, useState } from 'react';
import {
  Camera,
  ClipboardCheck,
  Globe,
  Lock,
  LogOut,
  Moon,
  Palette,
  Shield,
  Sun,
  UserCheck,
} from 'lucide-react';
import { loadDecryptedPhone } from '../lib/attendanceService';
import { useLanguage } from '../lib/i18n';
import { DigitalIdCard } from './DigitalIdCard';
import { PrivacyCenterCard } from './DpdpConsentPanel';
import type { AttendanceLogRecord, UserProfile, UserRole } from '../types';

interface ProfileScreenProps {
  user: UserProfile;
  userEmail: string;
  logs?: AttendanceLogRecord[];
  darkMode: boolean;
  onToggleTheme: () => void;
  onOpenEnrollment: () => void;
  onSignOut: () => void;
  workspaceRole: UserRole;
  onChangeWorkspaceRole?: (role: UserRole) => void;
  onOpenBrandKit?: () => void;
  onOpenChecklist?: () => void;
  onToast?: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function ProfileScreen({
  user,
  userEmail,
  logs = [],
  darkMode,
  onToggleTheme,
  onOpenEnrollment,
  onSignOut,
  workspaceRole,
  onChangeWorkspaceRole,
  onOpenBrandKit,
  onOpenChecklist,
  onToast = () => {},
}: ProfileScreenProps) {
  const { lang, setLang, t } = useLanguage();
  const [phone, setPhone] = useState('');

  useEffect(() => {
    loadDecryptedPhone(user.uid).then(setPhone);
  }, [user.uid]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Animated 3D Flip Digital ID Card */}
      <DigitalIdCard user={user} userEmail={userEmail} />

      {/* Identity summary */}
      <div className="surface-card flex flex-col items-center gap-5 rounded-3xl p-6 text-center sm:flex-row sm:text-left">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold text-[#0F172A] dark:text-white">
            {user.displayName}
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
            {user.studentId ? ` · ${user.studentId}` : ''}
            {user.rollNo ? ` · Roll ${user.rollNo}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenEnrollment}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#4F46E5] px-4 text-xs font-semibold text-white transition hover:bg-[#4338CA]"
        >
          <Camera className="h-4 w-4" />
          <span>{user.faceEnrolled ? 'Update Profile' : 'Enroll Face'}</span>
        </button>
      </div>

      {/* Private encrypted data */}
      <div className="surface-card rounded-3xl p-6">
        <div className="mb-3 flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#4F46E5]" />
          <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
            Encrypted Personal Details
          </h3>
        </div>
        <div className="divide-y divide-slate-200/70 text-sm dark:divide-slate-800">
          <div className="flex items-center justify-between gap-4 py-3">
            <span className="text-slate-500 dark:text-slate-400">Email</span>
            <span className="truncate font-medium text-[#0F172A] dark:text-white">{userEmail}</span>
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <span className="text-slate-500 dark:text-slate-400">Phone</span>
            <span className="font-mono text-xs text-[#0F172A] tabular-nums dark:text-white">
              {phone || 'Not added yet'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <span className="text-slate-500 dark:text-slate-400">Biometric Vault</span>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                user.faceEnrolled
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              {user.faceEnrolled ? `${user.enrollmentCount} samples (AES-256)` : 'Not enrolled'}
            </span>
          </div>
        </div>
      </div>

      {/* DPDP Privacy Center & Notification Channels / Quiet Hours */}
      <PrivacyCenterCard user={user} userEmail={userEmail} logs={logs} onToast={onToast} />

      {/* Admin workspace view switch */}
      {user.role === 'admin' && onChangeWorkspaceRole && (
        <div className="surface-card rounded-3xl p-6">
          <div className="mb-3 flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#F59E0B]" />
            <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
              Workspace Perspective
            </h3>
          </div>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Preview the app layout as Student, Parent, Teacher, or Admin. Database permissions remain tied to your verified Admin account.
          </p>
          <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
            {(['student', 'parent', 'teacher', 'admin'] as UserRole[]).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => onChangeWorkspaceRole(role)}
                className={`min-h-[38px] rounded-lg text-xs font-semibold capitalize transition ${
                  workspaceRole === role
                    ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Language, QA Checklist, Brand Kit, Theme, Sign Out */}
      <div className="surface-card divide-y divide-slate-200/70 rounded-3xl px-6 dark:divide-slate-800">
        <div className="flex min-h-[60px] items-center justify-between text-sm font-medium text-[#0F172A] dark:text-white">
          <span className="flex items-center gap-3">
            <Globe className="h-5 w-5 text-[#4F46E5]" />
            <span>{t('language')}</span>
          </span>
          <div className="flex gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                lang === 'en' ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('hi')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                lang === 'hi' ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              हिन्दी
            </button>
          </div>
        </div>

        {onOpenChecklist && (
          <button
            type="button"
            onClick={onOpenChecklist}
            className="flex min-h-[60px] w-full items-center justify-between text-sm font-medium text-[#0F172A] transition hover:opacity-80 dark:text-white"
          >
            <span className="flex items-center gap-3">
              <ClipboardCheck className="h-5 w-5 text-[#10B981]" />
              <span>{t('testChecklist')}</span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">9 QA scenarios</span>
          </button>
        )}

        {onOpenBrandKit && (
          <button
            type="button"
            onClick={onOpenBrandKit}
            className="flex min-h-[60px] w-full items-center justify-between text-sm font-medium text-[#0F172A] transition hover:opacity-80 dark:text-white"
          >
            <span className="flex items-center gap-3">
              <Palette className="h-5 w-5 text-[#4F46E5] dark:text-indigo-400" />
              <span>SmartAttend Brand & SQL Kit</span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              SVGs · Tokens · Schema
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex min-h-[60px] w-full items-center justify-between text-sm font-medium text-[#0F172A] transition hover:opacity-80 dark:text-white"
        >
          <span className="flex items-center gap-3">
            {darkMode ? <Sun className="h-5 w-5 text-[#F59E0B]" /> : <Moon className="h-5 w-5 text-[#4F46E5]" />}
            <span>{darkMode ? t('lightMode') : t('darkMode')}</span>
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {darkMode ? 'Switch to light' : 'Switch to dark'}
          </span>
        </button>

        <button
          type="button"
          onClick={onSignOut}
          className="flex min-h-[60px] w-full items-center gap-3 text-sm font-semibold text-rose-600 transition hover:opacity-80 dark:text-rose-400"
        >
          <LogOut className="h-5 w-5" />
          <span>{t('signOut')}</span>
        </button>
      </div>
    </div>
  );
}
