-- ============================================================================
-- SmartAttend — Example Production Queries
-- ============================================================================

-- 1. "Days present this month" for a specific student (by unique student_uid)
SELECT
  s.student_uid,
  s.name,
  TO_CHAR(DATE_TRUNC('month', CURRENT_DATE), 'YYYY-MM') AS month,
  COUNT(*) FILTER (WHERE a.status = 'present') AS days_present,
  COUNT(*) FILTER (WHERE a.status = 'late') AS days_late,
  COUNT(*) FILTER (WHERE a.status = 'absent') AS days_absent,
  COUNT(*) AS total_logged_days
FROM public.students s
LEFT JOIN public.attendance a
  ON a.student_id = s.id
 AND DATE_TRUNC('month', a.date) = DATE_TRUNC('month', CURRENT_DATE)
WHERE s.student_uid = 'STU-2026-0001'
GROUP BY s.student_uid, s.name;

-- 2. "Days present this month" ranked across all 20 students
SELECT
  student_uid,
  name,
  month_label,
  present_count,
  late_count,
  absent_count,
  monthly_pct
FROM public.monthly_attendance_summary
WHERE month_start = DATE_TRUNC('month', CURRENT_DATE)::DATE
ORDER BY monthly_pct DESC, name ASC;

-- 3. "Attendance %" per student (overall, using view)
SELECT
  student_uid,
  name,
  course_name,
  year,
  days_present,
  days_late,
  days_absent,
  total_classes,
  attendance_pct
FROM public.attendance_percentage
ORDER BY attendance_pct DESC;

-- 4. Low attendance alert list (students strictly below 75%)
SELECT
  student_uid,
  name,
  course_name,
  attendance_pct,
  classes_needed_for_75
FROM public.low_attendance_list;

-- 5. Subject-wise attendance % for a single student
SELECT
  cl.subject,
  COUNT(a.id) AS total_sessions,
  COUNT(a.id) FILTER (WHERE a.status IN ('present', 'late')) AS attended,
  ROUND(
    ((COUNT(a.id) FILTER (WHERE a.status IN ('present', 'late')))::NUMERIC / NULLIF(COUNT(a.id), 0)) * 100.0,
    2
  ) AS subject_pct
FROM public.attendance a
JOIN public.students s ON s.id = a.student_id
JOIN public.classes cl ON cl.id = a.class_id
WHERE s.student_uid = 'STU-2026-0001'
GROUP BY cl.subject
ORDER BY subject_pct ASC;

-- 6. Audit trail of attendance edits/corrections
SELECT
  l.id,
  l.action,
  u.email AS changed_by_email,
  l.old_data->>'status' AS previous_status,
  l.new_data->>'status' AS new_status,
  l.changed_at
FROM public.attendance_audit_log l
LEFT JOIN public.users u ON u.id = l.changed_by
WHERE l.action = 'UPDATE'
ORDER BY l.changed_at DESC
LIMIT 50;

-- 7. Vector cosine similarity lookup for face matching (replace :query_vec)
-- SELECT s.student_uid, s.name, 1 - (fe.embedding <=> :query_vec::vector(128)) AS cosine_similarity
-- FROM public.face_embeddings fe
-- JOIN public.students s ON s.id = fe.student_id
-- WHERE s.consent_given = TRUE
-- ORDER BY fe.embedding <=> :query_vec::vector(128)
-- LIMIT 1;
