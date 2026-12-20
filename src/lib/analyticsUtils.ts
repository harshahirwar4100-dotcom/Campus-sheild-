import type { AttendanceLogRecord, CourseRecord, HolidayRecord } from '../types';

export interface StudentAttendanceSummary {
  totalSessions: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  excusedDays: number;
  leaveDays: number;
  attendedDays: number;
  percentage: number;
  streak: number;
  belowThreshold: boolean;
  classesNeededFor75: number;
  perfectWeek: boolean;
  perfectMonth: boolean;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimeLabel(date = new Date()): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function computeStudentSummary(
  logs: AttendanceLogRecord[],
  thresholdPct = 75,
  holidays: HolidayRecord[] = [],
): StudentAttendanceSummary {
  // Exclude holiday dates from attendance % calculation
  const nonHolidayLogs = holidays.length
    ? logs.filter((l) => !holidays.some((h) => l.date >= h.startDate && l.date <= h.endDate))
    : logs;

  const totalSessions = nonHolidayLogs.length;
  let presentDays = 0;
  let lateDays = 0;
  let absentDays = 0;
  let excusedDays = 0;
  let leaveDays = 0;

  for (const log of nonHolidayLogs) {
    if (log.status === 'present') presentDays++;
    else if (log.status === 'late') lateDays++;
    else if (log.status === 'absent') absentDays++;
    else if (log.status === 'leave') leaveDays++;
    else if (log.status === 'excused') excusedDays++;
  }

  // Both approved 'leave' and 'excused' are excluded from absence count and attendance % denominator
  const effectiveTotal = Math.max(0, totalSessions - excusedDays - leaveDays);
  const attendedDays = presentDays + lateDays;
  const percentage =
    effectiveTotal === 0 ? 100 : Number(((attendedDays / effectiveTotal) * 100).toFixed(1));
  const belowThreshold = effectiveTotal > 0 && percentage < thresholdPct;

  let classesNeededFor75 = 0;
  if (belowThreshold) {
    const t = thresholdPct / 100;
    classesNeededFor75 = Math.max(1, Math.ceil((t * effectiveTotal - attendedDays) / (1 - t)));
  }

  const dateStatus = new Map<string, 'attended' | 'absent'>();
  for (const log of nonHolidayLogs) {
    const current = dateStatus.get(log.date);
    if (log.status === 'present' || log.status === 'late') {
      dateStatus.set(log.date, 'attended');
    } else if (!current && log.status === 'absent') {
      dateStatus.set(log.date, 'absent');
    }
  }

  const sortedDates = Array.from(dateStatus.keys()).sort((a, b) => b.localeCompare(a));
  let streak = 0;
  for (const d of sortedDates) {
    if (dateStatus.get(d) === 'attended') streak++;
    else break;
  }

  // Weekly & monthly perfection checks for streak badges
  const now = new Date();
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);
  const weekStr = weekAgo.toISOString().slice(0, 10);
  const weekLogs = nonHolidayLogs.filter((l) => l.date >= weekStr && l.status !== 'leave' && l.status !== 'excused');
  const perfectWeek = weekLogs.length > 0 && weekLogs.every((l) => l.status === 'present' || l.status === 'late');

  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthLogs = nonHolidayLogs.filter(
    (l) => l.date.startsWith(monthPrefix) && l.status !== 'leave' && l.status !== 'excused',
  );
  const perfectMonth =
    monthLogs.length >= 5 && monthLogs.every((l) => l.status === 'present' || l.status === 'late');

  return {
    totalSessions,
    presentDays,
    lateDays,
    absentDays,
    excusedDays,
    leaveDays,
    attendedDays,
    percentage,
    streak,
    belowThreshold,
    classesNeededFor75,
    perfectWeek,
    perfectMonth,
  };
}

export interface CalendarHeatmapCell {
  date: string;
  dayNum: number;
  inMonth: boolean;
  status: 'present' | 'late' | 'absent' | 'excused' | 'leave' | 'holiday' | 'none';
  count: number;
  holidayTitle?: string;
  logs: AttendanceLogRecord[];
}

export function buildMonthHeatmap(
  logs: AttendanceLogRecord[],
  year: number,
  monthIndex: number,
  holidays: HolidayRecord[] = [],
): CalendarHeatmapCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const byDate = new Map<string, AttendanceLogRecord[]>();
  for (const log of logs) {
    const list = byDate.get(log.date) || [];
    list.push(log);
    byDate.set(log.date, list);
  }

  const cells: CalendarHeatmapCell[] = [];
  for (let i = 0; i < startWeekday; i++) {
    cells.push({
      date: `empty-${i}`,
      dayNum: 0,
      inMonth: false,
      status: 'none',
      count: 0,
      logs: [],
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayLogs = byDate.get(dateStr) || [];
    const hol = holidays.find((h) => dateStr >= h.startDate && dateStr <= h.endDate);
    let status: CalendarHeatmapCell['status'] = 'none';
    if (hol) {
      status = 'holiday';
    } else if (dayLogs.length > 0) {
      if (dayLogs.some((l) => l.status === 'present')) status = 'present';
      else if (dayLogs.some((l) => l.status === 'late')) status = 'late';
      else if (dayLogs.some((l) => l.status === 'leave')) status = 'leave';
      else if (dayLogs.some((l) => l.status === 'absent')) status = 'absent';
      else status = 'excused';
    }
    cells.push({
      date: dateStr,
      dayNum: day,
      inMonth: true,
      status,
      count: dayLogs.length,
      holidayTitle: hol?.title,
      logs: dayLogs,
    });
  }

  return cells;
}

export function buildCourseAnalytics(courses: CourseRecord[], logs: AttendanceLogRecord[]) {
  return courses.map((course) => {
    const cLogs = logs.filter((l) => l.courseId === course.courseId);
    const present = cLogs.filter((l) => l.status === 'present').length;
    const late = cLogs.filter((l) => l.status === 'late').length;
    const absent = cLogs.filter((l) => l.status === 'absent').length;
    const excused = cLogs.filter((l) => l.status === 'excused' || l.status === 'leave').length;
    const denom = Math.max(0, cLogs.length - excused);
    const rate = denom === 0 ? 0 : Math.round(((present + late) / denom) * 100);
    return {
      code: course.code,
      name: course.name,
      present,
      late,
      absent,
      total: cLogs.length,
      rate,
    };
  });
}

export function buildDailyTrend(logs: AttendanceLogRecord[], days = 7) {
  const result: Array<{ label: string; date: string; present: number; late: number; absent: number }> = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    const dayLogs = logs.filter((l) => l.date === dateStr);
    result.push({
      label,
      date: dateStr,
      present: dayLogs.filter((l) => l.status === 'present').length,
      late: dayLogs.filter((l) => l.status === 'late').length,
      absent: dayLogs.filter((l) => l.status === 'absent').length,
    });
  }
  return result;
}
