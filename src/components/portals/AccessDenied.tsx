import { motion } from 'framer-motion';
import { ArrowLeft, ShieldX } from 'lucide-react';
import { LogoMark } from '../Logo';

interface AccessDeniedProps {
  role: string;
  targetPortal: 'staff' | 'student';
  onGoBack: () => void;
  onSignOut: () => void;
}

export function AccessDenied({ role, targetPortal, onGoBack, onSignOut }: AccessDeniedProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F7FB] px-4 dark:bg-[#0B1120]">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="surface-card w-full max-w-md rounded-3xl p-8 text-center"
      >
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
          <ShieldX className="h-9 w-9" />
        </div>
        <div className="mb-3 flex items-center justify-center gap-2">
          <LogoMark size={24} />
          <span className="font-display text-sm font-semibold text-slate-500 dark:text-slate-400">
            SmartAttend Security Guard
          </span>
        </div>
        <h1 className="font-display text-2xl font-semibold text-[#0F172A] dark:text-white">
          Access denied
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Your current account role (<span className="font-semibold capitalize">{role}</span>) is not authorized to open the{' '}
          <span className="font-semibold">{targetPortal === 'staff' ? 'Teacher / Admin Panel (/staff)' : 'Student App (/)'}</span>.
          Role permissions are enforced on both routes and database Row Level Security.
        </p>

        <div className="mt-7 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onGoBack}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#4F46E5] px-5 text-sm font-semibold text-white transition hover:bg-[#4338CA]"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to my portal
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] w-full rounded-2xl border border-slate-200 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Sign out & switch account
          </button>
        </div>
      </motion.div>
    </div>
  );
}
