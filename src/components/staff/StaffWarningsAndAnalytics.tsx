import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Download, FileSpreadsheet, Send } from 'lucide-react';
import { buildDailyTrend, computeStudentSummary } from '../../lib/analyticsUtils';
import { computeMostAbsentWeekdays, countConsecutiveAbsences } from '../../lib/alertService';
import { exportAttendanceToExcel, exportAttendanceToPDF, exportDefaultersToExcel } from '../../lib/exportUtils';
import type { AttendanceLogRecord, UserProfile } from '../../types';

interface StaffWarningsAndAnalyticsProps {
  mode: 'dashboard' | 'warnings' | 'reports';
  students: UserProfile[];
  logs: AttendanceLogRecord[];
  thresholdPct: number;
  consecutiveLimit: number;
  onQuickSendWarning: (student: UserProfile, pct: number, consecutiveAbs: number) => void;
}

export function StaffWarningsAndAnalytics({
  mode,
  students,
  logs,
  thresholdPct,
  consecutiveLimit,
  onQuickSendWarning,
}: StaffWarningsAndAnalyticsProps) {
  const studentRows = useMemo(() => {
    return students
      .map((s) => {
        const stuLogs = logs.filter((l) => l.studentUid === s.uid);
        const summary = computeStudentSummary(stuLogs, thresholdPct);
        const consecutiveAbs = countConsecutiveAbsences(stuLogs);
        const band: 'green' | 'amber' | 'red' =
          summary.percentage >= 85 ? 'green' : summary.percentage >= thresholdPct ? 'amber' : 'red';
        return { student: s, summary, consecutiveAbs, band };
      })
      .sort((a, b) => a.summary.percentage - b.summary.percentage);
  }, [students, logs, thresholdPct]);

  const bands = useMemo(
    () => ({
      green: studentRows.filter((r) => r.band === 'green').length,
      amber: studentRows.filter((r) => r.band === 'amber').length,
      red: studentRows.filter((r) => r.band === 'red').length,
    }),
    [studentRows],
  );

  const warningRows = useMemo(
    () => studentRows.filter((r) => r.summary.percentage < thresholdPct || r.consecutiveAbs >= consecutiveLimit),
    [studentRows, thresholdPct, consecutiveLimit],
  );

  const trend = useMemo(() => buildDailyTrend(logs, 14), [logs]);
  const weekdayAbs = useMemo(() => computeMostAbsentWeekdays(logs), [logs]);

  const avgPct = useMemo(() => {
    if (studentRows.length === 0) return 0;
    return studentRows.reduce((s, r) => s + r.summary.percentage, 0) / studentRows.length;
  }, [studentRows]);

  const exportDefaulters = () => {
    exportDefaultersToExcel(
      studentRows
        .filter((r) => r.summary.percentage < thresholdPct)
        .map((r) => ({
          studentId: r.student.studentId || '—',
          studentName: r.student.displayName,
          percentage: r.summary.percentage,
          attended: r.summary.attendedDays,
          total: r.summary.totalSessions,
          classesNeeded: r.summary.classesNeededFor75,
        })),
      thresholdPct,
    );
  };

  return (
    <div className="space-y-6">
      {/* Risk Panel KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">Average Attendance</p>
          <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{avgPct.toFixed(1)}%</p>
        </div>
        <div className="surface-card rounded-2xl border-l-4 border-l-[#10B981] p-4">
          <p className="text-xs text-slate-500">Healthy (85%+)</p>
          <p className="mt-1 font-display text-3xl font-semibold text-[#10B981] tabular-nums">{bands.green}</p>
        </div>
        <div className="surface-card rounded-2xl border-l-4 border-l-[#F59E0B] p-4">
          <p className="text-xs text-slate-500">Watchlist (75–85%)</p>
          <p className="mt-1 font-display text-3xl font-semibold text-[#F59E0B] tabular-nums">{bands.amber}</p>
        </div>
        <div className="surface-card rounded-2xl border-l-4 border-l-rose-500 p-4">
          <p className="text-xs text-slate-500">At Risk (&lt;{thresholdPct}%)</p>
          <p className="mt-1 font-display text-3xl font-semibold text-rose-500 tabular-nums">{bands.red}</p>
        </div>
      </div>

      {/* Charts (Dashboard & Reports modes) */}
      {(mode === 'dashboard' || mode === 'reports') && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="surface-card rounded-3xl p-5">
            <h3 className="mb-4 font-display text-sm font-semibold">14-Day Attendance Trend</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b820" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="rate" stroke="#4F46E5" fill="#4F46E525" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="surface-card rounded-3xl p-5">
            <h3 className="mb-4 font-display text-sm font-semibold">Most-Absent Weekdays</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekdayAbs}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b820" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="absences" fill="#F59E0B" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Warning Center */}
      {(mode === 'warnings' || mode === 'dashboard') && (
        <div className="surface-card overflow-hidden rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-500" />
              <h3 className="font-display text-sm font-semibold">
                Warning Center ({warningRows.length} students flagged)
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              Below {thresholdPct}% OR {consecutiveLimit}+ consecutive absences
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {warningRows.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">All students are above threshold.</p>
            ) : (
              warningRows.map((row) => (
                <div key={row.student.uid} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F172A] dark:text-white">
                      {row.student.displayName}{' '}
                      <span className="font-mono font-normal text-slate-500">({row.student.studentId})</span>
                    </p>
                    <p className="text-slate-500">
                      {row.student.course} · Sec {row.student.section} ·{' '}
                      {row.consecutiveAbs >= consecutiveLimit && (
                        <span className="font-semibold text-rose-500">{row.consecutiveAbs} days absent consecutively</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-bold text-rose-600 tabular-nums">
                      {row.summary.percentage.toFixed(1)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => onQuickSendWarning(row.student, row.summary.percentage, row.consecutiveAbs)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send warning
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Export Bar & Ranked Defaulter List */}
      {mode === 'reports' && (
        <div className="surface-card overflow-hidden rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
            <div>
              <h3 className="font-display text-sm font-semibold">Ranked Attendance & Exam Defaulter List</h3>
              <p className="text-[11px] text-slate-500">Approved leaves excluded from absence calculations</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => exportAttendanceToExcel(logs, 'SmartAttend_Report')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Full Excel
              </button>
              <button
                type="button"
                onClick={() => exportAttendanceToPDF(logs, 'SmartAttend Attendance Report')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#0F172A] px-3 text-xs font-semibold text-white dark:bg-[#4F46E5]"
              >
                <Download className="h-3.5 w-3.5" />
                Full PDF
              </button>
              <button
                type="button"
                onClick={exportDefaulters}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Download className="h-3.5 w-3.5" />
                Defaulters Excel
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-900/60">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Present / Total</th>
                  <th className="px-4 py-3">Rate</th>
                  <th className="px-4 py-3">Risk Band</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {studentRows.map((r, i) => (
                  <tr key={r.student.uid}>
                    <td className="px-4 py-3 font-mono text-slate-500">#{i + 1}</td>
                    <td className="px-4 py-3 font-semibold">{r.student.displayName} <span className="font-mono font-normal text-slate-500">({r.student.studentId})</span></td>
                    <td className="px-4 py-3">{r.student.course} · Sec {r.student.section}</td>
                    <td className="px-4 py-3 font-mono">{r.summary.attendedDays}/{r.summary.totalSessions}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{r.summary.percentage.toFixed(1)}%</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                        r.band === 'green'
                          ? 'bg-emerald-500/10 text-emerald-700'
                          : r.band === 'amber'
                            ? 'bg-amber-500/10 text-amber-700'
                            : 'bg-rose-500/10 text-rose-700'
                      }`}>
                        {r.band}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
