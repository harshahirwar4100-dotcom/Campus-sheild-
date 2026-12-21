import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Clock3,
  FileText,
  Home,
  Moon,
  RefreshCw,
  ScanFace,
  Sun,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import { LogoMark } from '../Logo';
import { PWAInstallButton } from '../PWAInstallButton';
import { StudentHome } from '../StudentHome';
import { ScanScreen } from '../ScanScreen';
import { LeaveRequestsScreen } from '../LeaveRequestsScreen';
import { HistoryScreen } from '../HistoryScreen';
import { ProfileScreen } from '../ProfileScreen';
import { useLanguage } from '../../lib/i18n';
import type {
  AttendanceLogRecord,
  CampusSettingsRecord,
  CourseRecord,
  UserProfile,
} from '../../types';

export type StudentTab = 'home' | 'scan' | 'leave' | 'history' | 'profile';

interface StudentPortalShellProps {
  user: UserProfile;
  userEmail: string;
  courses: CourseRecord[];
  myLogs: AttendanceLogRecord[];
  todayLogs: AttendanceLogRecord[];
  campusSettings: CampusSettingsRecord;
  dataLoading: boolean;
  darkMode: boolean;
  unreadCount: number;
  isOnline: boolean;
  pendingOfflineCount: number;
  syncingOffline: boolean;
  activeTab: StudentTab;
  onChangeTab: (tab: StudentTab) => void;
  onToggleTheme: () => void;
  onOpenNotifications: () => void;
  onOpenEnrollment: () => void;
  onOpenChecklist: () => void;
  onSyncOffline: () => void;
  onOfflineQueued: () => void;
  onAttendanceMarked: (log: AttendanceLogRecord) => void;
  onSignOut: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function StudentPortalShell({
  user,
  userEmail,
  courses,
  myLogs,
  todayLogs,
  campusSettings,
  dataLoading,
  darkMode,
  unreadCount,
  isOnline,
  pendingOfflineCount,
  syncingOffline,
  activeTab,
  onChangeTab,
  onToggleTheme,
  onOpenNotifications,
  onOpenEnrollment,
  onOpenChecklist,
  onSyncOffline,
  onOfflineQueued,
  onAttendanceMarked,
  onSignOut,
  onToast,
}: StudentPortalShellProps) {
  const { t } = useLanguage();

  // Strictly 5 student-only bottom tabs (no Manage, no Parent Alerts, no Admin views)
  const tabs: Array<{ id: StudentTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: t('home'), icon: Home },
    { id: 'scan', label: t('scan'), icon: ScanFace },
    { id: 'leave', label: t('leave'), icon: FileText },
    { id: 'history', label: t('history'), icon: Clock3 },
    { id: 'profile', label: t('profile'), icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-[#F6F7FB] pb-24 text-[#0F172A] dark:bg-[#0B1120] dark:text-[#F1F5F9]">
      {/* Compact Student Mobile Header */}
      <header className="glass-bar sticky top-0 z-30 border-b border-slate-200/70 dark:border-slate-800/80">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:h-16">
          <button
            type="button"
            onClick={() => onChangeTab('home')}
            className="flex items-center gap-2.5"
          >
            <LogoMark size={30} />
            <div className="text-left leading-tight">
              <p className="font-display text-sm font-semibold sm:text-base">{t('appName')}</p>
              <p className="text-[10px] font-medium text-[#4F46E5] dark:text-indigo-400">
                Student · {user.studentId || 'ID Pending'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#4F46E5] px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Offline Encrypted Sync Banner */}
      {(!isOnline || pendingOfflineCount > 0) && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                {!isOnline ? t('offlineBanner') : `${pendingOfflineCount} ${t('pendingSync')}`}
              </span>
            </div>
            {pendingOfflineCount > 0 && (
              <button
                type="button"
                disabled={!isOnline || syncingOffline}
                onClick={onSyncOffline}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-amber-600 px-3 text-[11px] font-semibold text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${syncingOffline ? 'animate-spin' : ''}`} />
                {syncingOffline ? 'Syncing...' : t('syncNow')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 pt-5 sm:pt-7">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            {activeTab === 'home' && (
              <StudentHome
                user={user}
                logs={myLogs}
                courses={courses}
                shortageThresholdPct={campusSettings.shortageThresholdPct}
                loading={dataLoading}
                onGoToScan={() => onChangeTab('scan')}
                onOpenEnrollment={onOpenEnrollment}
              />
            )}

            {activeTab === 'scan' && (
              <ScanScreen
                user={user}
                courses={courses}
                campusSettings={campusSettings}
                todayLogs={todayLogs}
                onOpenEnrollment={onOpenEnrollment}
                onSuccessToast={(title, desc) => onToast('success', title, desc)}
                onErrorToast={(title, desc) => onToast('error', title, desc)}
                onAttendanceMarked={onAttendanceMarked}
                onOfflineQueued={onOfflineQueued}
              />
            )}

            {activeTab === 'leave' && (
              <LeaveRequestsScreen
                user={user}
                courses={courses}
                isStaff={false}
                onToast={onToast}
              />
            )}

            {activeTab === 'history' && (
              <HistoryScreen logs={myLogs} studentName={user.displayName} />
            )}

            {activeTab === 'profile' && (
              <ProfileScreen
                user={user}
                userEmail={userEmail}
                logs={myLogs}
                darkMode={darkMode}
                onToggleTheme={onToggleTheme}
                onOpenEnrollment={onOpenEnrollment}
                onSignOut={onSignOut}
                workspaceRole="student"
                onOpenChecklist={onOpenChecklist}
                onToast={onToast}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile-First Bottom Tab Bar (5 tabs) */}
      <nav
        className="glass-bar pb-safe fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200/80 dark:border-slate-800/80"
        aria-label="Student app navigation"
      >
        <div className="mx-auto grid h-16 max-w-4xl grid-cols-5 items-center">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                  active
                    ? 'text-[#4F46E5] dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {tab.id === 'scan' ? (
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-2xl transition ${
                      active
                        ? 'bg-[#4F46E5] text-white shadow-md shadow-indigo-500/30'
                        : 'bg-indigo-500/10 text-[#4F46E5] dark:text-indigo-400'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                ) : (
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.9} />
                )}
                <span className="text-[10px] font-medium">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
