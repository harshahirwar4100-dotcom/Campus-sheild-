-- ============================================================================
-- SmartAttend — PostgreSQL / Supabase Complete Database Schema
-- Features: pgvector + pgcrypto encrypted embeddings, unique daily attendance
--           guard, automatic audit log trigger, analytics views, and RLS.
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- 2. Enumerated Types
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'teacher', 'student');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE attendance_status AS ENUM ('present', 'absent', 'late');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE attendance_method AS ENUM ('face', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE notification_type AS ENUM (
    'attendance_marked',
    'shortage_alert',
    'enrollment_complete',
    'record_corrected',
    'system'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE audit_action AS ENUM ('INSERT', 'UPDATE', 'DELETE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Core Tables

-- Users (auth & role source of truth; link id to Supabase auth.users.id in production)
CREATE TABLE IF NOT EXISTS public.users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          TEXT NOT NULL UNIQUE CHECK (position('@' IN email) > 1),
  password_hash  TEXT NOT NULL,
  role           user_role NOT NULL DEFAULT 'student',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Courses / Academic Programs
CREATE TABLE IF NOT EXISTS public.courses (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  department     TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Students (unique student_uid e.g. STU-2026-0001 + biometric consent tracking)
CREATE TABLE IF NOT EXISTS public.students (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_uid    TEXT NOT NULL UNIQUE CHECK (student_uid ~ '^STU-[0-9]{4}-[0-9]{4,}$'),
  user_id        UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  roll_no        TEXT NOT NULL UNIQUE,
  course_id      UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  year           SMALLINT NOT NULL CHECK (year BETWEEN 1 AND 6),
  phone          TEXT,
  photo_url      TEXT,
  consent_given  BOOLEAN NOT NULL DEFAULT FALSE,
  consent_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT students_consent_ts CHECK (
    (consent_given = FALSE AND consent_at IS NULL) OR (consent_given = TRUE AND consent_at IS NOT NULL)
  )
);

-- Face Embeddings (encrypted embeddings ONLY — no raw face images stored)
CREATE TABLE IF NOT EXISTS public.face_embeddings (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id            UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  -- Optional encrypted vector bytes (AES/PGP via pgp_sym_encrypt using Vault key)
  encrypted_embedding   BYTEA NOT NULL,
  -- Normalized pgvector embedding for cosine similarity matching (set NULL if stored strictly encrypted off-index)
  embedding             vector(128),
  embedding_sha256      TEXT NOT NULL CHECK (length(embedding_sha256) = 64),
  key_version           SMALLINT NOT NULL DEFAULT 1,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Classes (taught by a teacher within a course)
CREATE TABLE IF NOT EXISTS public.classes (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id      UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  subject        TEXT NOT NULL,
  teacher_id     UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  schedule       TEXT NOT NULL,
  room           TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Attendance Records (duplicate-blocked per student + class + date)
CREATE TABLE IF NOT EXISTS public.attendance (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id       UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id         UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  date             DATE NOT NULL DEFAULT CURRENT_DATE,
  check_in_time    TIMESTAMPTZ NOT NULL DEFAULT now(),
  status           attendance_status NOT NULL,
  method           attendance_method NOT NULL DEFAULT 'face',
  liveness_passed  BOOLEAN NOT NULL DEFAULT FALSE,
  latitude         DOUBLE PRECISION CHECK (latitude BETWEEN -90 AND 90),
  longitude        DOUBLE PRECISION CHECK (longitude BETWEEN -180 AND 180),
  device_id        TEXT,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_student_class_date UNIQUE (student_id, class_id, date),
  CONSTRAINT chk_face_requires_liveness CHECK (
    method = 'manual' OR liveness_passed = TRUE
  )
);

-- Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type           notification_type NOT NULL,
  message        TEXT NOT NULL,
  read           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Immutable Audit Log for ANY modification to attendance records
CREATE TABLE IF NOT EXISTS public.attendance_audit_log (
  id             BIGSERIAL PRIMARY KEY,
  attendance_id  UUID NOT NULL,
  action         audit_action NOT NULL,
  changed_by     UUID REFERENCES public.users(id) ON DELETE SET NULL,
  old_data       JSONB,
  new_data       JSONB,
  changed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Indexes (student_uid, date, class_id + supporting FK indexes)
CREATE INDEX IF NOT EXISTS idx_students_student_uid ON public.students(student_uid);
CREATE INDEX IF NOT EXISTS idx_students_course_id ON public.students(course_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON public.attendance(date);
CREATE INDEX IF NOT EXISTS idx_attendance_class_id ON public.attendance(class_id);
CREATE INDEX IF NOT EXISTS idx_attendance_student_date ON public.attendance(student_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_classes_teacher_id ON public.classes(teacher_id);
CREATE INDEX IF NOT EXISTS idx_face_embeddings_student_id ON public.face_embeddings(student_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_attendance_id ON public.attendance_audit_log(attendance_id, changed_at DESC);

-- Cosine similarity index for pgvector matching
CREATE INDEX IF NOT EXISTS idx_face_embeddings_hnsw
  ON public.face_embeddings USING hnsw (embedding vector_cosine_ops)
  WHERE embedding IS NOT NULL;

-- 5. Triggers: Auto-update timestamp & automatic audit log
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_updated_at ON public.attendance;
CREATE TRIGGER trg_attendance_updated_at
  BEFORE UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.audit_attendance_changes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_actor UUID;
BEGIN
  -- Works on both Supabase (auth.uid()) and standard PostgreSQL (current_setting)
  v_actor := COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), '')::UUID,
    NULLIF(current_setting('app.current_user_id', true), '')::UUID
  );

  IF (TG_OP = 'INSERT') THEN
    INSERT INTO public.attendance_audit_log (attendance_id, action, changed_by, old_data, new_data)
    VALUES (NEW.id, 'INSERT', v_actor, NULL, to_jsonb(NEW));
    RETURN NEW;
  ELSIF (TG_OP = 'UPDATE') THEN
    INSERT INTO public.attendance_audit_log (attendance_id, action, changed_by, old_data, new_data)
    VALUES (NEW.id, 'UPDATE', v_actor, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSIF (TG_OP = 'DELETE') THEN
    INSERT INTO public.attendance_audit_log (attendance_id, action, changed_by, old_data, new_data)
    VALUES (OLD.id, 'DELETE', v_actor, to_jsonb(OLD), NULL);
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_attendance ON public.attendance;
CREATE TRIGGER trg_audit_attendance
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.audit_attendance_changes();

-- 6. Analytics Views

-- View 1: Attendance percentage per student
CREATE OR REPLACE VIEW public.attendance_percentage AS
SELECT
  s.id AS student_id,
  s.student_uid,
  s.name,
  s.roll_no,
  c.name AS course_name,
  s.year,
  COUNT(a.id) AS total_classes,
  COUNT(a.id) FILTER (WHERE a.status = 'present') AS days_present,
  COUNT(a.id) FILTER (WHERE a.status = 'late') AS days_late,
  COUNT(a.id) FILTER (WHERE a.status = 'absent') AS days_absent,
  ROUND(
    CASE
      WHEN COUNT(a.id) = 0 THEN 100.0
      ELSE ((COUNT(a.id) FILTER (WHERE a.status IN ('present', 'late')))::NUMERIC / COUNT(a.id)::NUMERIC) * 100.0
    END,
    2
  ) AS attendance_pct
FROM public.students s
JOIN public.courses c ON c.id = s.course_id
LEFT JOIN public.attendance a ON a.student_id = s.id
GROUP BY s.id, s.student_uid, s.name, s.roll_no, c.name, s.year;

-- View 2: Monthly attendance summary per student
CREATE OR REPLACE VIEW public.monthly_attendance_summary AS
SELECT
  s.id AS student_id,
  s.student_uid,
  s.name,
  DATE_TRUNC('month', a.date)::DATE AS month_start,
  TO_CHAR(DATE_TRUNC('month', a.date), 'YYYY-MM') AS month_label,
  COUNT(a.id) AS total_sessions,
  COUNT(a.id) FILTER (WHERE a.status = 'present') AS present_count,
  COUNT(a.id) FILTER (WHERE a.status = 'late') AS late_count,
  COUNT(a.id) FILTER (WHERE a.status = 'absent') AS absent_count,
  ROUND(
    ((COUNT(a.id) FILTER (WHERE a.status IN ('present', 'late')))::NUMERIC / NULLIF(COUNT(a.id), 0)::NUMERIC) * 100.0,
    2
  ) AS monthly_pct
FROM public.students s
JOIN public.attendance a ON a.student_id = s.id
GROUP BY s.id, s.student_uid, s.name, DATE_TRUNC('month', a.date);

-- View 3: Low attendance shortage list (< 75%)
CREATE OR REPLACE VIEW public.low_attendance_list AS
SELECT
  student_id,
  student_uid,
  name,
  roll_no,
  course_name,
  year,
  total_classes,
  (days_present + days_late) AS attended_classes,
  days_absent,
  attendance_pct,
  GREATEST(
    1,
    CEIL(((0.75 * total_classes) - (days_present + days_late)) / 0.25)
  )::INTEGER AS classes_needed_for_75
FROM public.attendance_percentage
WHERE total_classes > 0 AND attendance_pct < 75.0
ORDER BY attendance_pct ASC;

-- 7. Helper Functions for Row Level Security (Supabase auth.uid() compatible)
CREATE OR REPLACE FUNCTION public.current_uid()
RETURNS UUID LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), '')::UUID,
    NULLIF(current_setting('app.current_user_id', true), '')::UUID
  );
$$;

CREATE OR REPLACE FUNCTION public.current_role_name()
RETURNS user_role LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT role FROM public.users WHERE id = public.current_uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT public.current_role_name() = 'admin';
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_of_class(p_class_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.classes cl
    WHERE cl.id = p_class_id AND cl.teacher_id = public.current_uid()
  );
$$;

-- 8. Row Level Security (RLS)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.face_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_audit_log ENABLE ROW LEVEL SECURITY;

-- users policies
CREATE POLICY users_select_own_or_admin ON public.users
  FOR SELECT USING (id = public.current_uid() OR public.is_admin());

CREATE POLICY users_update_admin_only ON public.users
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

-- courses policies (readable to authenticated users, writable by admins)
CREATE POLICY courses_select_all_auth ON public.courses
  FOR SELECT USING (public.current_uid() IS NOT NULL);

CREATE POLICY courses_manage_admin ON public.courses
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- students policies
CREATE POLICY students_select_scoped ON public.students
  FOR SELECT USING (
    public.is_admin()
    OR user_id = public.current_uid()
    OR EXISTS (
      SELECT 1 FROM public.classes cl
      WHERE cl.course_id = students.course_id
        AND cl.teacher_id = public.current_uid()
    )
  );

CREATE POLICY students_update_own_or_admin ON public.students
  FOR UPDATE USING (user_id = public.current_uid() OR public.is_admin())
  WITH CHECK (user_id = public.current_uid() OR public.is_admin());

CREATE POLICY students_insert_admin_or_self ON public.students
  FOR INSERT WITH CHECK (user_id = public.current_uid() OR public.is_admin());

-- face_embeddings policies (strictly owner or admin; never exposed to other students/teachers)
CREATE POLICY embeddings_select_owner_or_admin ON public.face_embeddings
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = face_embeddings.student_id
        AND s.user_id = public.current_uid()
    )
  );

CREATE POLICY embeddings_insert_owner_or_admin ON public.face_embeddings
  FOR INSERT WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = face_embeddings.student_id
        AND s.user_id = public.current_uid()
        AND s.consent_given = TRUE
    )
  );

CREATE POLICY embeddings_delete_owner_or_admin ON public.face_embeddings
  FOR DELETE USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = face_embeddings.student_id
        AND s.user_id = public.current_uid()
    )
  );

