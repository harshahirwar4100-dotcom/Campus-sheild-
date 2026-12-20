-- ============================================================================
-- SmartAttend — Parent Connection, Sibling Linking & Alert Engine (PostgreSQL)
-- Run AFTER schema.sql and seed.sql.
-- ============================================================================

-- 1. Extend user_role enum with 'parent'
DO $$ BEGIN
  ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'parent';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Additional Enums
DO $$ BEGIN
  CREATE TYPE alert_channel AS ENUM ('sms', 'whatsapp', 'email', 'push');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE alert_language AS ENUM ('en', 'hi');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE alert_type AS ENUM (
    'low_attendance',
    'absent_today',
    'consecutive_absent',
    'weekly_report'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE alert_delivery_status AS ENUM ('sent', 'failed', 'read');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE alert_frequency AS ENUM ('instant', 'daily', 'weekly');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Parent & Guardian Tables
CREATE TABLE IF NOT EXISTS public.parents (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,
  name               TEXT NOT NULL,
  phone              TEXT NOT NULL UNIQUE CHECK (phone ~ '^[6-9][0-9]{9}$'),
  email              TEXT CHECK (email IS NULL OR position('@' IN email) > 1),
  relation           TEXT NOT NULL CHECK (relation IN ('father', 'mother', 'guardian')),
  occupation         TEXT,
  preferred_channel  alert_channel NOT NULL DEFAULT 'whatsapp',
  language           alert_language NOT NULL DEFAULT 'en',
  consent_given      BOOLEAN NOT NULL DEFAULT FALSE,
  consent_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_parent_consent_ts CHECK (
    (consent_given = FALSE AND consent_at IS NULL) OR (consent_given = TRUE AND consent_at IS NOT NULL)
  )
);

-- Many-to-many join so siblings share one parent record & a student can have multiple contacts
CREATE TABLE IF NOT EXISTS public.student_parents (
  student_id           UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  parent_id            UUID NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
  relation             TEXT NOT NULL CHECK (relation IN ('father', 'mother', 'guardian')),
  is_primary           BOOLEAN NOT NULL DEFAULT FALSE,
  can_receive_alerts   BOOLEAN NOT NULL DEFAULT TRUE,
  linked_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, parent_id)
);

-- Enforce at most ONE primary contact per student
CREATE UNIQUE INDEX IF NOT EXISTS uq_student_single_primary_parent
  ON public.student_parents(student_id)
  WHERE is_primary = TRUE;

