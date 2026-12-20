import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AttendanceLogRecord } from '../types';

export function exportAttendanceToExcel(
  logs: AttendanceLogRecord[],
  filename = 'CampusShield-Attendance.xlsx',
): void {
  const rows = logs.map((log, idx) => ({
    '#': idx + 1,
    Date: log.date,
    Time: log.timeLabel,
    'Student ID': log.studentId,
    'Student Name': log.studentName,
    'Roll No': log.rollNo || '-',
    Course: `${log.courseCode} - ${log.courseName}`,
    Year: log.year || '-',
    Section: log.section || '-',
    Status: log.status.toUpperCase(),
    Method: log.verificationMethod === 'face_liveness' ? 'Face + Liveness' : log.verificationMethod === 'manual_teacher' ? 'Teacher Entry' : 'Admin Entry',
    'Match %': log.matchConfidence > 0 ? `${log.matchConfidence.toFixed(1)}%` : '-',
    'Distance (m)': log.distanceMeters,
    Geofence: log.geofenceVerified ? 'Verified' : 'Override',
    Note: log.note || '-',
  }));

  const presentCount = logs.filter((l) => l.status === 'present').length;
  const lateCount = logs.filter((l) => l.status === 'late').length;
  const absentCount = logs.filter((l) => l.status === 'absent').length;
  const excusedCount = logs.filter((l) => l.status === 'excused').length;

  const summary = [
    { Metric: 'Report Generated', Value: new Date().toLocaleString() },
    { Metric: 'Total Records', Value: logs.length },
    { Metric: 'Present', Value: presentCount },
    { Metric: 'Late', Value: lateCount },
    { Metric: 'Absent', Value: absentCount },
    { Metric: 'Excused', Value: excusedCount },
    {
      Metric: 'Attendance Rate',
      Value: logs.length > 0 ? `${(((presentCount + lateCount) / logs.length) * 100).toFixed(1)}%` : '0%',
    },
  ];

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(rows);
  const wsSummary = XLSX.utils.json_to_sheet(summary);

  wsData['!cols'] = [
    { wch: 4 },
    { wch: 12 },
    { wch: 10 },
    { wch: 16 },
    { wch: 22 },
    { wch: 10 },
    { wch: 28 },
    { wch: 10 },
    { wch: 8 },
    { wch: 10 },
    { wch: 16 },
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 24 },
  ];
  wsSummary['!cols'] = [{ wch: 22 }, { wch: 24 }];

  XLSX.utils.book_append_sheet(wb, wsData, 'Attendance Logs');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');
  XLSX.writeFile(wb, filename);
}

export function exportAttendanceToPDF(
  logs: AttendanceLogRecord[],
  title = 'CampusShield Attendance Report',
  subtitle = 'Institutional Biometric Attendance Ledger',
  filename = 'CampusShield-Attendance.pdf',
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 72, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(title, 40, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(`${subtitle}  |  Generated ${new Date().toLocaleString()}`, 40, 54);

  const present = logs.filter((l) => l.status === 'present').length;
  const late = logs.filter((l) => l.status === 'late').length;
  const absent = logs.filter((l) => l.status === 'absent').length;
  const pct = logs.length ? (((present + late) / logs.length) * 100).toFixed(1) : '0.0';

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Total: ${logs.length}    Present: ${present}    Late: ${late}    Absent: ${absent}    Rate: ${pct}%`,
    40,
    98,
  );

  const body = logs.map((l) => [
    l.date,
    l.timeLabel,
    l.studentId,
    l.studentName,
    l.courseCode,
    l.status.toUpperCase(),
    l.verificationMethod === 'face_liveness' ? 'Face + Liveness' : 'Manual',
    l.matchConfidence > 0 ? `${l.matchConfidence.toFixed(1)}%` : '-',
    l.geofenceVerified ? `OK (${l.distanceMeters}m)` : 'Override',
  ]);

  autoTable(doc, {
    startY: 112,
    head: [['Date', 'Time', 'Student ID', 'Name', 'Course', 'Status', 'Method', 'Match', 'Geofence']],
    body,
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 9, fontStyle: 'bold' },
    styles: { fontSize: 8.5, cellPadding: 6, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [246, 247, 251] },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 5) {
        const val = String(data.cell.raw);
        if (val === 'PRESENT') data.cell.styles.textColor = [16, 185, 129];
        else if (val === 'LATE') data.cell.styles.textColor = [217, 119, 6];
        else if (val === 'ABSENT') data.cell.styles.textColor = [220, 38, 38];
      }
    },
  });

  doc.save(filename);
}

export function exportDefaultersToExcel(
  rows: Array<{ studentId: string; studentName: string; percentage: number; attended: number; total: number; classesNeeded: number }>,
  thresholdPct = 75,
): void {
  const data = rows.map((r, i) => ({
    '#': i + 1,
    'Student ID': r.studentId,
    Name: r.studentName,
    Attended: r.attended,
    Total: r.total,
    'Attendance %': `${r.percentage.toFixed(1)}%`,
    Threshold: `${thresholdPct}%`,
    'Classes Needed': r.classesNeeded,
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, 'Defaulter List');
  XLSX.writeFile(wb, `SmartAttend-Defaulters-Below-${thresholdPct}pct.xlsx`);
}

export function exportAuditLogsToExcel(
  logs: Array<{ timestampIso: string; actorName: string; actorRole: string; category: string; action: string; detail: string; deviceInfo: string }>,
): void {
  const data = logs.map((l, i) => ({
    '#': i + 1,
    Timestamp: new Date(l.timestampIso).toLocaleString(),
    Actor: l.actorName,
    Role: l.actorRole,
    Category: l.category,
    Action: l.action,
    Detail: l.detail,
    Device: l.deviceInfo,
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, 'Audit Trail');
  XLSX.writeFile(wb, 'SmartAttend-Audit-Trail.xlsx');
}

