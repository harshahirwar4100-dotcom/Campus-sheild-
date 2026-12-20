import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'framer-motion';
import { buildMonthHeatmap, type CalendarHeatmapCell } from '../lib/analyticsUtils';
import { loadHolidays } from '../lib/enterpriseService';
import type { AttendanceLogRecord } from '../types';

interface CalendarHeatmapProps {
  logs: AttendanceLogRecord[];
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function CalendarHeatmap({ logs }: CalendarHeatmapProps) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedCell, setSelectedCell] = useState<CalendarHeatmapCell | null>(null);

  const holidays = useMemo(() => loadHolidays(), []);
  const cells = useMemo(
    () => buildMonthHeatmap(logs, viewYear, viewMonth, holidays),
    [logs, viewYear, viewMonth, holidays],
  );

  const monthTitle = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const prevMonth = () => {
    setSelectedCell(null);
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    setSelectedCell(null);
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  return (
    <div className="surface-card rounded-3xl p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
            Monthly Attendance
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{monthTitle}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={prevMonth}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={nextMonth}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mb-2 grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAYS.map((day, idx) => (
          <div key={idx} className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((cell, idx) => {
          if (!cell.inMonth) {
            return <div key={cell.date} className="aspect-square" />;
          }

          const isToday = cell.date === todayStr;
          const isSelected = selectedCell?.date === cell.date;

          let tone = 'bg-slate-100/80 text-slate-600 dark:bg-slate-800/70 dark:text-slate-400';
          if (cell.status === 'present') {
            tone = 'bg-emerald-500/90 text-white shadow-sm shadow-emerald-500/20';
          } else if (cell.status === 'late') {
            tone = 'bg-amber-400/95 text-[#0F172A] shadow-sm shadow-amber-500/20';
          } else if (cell.status === 'absent') {
            tone = 'bg-rose-500/85 text-white shadow-sm shadow-rose-500/20';
          } else if (cell.status === 'excused' || cell.status === 'leave') {
            tone = 'bg-indigo-500/80 text-white';
          } else if (cell.status === 'holiday') {
            tone = 'bg-[#F59E0B]/20 text-amber-800 dark:bg-[#F59E0B]/25 dark:text-amber-200';
          }

          return (
            <motion.button
              key={cell.date}
              type="button"
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, delay: Math.min(idx * 0.008, 0.22) }}
              onClick={() => setSelectedCell(cell)}
              className={`relative flex aspect-square items-center justify-center rounded-xl text-xs font-semibold tabular-nums transition active:scale-95 ${tone} ${
                isSelected ? 'ring-2 ring-[#4F46E5] ring-offset-2 dark:ring-offset-[#0F172A]' : ''
              } ${isToday && cell.status === 'none' ? 'ring-1 ring-[#4F46E5]/60' : ''}`}
              aria-label={`${cell.date}: ${cell.status}`}
            >
              {cell.dayNum}
            </motion.button>
          );
        })}
      </div>

      {/* Unboxed clean legend */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Present
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
            Late
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
            Absent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
            Leave / Excused
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#F59E0B]/45" />
            Holiday
          </span>
        </div>
        {selectedCell && (
          <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
            {selectedCell.date}
          </span>
        )}
      </div>

      {selectedCell && (
        <div className="mt-3 rounded-2xl bg-slate-100/80 p-3 text-xs dark:bg-slate-800/70">
          {selectedCell.status === 'holiday' ? (
            <p className="font-medium text-amber-700 dark:text-amber-300">
              Holiday / No Class: {selectedCell.holidayTitle} (excluded from attendance %)
            </p>
          ) : selectedCell.logs.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400">
              No attendance records logged for {selectedCell.date}.
            </p>
          ) : (
            <div className="space-y-1.5">
              {selectedCell.logs.map((log) => (
                <div key={log.logId} className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-[#0F172A] dark:text-white">
                    {log.courseCode} · {log.timeLabel}
                  </span>
                  <span
                    className={`font-semibold uppercase ${
                      log.status === 'present'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : log.status === 'late'
                          ? 'text-amber-600 dark:text-amber-400'
                          : log.status === 'absent'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
