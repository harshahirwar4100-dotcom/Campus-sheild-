import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Edit3,
  ShieldCheck,
  X,
} from 'lucide-react';
import { markAllNotificationsRead, markNotificationRead } from '../lib/attendanceService';
import type { NotificationRecord } from '../types';

interface NotificationsDrawerProps {
  open: boolean;
  notifications: NotificationRecord[];
  onClose: () => void;
}

export function NotificationsDrawer({
  open,
  notifications,
  onClose,
}: NotificationsDrawerProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/45 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="flex-1"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="flex h-full w-full max-w-sm flex-col bg-white shadow-2xl dark:bg-[#0F172A]"
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
                  Notifications
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllNotificationsRead(notifications)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[#4F46E5] transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Read all
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  aria-label="Close notifications"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3">
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <Bell className="mb-3 h-8 w-8 text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    No notifications yet
                  </p>
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    Attendance confirmations and shortage alerts appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n) => {
                    const Icon =
                      n.type === 'shortage_alert'
                        ? AlertTriangle
                        : n.type === 'enrollment_complete'
                          ? ShieldCheck
                          : n.type === 'record_corrected'
                            ? Edit3
                            : CheckCircle2;
                    const tone =
                      n.type === 'shortage_alert'
                        ? 'text-amber-600 bg-amber-500/10 dark:text-amber-400'
                        : n.type === 'enrollment_complete'
                          ? 'text-indigo-600 bg-indigo-500/10 dark:text-indigo-400'
                          : n.type === 'record_corrected'
                            ? 'text-slate-600 bg-slate-500/10 dark:text-slate-300'
                            : 'text-emerald-600 bg-emerald-500/10 dark:text-emerald-400';

                    return (
                      <button
                        key={n.notifId}
                        type="button"
                        onClick={() => !n.read && markNotificationRead(n.notifId)}
                        className={`flex w-full items-start gap-3 rounded-2xl p-3.5 text-left transition ${
                          n.read
                            ? 'bg-slate-50/70 opacity-80 dark:bg-slate-800/35'
                            : 'bg-indigo-50/60 hover:bg-indigo-50 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/15'
                        }`}
                      >
                        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                              {n.title}
                            </p>
                            {!n.read && (
                              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#4F46E5]" />
                            )}
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {n.message}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
