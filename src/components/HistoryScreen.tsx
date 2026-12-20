import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, History, Search } from 'lucide-react';
import { exportAttendanceToExcel, exportAttendanceToPDF } from '../lib/exportUtils';
import { EDIT_REASON_LABELS, loadAttendanceEdits } from '../lib/enterpriseService';
import type { AttendanceLogRecord, AttendanceStatus } from '../types';

interface HistoryScreenProps {
  logs: AttendanceLogRecord[];
  studentName: string;
}

const FILTERS: Array<{ id: 'all' | AttendanceStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'present', label: 'Present' },
  { id: 'late', label: 'Late' },
  { id: 'absent', label: 'Absent' },
  { id: 'leave', label: 'Leave' },
  { id: 'excused', label: 'Excused' },
];

export function HistoryScreen({ logs, studentName }: HistoryScreenProps) {
  const [filter, setFilter] = useState<'all' | AttendanceStatus>('all');
  const [queryText, setQueryText] = useState('');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return logs.filter((log) => {
      if (filter !== 'all' && log.status !== filter) return false;
      if (!q) return true;
      return (
        log.courseCode.toLowerCase().includes(q) ||
        log.courseName.toLowerCase().includes(q) ||
        log.date.includes(q)
      );
    });
  }, [logs, filter, queryText]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#0F172A] dark:text-white">
            Attendance History
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {filtered.length} of {logs.length} records shown
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportAttendanceToExcel(filtered, `${studentName.replace(/\s+/g, '_')}_Attendance.xlsx`)
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#0F172A] shadow-sm transition hover:bg-slate-50 disabled:opacity-40 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Excel
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportAttendanceToPDF(
                filtered,
                `${studentName} — Attendance Report`,
                'Personal SmartAttend Ledger',
                `${studentName.replace(/\s+/g, '_')}_Attendance.pdf`,
              )
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 text-xs font-semibold text-white transition hover:bg-[#1E293B] disabled:opacity-40 dark:bg-[#4F46E5] dark:hover:bg-[#4338CA]"
          >
            <Download className="h-4 w-4" />
            PDF
          </button>
        </div>
      </div>

      {/* Search + Segmented Status Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search course or date..."
            className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pr-4 pl-10 text-sm text-[#0F172A] outline-none transition focus:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/60 p-1 dark:bg-slate-800/80">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                filter === f.id
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Records List */}
      <div className="surface-card overflow-hidden rounded-3xl">
        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              No matching attendance records
            </p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              Check in via the Scan tab to start building your history.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {filtered.map((log) => {
              const edits = loadAttendanceEdits(log.logId);
              const isEdited = (log.editedCount || 0) > 0 || edits.length > 0;
              const isExpanded = expandedLogId === log.logId;
              return (
                <div key={log.logId} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-white">
                        <span>{log.courseCode} · {log.courseName}</span>
                        {isEdited && (
                          <button
                            type="button"
                            onClick={() => setExpandedLogId(isExpanded ? null : log.logId)}
                            className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300"
                          >
                            <History className="h-3 w-3" />
                            Edited
                          </button>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {log.date} · {log.timeLabel} ·{' '}
                        {log.verificationMethod === 'face_liveness'
                          ? `Face scan (${log.matchConfidence.toFixed(1)}%)`
                          : log.verificationMethod === 'qr'
                            ? 'QR Backup'
                            : log.verificationMethod === 'offline_sync'
                              ? 'Offline Sync'
                              : 'Manual entry'}
                        {log.geofenceVerified && log.distanceMeters > 0
                          ? ` · ${log.distanceMeters}m`
                          : ''}
                      </p>
                      {log.note && (
                        <p className="mt-1 text-xs text-slate-500 italic dark:text-slate-400">
                          Note: {log.note}
                        </p>
                      )}
                    </div>

                    <span
                      className={`shrink-0 text-xs font-semibold uppercase ${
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

                  {isExpanded && (
                    <div className="mt-3 space-y-1.5 rounded-2xl bg-slate-100/80 p-3 text-xs dark:bg-slate-800/70">
                      <p className="font-semibold text-slate-500 dark:text-slate-400">
                        Correction History Timeline
                      </p>
                      {edits.length > 0 ? (
                        edits.map((ed) => (
                          <p key={ed.editId} className="text-slate-700 dark:text-slate-200">
                            {new Date(ed.editedAtIso).toLocaleString()} —{' '}
                            <strong>{ed.oldStatus.toUpperCase()} → {ed.newStatus.toUpperCase()}</strong> ({EDIT_REASON_LABELS[ed.reason]}) by {ed.editedByName}
                            {ed.note ? ` · “${ed.note}”` : ''}
                          </p>
                        ))
                      ) : (
                        <p className="text-slate-600 dark:text-slate-300">
                          Corrected by faculty ({log.lastEditReason ? EDIT_REASON_LABELS[log.lastEditReason] : 'Manual edit'}).
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