-- 4. Alert Rules & Alert Delivery Logs
CREATE TABLE IF NOT EXISTS public.alert_rules (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                     TEXT NOT NULL DEFAULT 'Default Campus Rule',
  threshold_percent        NUMERIC(5,2) NOT NULL DEFAULT 75.00 CHECK (threshold_percent BETWEEN 10 AND 100),
  consecutive_absent_days  SMALLINT NOT NULL DEFAULT 3 CHECK (consecutive_absent_days BETWEEN 1 AND 30),
  frequency                alert_frequency NOT NULL DEFAULT 'instant',
  active                   BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.alert_logs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id     UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  parent_id      UUID NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
  type           alert_type NOT NULL,
  message        TEXT NOT NULL,
  channel        alert_channel NOT NULL,
  status         alert_delivery_status NOT NULL DEFAULT 'sent',
  sent_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Parent Contact & Link Audit Log
CREATE TABLE IF NOT EXISTS public.parent_audit_log (
  id             BIGSERIAL PRIMARY KEY,
  table_name     TEXT NOT NULL CHECK (table_name IN ('parents', 'student_parents')),
  record_ref     TEXT NOT NULL,
  action         audit_action NOT NULL,
  changed_by     UUID REFERENCES public.users(id) ON DELETE SET NULL,
  old_data       JSONB,
  new_data       JSONB,
  changed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_parents_phone ON public.parents(phone);
CREATE INDEX IF NOT EXISTS idx_student_parents_parent ON public.student_parents(parent_id);
CREATE INDEX IF NOT EXISTS idx_alert_logs_student ON public.alert_logs(student_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_alert_logs_parent ON public.alert_logs(parent_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_parent_audit_changed_at ON public.parent_audit_log(changed_at DESC);

-- 6. Audit Triggers for parents and student_parents
CREATE OR REPLACE FUNCTION public.audit_parent_changes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_actor UUID;
  v_ref   TEXT;
BEGIN
  v_actor := public.current_uid();
  IF TG_TABLE_NAME = 'parents' THEN
    v_ref := COALESCE(NEW.id::TEXT, OLD.id::TEXT);
  ELSE
    v_ref := COALESCE(NEW.student_id::TEXT, OLD.student_id::TEXT) || ':' || COALESCE(NEW.parent_id::TEXT, OLD.parent_id::TEXT);
  END IF;

  INSERT INTO public.parent_audit_log (table_name, record_ref, action, changed_by, old_data, new_data)
  VALUES (
    TG_TABLE_NAME,
    v_ref,
    TG_OP::audit_action,
    v_actor,
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE NULL END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_parents ON public.parents;
CREATE TRIGGER trg_audit_parents
  AFTER INSERT OR UPDATE OR DELETE ON public.parents
  FOR EACH ROW EXECUTE FUNCTION public.audit_parent_changes();

DROP TRIGGER IF EXISTS trg_audit_student_parents ON public.student_parents;
CREATE TRIGGER trg_audit_student_parents
  AFTER INSERT OR UPDATE OR DELETE ON public.student_parents
  FOR EACH ROW EXECUTE FUNCTION public.audit_parent_changes();

-- 7. Combined View: student_full_profile (student + linked parents + attendance %)
CREATE OR REPLACE VIEW public.student_full_profile AS
SELECT
  s.id AS student_id,
  s.student_uid,
  s.name AS student_name,
  s.roll_no,
  c.name AS course_name,
  c.department,
  s.year,
  s.phone AS student_phone,
  s.consent_given AS biometric_consent,
  ap.total_classes,
  ap.days_present,
  ap.days_late,
  ap.days_absent,
  ap.attendance_pct,
  (ap.total_classes > 0 AND ap.attendance_pct < 75.0) AS below_75,
  COALESCE(
    JSONB_AGG(
      JSONB_BUILD_OBJECT(
        'parent_id', p.id,
        'name', p.name,
        'phone', p.phone,
        'email', p.email,
        'relation', sp.relation,
        'occupation', p.occupation,
        'is_primary', sp.is_primary,
        'can_receive_alerts', sp.can_receive_alerts,
        'preferred_channel', p.preferred_channel,
        'language', p.language,
        'consent_given', p.consent_given
      )
      ORDER BY sp.is_primary DESC, sp.relation ASC
    ) FILTER (WHERE p.id IS NOT NULL),
    '[]'::JSONB
  ) AS parents
FROM public.students s
JOIN public.courses c ON c.id = s.course_id
LEFT JOIN public.attendance_percentage ap ON ap.student_id = s.id
LEFT JOIN public.student_parents sp ON sp.student_id = s.id
LEFT JOIN public.parents p ON p.id = sp.parent_id
GROUP BY
  s.id, s.student_uid, s.name, s.roll_no, c.name, c.department, s.year, s.phone,
  s.consent_given, ap.total_classes, ap.days_present, ap.days_late, ap.days_absent, ap.attendance_pct;

-- 8. Row Level Security for Parent Role, Teacher & Admin
ALTER TABLE public.parents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_parents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parent_audit_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_parent_of_student(p_student_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.student_parents sp
    JOIN public.parents p ON p.id = sp.parent_id
    WHERE sp.student_id = p_student_id
      AND p.user_id = public.current_uid()
  );
$$;

-- parents policies
CREATE POLICY parents_select_scoped ON public.parents
  FOR SELECT USING (
    public.is_admin()
    OR user_id = public.current_uid()
    OR EXISTS (
      SELECT 1
      FROM public.student_parents sp
      JOIN public.students s ON s.id = sp.student_id
      JOIN public.classes cl ON cl.course_id = s.course_id
      WHERE sp.parent_id = parents.id
        AND cl.teacher_id = public.current_uid()
    )
  );

CREATE POLICY parents_manage_admin_or_self ON public.parents
  FOR ALL USING (public.is_admin() OR user_id = public.current_uid())
  WITH CHECK (public.is_admin() OR user_id = public.current_uid());

-- student_parents policies
CREATE POLICY sp_select_scoped ON public.student_parents
  FOR SELECT USING (
    public.is_admin()
    OR public.is_parent_of_student(student_id)
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = student_parents.student_id AND s.user_id = public.current_uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.students s
      JOIN public.classes cl ON cl.course_id = s.course_id
      WHERE s.id = student_parents.student_id AND cl.teacher_id = public.current_uid()
    )
  );

CREATE POLICY sp_manage_admin ON public.student_parents
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Allow parents to view ONLY their linked children's students & attendance rows
CREATE POLICY students_select_parent ON public.students
  FOR SELECT USING (public.is_parent_of_student(id));

CREATE POLICY attendance_select_parent ON public.attendance
  FOR SELECT USING (public.is_parent_of_student(student_id));

-- alert_rules policies (readable to staff/admin, editable by admin)
CREATE POLICY alert_rules_select_staff ON public.alert_rules
  FOR SELECT USING (public.current_role_name() IN ('admin', 'teacher'));

CREATE POLICY alert_rules_manage_admin ON public.alert_rules
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- alert_logs policies (parents see their own alerts; teachers see their class students; admins see all)
CREATE POLICY alert_logs_select_scoped ON public.alert_logs
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.parents p
      WHERE p.id = alert_logs.parent_id AND p.user_id = public.current_uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.students s
      JOIN public.classes cl ON cl.course_id = s.course_id
      WHERE s.id = alert_logs.student_id AND cl.teacher_id = public.current_uid()
    )
  );

CREATE POLICY alert_logs_insert_staff ON public.alert_logs
  FOR INSERT WITH CHECK (public.current_role_name() IN ('admin', 'teacher'));

-- parent_audit_log readable by admins only
CREATE POLICY parent_audit_admin_only ON public.parent_audit_log
  FOR SELECT USING (public.is_admin());

-- 9. Default Alert Rule & Sample Parent Seed (with sibling sharing example)
INSERT INTO public.alert_rules (id, name, threshold_percent, consecutive_absent_days, frequency, active)
VALUES ('60000000-0000-4000-8000-000000000001', 'College Default Attendance Policy', 75.00, 3, 'instant', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.parents (id, name, phone, email, relation, occupation, preferred_channel, language, consent_given, consent_at) VALUES
  ('70000000-0000-4000-8000-000000000001', 'Rajesh Sharma', '9876543210', 'rajesh.sharma@example.com', 'father', 'Chartered Accountant', 'whatsapp', 'en', TRUE, now()),
  ('70000000-0000-4000-8000-000000000002', 'Sunita Sharma', '9876543211', 'sunita.sharma@example.com', 'mother', 'Teacher', 'sms', 'hi', TRUE, now()),
  ('70000000-0000-4000-8000-000000000003', 'Vikram Bhatia', '9811223344', 'vikram.bhatia@example.com', 'father', 'Business Owner', 'whatsapp', 'hi', TRUE, now())
ON CONFLICT (phone) DO NOTHING;

-- Sibling example: STU-2026-0001 and STU-2026-0002 share father Rajesh Sharma
INSERT INTO public.student_parents (student_id, parent_id, relation, is_primary, can_receive_alerts) VALUES
  ('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'father', TRUE, TRUE),
  ('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', 'mother', FALSE, TRUE),
  ('50000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001', 'father', TRUE, TRUE),
  ('50000000-0000-4000-8000-000000000020', '70000000-0000-4000-8000-000000000003', 'father', TRUE, TRUE)
ON CONFLICT (student_id, parent_id) DO NOTHING;
