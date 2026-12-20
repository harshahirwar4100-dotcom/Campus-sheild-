import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CalendarCheck2,
  Camera,
  Flame,
  ScanFace,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { CountUpNumber, ProgressRing } from './ProgressRing';
import { CalendarHeatmap } from './CalendarHeatmap';
import { computeStudentSummary, getTodayDateString } from '../lib/analyticsUtils';
import { loadHolidays } from '../lib/enterpriseService';
import { useLanguage } from '../lib/i18n';
import type { AttendanceLogRecord, CourseRecord, UserProfile } from '../types';

interface StudentHomeProps {
  user: UserProfile;
  logs: AttendanceLogRecord[];
  courses: CourseRecord[];
  shortageThresholdPct: number;
  loading: boolean;
  onGoToScan: () => void;
  onOpenEnrollment: () => void;
}

export function StudentHome({
  user,
  logs,
  courses,
  shortageThresholdPct,
  loading,
  onGoToScan,
  onOpenEnrollment,
}: StudentHomeProps) {
  const { t } = useLanguage();
  const holidays = useMemo(() => loadHolidays(), []);
  const summary = useMemo(
    () => computeStudentSummary(logs, shortageThresholdPct, holidays),
    [logs, shortageThresholdPct, holidays],
  );
  const confettiFiredRef = useRef(false);

  useEffect(() => {
    if (
      !confettiFiredRef.current &&
      (summary.streak >= 7 || summary.perfectMonth || summary.perfectWeek)
    ) {
      confettiFiredRef.current = true;
      confetti({
        particleCount: 55,
        spread: 60,
        origin: { y: 0.7 },
        colors: ['#4F46E5', '#10B981', '#F59E0B'],
      });
    }
  }, [summary.streak, summary.perfectMonth, summary.perfectWeek]);

  const today = getTodayDateString();
  const todayCount = useMemo(
    () => logs.filter((l) => l.date === today && (l.status === 'present' || l.status === 'late')).length,
    [logs, today],
  );

  const greetingHour = new Date().getHours();
  const greeting =
    greetingHour < 12 ? t('goodMorning') : greetingHour < 17 ? t('goodAfternoon') : t('goodEvening');

  const badges = [
    { id: 'streak7', label: '7-day streak', unlocked: summary.streak >= 7, icon: Flame },
    { id: 'week100', label: '100% this week', unlocked: summary.perfectWeek, icon: Award },
    { id: 'month100', label: 'Perfect month', unlocked: summary.perfectMonth, icon: Trophy },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-44 rounded-3xl skeleton-shimmer" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-3xl skeleton-shimmer" />
          ))}
        </div>
        <div className="h-72 rounded-3xl skeleton-shimmer" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {summary.belowThreshold && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col justify-between gap-3 rounded-3xl bg-amber-500/12 p-4 sm:flex-row sm:items-center sm:px-6 dark:bg-amber-500/15"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                {t('lowAttendanceWarning')} ({summary.percentage.toFixed(1)}%)
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Attend your next <strong className="tabular-nums">{summary.classesNeededFor75}</strong> consecutive class
                {summary.classesNeededFor75 === 1 ? '' : 'es'} to reach {shortageThresholdPct}%.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToScan}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-semibold text-[#0F172A] transition hover:bg-amber-400"
          >
            {t('markAttendance')}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      )}

      {!user.faceEnrolled && (
        <div className="flex flex-col justify-between gap-3 rounded-3xl bg-[#4F46E5]/10 p-4 sm:flex-row sm:items-center sm:px-6 dark:bg-[#4F46E5]/20">
          <div className="flex items-start gap-3">
            <ScanFace className="mt-0.5 h-5 w-5 shrink-0 text-[#4F46E5] dark:text-indigo-300" />
            <div>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                Complete face enrollment to scan in
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Review DPDP 2023 consent and capture 3 to 5 live samples.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenEnrollment}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white transition hover:bg-[#4338CA]"
          >
            Enroll Face
          </button>
        </div>
      )}

      {/* Hero summary row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="surface-card flex flex-col items-center justify-between gap-6 rounded-3xl p-6 sm:flex-row lg:col-span-7">
          <div className="flex-1 text-center sm:text-left">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {greeting} · {user.studentId || 'Profile pending'}
            </p>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl dark:text-white">
              {user.displayName.split(' ')[0]}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              {user.course || user.department || 'College Student'}
              {user.year ? ` · ${user.year}` : ''}
              {user.section ? ` · Sec ${user.section}` : ''}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
              <button
                type="button"
                onClick={onGoToScan}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#4F46E5] px-5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:bg-[#4338CA] active:scale-[0.98]"
              >
                <Camera className="h-4 w-4" />
                <span>{t('markAttendance')}</span>
              </button>
              <div className="text-left text-xs text-slate-500 dark:text-slate-400">
                <span className="block font-semibold text-[#0F172A] tabular-nums dark:text-white">
                  {todayCount} logged today
                </span>
                <span>{courses.filter((c) => c.sessionActive).length} open classes</span>
              </div>
            </div>
          </div>

          <ProgressRing
            value={summary.percentage}
            threshold={shortageThresholdPct}
            size={156}
            strokeWidth={12}
          />
        </div>

        {/* Right 2x2 KPI grid */}
        <div className="grid grid-cols-2 gap-4 lg:col-span-5">
          <div className="surface-soft rounded-3xl p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('present')}</p>
            <p className="mt-2 font-display text-3xl font-bold text-emerald-600 dark:text-emerald-400">
              <CountUpNumber value={summary.presentDays} />
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {summary.leaveDays} leave excl.
            </p>
          </div>

          <div className="surface-soft rounded-3xl p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('absent')}</p>
            <p className="mt-2 font-display text-3xl font-bold text-rose-600 dark:text-rose-400">
              <CountUpNumber value={summary.absentDays} />
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {summary.lateDays} late
            </p>
          </div>

          <div className="surface-soft rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('streak')}</p>
              <Flame className="h-4 w-4 text-[#F59E0B]" />
            </div>
            <p className="mt-2 font-display text-3xl font-bold text-[#0F172A] dark:text-white">
              <CountUpNumber value={summary.streak} />
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Day{summary.streak === 1 ? '' : 's'} running
            </p>
          </div>

          <div className="surface-soft rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('total')}</p>
              <CalendarCheck2 className="h-4 w-4 text-[#4F46E5]" />
            </div>
            <p className="mt-2 font-display text-3xl font-bold text-[#0F172A] dark:text-white">
              <CountUpNumber value={summary.totalSessions} />
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Classes logged</p>
          </div>
        </div>
      </div>

      {/* Weekly Insight + Streaks & Badges */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="surface-card flex items-center justify-between gap-4 rounded-3xl p-5 lg:col-span-6">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              {t('weeklyInsightTitle')}
            </p>
            <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
              {summary.belowThreshold
                ? `You are ${summary.classesNeededFor75} class${summary.classesNeededFor75 === 1 ? '' : 'es'} away from ${shortageThresholdPct}%`
                : `Great pace — above ${shortageThresholdPct}% target`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Holidays and approved leaves are excluded automatically.
            </p>
          </div>
          <ProgressRing
            value={summary.percentage}
            threshold={shortageThresholdPct}
            size={84}
            strokeWidth={8}
          />
        </div>

        <div className="surface-card rounded-3xl p-5 lg:col-span-6">
          <h3 className="mb-3 font-display text-sm font-semibold text-[#0F172A] dark:text-white">
            {t('badgesTitle')}
          </h3>
          <div className="grid grid-cols-3 gap-2.5">
            {badges.map((b) => {
              const Icon = b.icon;
              return (
                <div
                  key={b.id}
                  className={`flex flex-col items-center rounded-2xl p-3 text-center transition ${
                    b.unlocked
                      ? 'bg-gradient-to-br from-[#4F46E5]/15 to-[#10B981]/15 text-[#0F172A] dark:text-white'
                      : 'bg-slate-100/70 text-slate-400 dark:bg-slate-800/50'
                  }`}
                >
                  <Icon
                    className={`mb-1.5 h-5 w-5 ${b.unlocked ? 'text-[#F59E0B]' : 'text-slate-400'}`}
                  />
                  <span className="text-[11px] font-semibold leading-tight">{b.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Heatmap + Today's Open Sessions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <CalendarHeatmap logs={logs} />
        </div>

        <div className="surface-card rounded-3xl p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
              {t('activeClasses')}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {courses.filter((c) => c.sessionActive).length} open
            </span>
          </div>

          {courses.length === 0 ? (
            <div className="rounded-2xl bg-slate-100/70 p-6 text-center dark:bg-slate-800/50">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No classes scheduled yet
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {courses.slice(0, 5).map((course) => {
                const markedToday = logs.some(
                  (l) => l.courseId === course.courseId && l.date === today,
                );
                return (
                  <button
                    key={course.courseId}
                    type="button"
                    onClick={onGoToScan}
                    className="flex w-full items-center justify-between gap-3 py-3.5 text-left transition hover:opacity-80"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0F172A] dark:text-white">
                        {course.code} · {course.name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {course.room} · {course.schedule}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-semibold ${
                        markedToday
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : course.sessionActive
                            ? 'text-[#4F46E5] dark:text-indigo-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {markedToday ? 'Marked' : course.sessionActive ? 'Scan' : 'Closed'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