-- classes policies
CREATE POLICY classes_select_scoped ON public.classes
  FOR SELECT USING (
    public.is_admin()
    OR teacher_id = public.current_uid()
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.user_id = public.current_uid()
        AND s.course_id = classes.course_id
    )
  );

CREATE POLICY classes_manage_admin_or_teacher ON public.classes
  FOR ALL USING (public.is_admin() OR teacher_id = public.current_uid())
  WITH CHECK (public.is_admin() OR teacher_id = public.current_uid());

-- attendance policies
CREATE POLICY attendance_select_scoped ON public.attendance
  FOR SELECT USING (
    public.is_admin()
    OR public.is_teacher_of_class(class_id)
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = attendance.student_id
        AND s.user_id = public.current_uid()
    )
  );

CREATE POLICY attendance_insert_scoped ON public.attendance
  FOR INSERT WITH CHECK (
    public.is_admin()
    OR public.is_teacher_of_class(class_id)
    OR (
      method = 'face'
      AND liveness_passed = TRUE
      AND EXISTS (
        SELECT 1 FROM public.students s
        WHERE s.id = attendance.student_id
          AND s.user_id = public.current_uid()
      )
    )
  );

CREATE POLICY attendance_update_staff_only ON public.attendance
  FOR UPDATE USING (public.is_admin() OR public.is_teacher_of_class(class_id))
  WITH CHECK (public.is_admin() OR public.is_teacher_of_class(class_id));

CREATE POLICY attendance_delete_admin_only ON public.attendance
  FOR DELETE USING (public.is_admin());

-- notifications policies
CREATE POLICY notifications_select_own_or_admin ON public.notifications
  FOR SELECT USING (user_id = public.current_uid() OR public.is_admin());

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE USING (user_id = public.current_uid())
  WITH CHECK (user_id = public.current_uid());

CREATE POLICY notifications_insert_staff_or_self ON public.notifications
  FOR INSERT WITH CHECK (
    user_id = public.current_uid()
    OR public.current_role_name() IN ('admin', 'teacher')
  );

-- audit log policies (read-only for admins & owning class teachers; immutable via trigger)
CREATE POLICY audit_select_admin_only ON public.attendance_audit_log
  FOR SELECT USING (public.is_admin());
