-- ============================================================================
-- SmartAttend — Seed Data (Courses, Staff, 20 Students, Embeddings, Attendance)
-- Note: Replace 'SMARTATTEND_DEMO_VAULT_KEY' with a Supabase Vault secret in prod.
-- ============================================================================

BEGIN;

-- 1. Courses
INSERT INTO public.courses (id, code, name, department) VALUES
  ('10000000-0000-4000-8000-000000000001', 'BTECH-CS', 'B.Tech Computer Science', 'Computer Science'),
  ('10000000-0000-4000-8000-000000000002', 'BTECH-AI', 'B.Tech AI & Data Science', 'AI & Data Science'),
  ('10000000-0000-4000-8000-000000000003', 'BTECH-IT', 'B.Tech Information Technology', 'Information Tech')
ON CONFLICT (code) DO NOTHING;

-- 2. Admin & Teachers
INSERT INTO public.users (id, email, password_hash, role) VALUES
  ('20000000-0000-4000-8000-000000000001', 'admin@smartattend.edu', crypt('ChangeMe-Admin!2026', gen_salt('bf', 10)), 'admin'),
  ('20000000-0000-4000-8000-000000000002', 'mehta.cs@smartattend.edu', crypt('ChangeMe-Prof!2026', gen_salt('bf', 10)), 'teacher'),
  ('20000000-0000-4000-8000-000000000003', 'kapoor.ai@smartattend.edu', crypt('ChangeMe-Prof!2026', gen_salt('bf', 10)), 'teacher')
ON CONFLICT (email) DO NOTHING;

-- 3. Classes
INSERT INTO public.classes (id, course_id, subject, teacher_id, schedule, room) VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Data Structures & Algorithms', '20000000-0000-4000-8000-000000000002', 'Mon, Wed, Fri · 09:00 AM', 'Block A · 204'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Database Management Systems', '20000000-0000-4000-8000-000000000002', 'Tue, Thu · 11:00 AM', 'Lab 03 · 112'),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'Machine Learning Foundations', '20000000-0000-4000-8000-000000000003', 'Mon, Thu · 02:00 PM', 'Block C · 310'),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000003', 'Web Engineering Studio', '20000000-0000-4000-8000-000000000003', 'Tue, Fri · 10:00 AM', 'Block B · 108')
ON CONFLICT (id) DO NOTHING;

-- 4. Seed 20 Students (Users + Students + Encrypted Embeddings + Attendance)
DO $$
DECLARE
  v_names TEXT[] := ARRAY[
    'Aarav Sharma', 'Ananya Verma', 'Rohan Kulkarni', 'Priya Nair', 'Kabir Patel',
    'Ishita Gupta', 'Vihaan Reddy', 'Diya Menon', 'Arjun Singh', 'Meera Joshi',
    'Siddharth Rao', 'Kavya Iyer', 'Aditya Deshmukh', 'Sneha Bansal', 'Karan Malhotra',
    'Neha Choudhary', 'Pranav Tiwari', 'Riya Sen', 'Devansh Mishra', 'Tanvi Bhatia'
  ];
  v_idx INTEGER;
  v_uid UUID;
  v_stu_id UUID;
  v_course_id UUID;
  v_class_id UUID;
  v_student_code TEXT;
  v_roll TEXT;
  v_email TEXT;
  v_day INTEGER;
  v_date DATE;
  v_status attendance_status;
  v_fake_vec FLOAT8[];
  v_vec_text TEXT;
  v_present_threshold FLOAT8;
BEGIN
  FOR v_idx IN 1..20 LOOP
    v_uid := ('40000000-0000-4000-8000-' || LPAD(v_idx::TEXT, 12, '0'))::UUID;
    v_stu_id := ('50000000-0000-4000-8000-' || LPAD(v_idx::TEXT, 12, '0'))::UUID;
    v_student_code := 'STU-2026-' || LPAD(v_idx::TEXT, 4, '0');
    v_roll := '26CS' || LPAD(v_idx::TEXT, 3, '0');
    v_email := LOWER(REPLACE(v_names[v_idx], ' ', '.')) || '@student.smartattend.edu';

    v_course_id := CASE
      WHEN v_idx <= 10 THEN '10000000-0000-4000-8000-000000000001'::UUID
      WHEN v_idx <= 15 THEN '10000000-0000-4000-8000-000000000002'::UUID
      ELSE '10000000-0000-4000-8000-000000000003'::UUID
    END;

    v_class_id := CASE
      WHEN v_idx <= 10 THEN '30000000-0000-4000-8000-000000000001'::UUID
      WHEN v_idx <= 15 THEN '30000000-0000-4000-8000-000000000003'::UUID
      ELSE '30000000-0000-4000-8000-000000000004'::UUID
    END;

    INSERT INTO public.users (id, email, password_hash, role)
    VALUES (v_uid, v_email, crypt('StudentPass!2026', gen_salt('bf', 8)), 'student')
    ON CONFLICT (email) DO NOTHING;

    INSERT INTO public.students (
      id, student_uid, user_id, name, roll_no, course_id, year, phone, photo_url, consent_given, consent_at
    ) VALUES (
      v_stu_id,
      v_student_code,
      v_uid,
      v_names[v_idx],
      v_roll,
      v_course_id,
      CASE WHEN v_idx % 3 = 0 THEN 2 ELSE 3 END,
      '+91-98000-' || LPAD((1000 + v_idx)::TEXT, 5, '0'),
      NULL,
      TRUE,
      now() - ((30 - v_idx) || ' days')::INTERVAL
    )
    ON CONFLICT (student_uid) DO NOTHING;

    -- Generate deterministic 128-dim encrypted placeholder embedding (no raw image stored)
    SELECT ARRAY_AGG(ROUND((SIN((v_idx * 13 + g) * 0.17))::NUMERIC, 5)::FLOAT8)
    INTO v_fake_vec
    FROM generate_series(1, 128) AS g;
    v_vec_text := '[' || ARRAY_TO_STRING(v_fake_vec, ',') || ']';

    INSERT INTO public.face_embeddings (
      student_id, encrypted_embedding, embedding, embedding_sha256, key_version
    ) VALUES (
      v_stu_id,
      pgp_sym_encrypt(v_vec_text, 'SMARTATTEND_DEMO_VAULT_KEY'),
      v_vec_text::vector(128),
      ENCODE(digest(v_vec_text, 'sha256'), 'hex'),
      1
    );

    -- Students 16..20 deliberately have lower attendance (<75%) to populate low_attendance_list
    v_present_threshold := CASE WHEN v_idx >= 16 THEN 0.58 ELSE 0.88 END;

    -- Seed 16 recent weekdays of attendance
    FOR v_day IN 0..15 LOOP
      v_date := (DATE_TRUNC('month', CURRENT_DATE)::DATE) + v_day;
      IF EXTRACT(ISODOW FROM v_date) IN (6, 7) THEN
        CONTINUE;
      END IF;

      IF (((v_idx * 7 + v_day * 11) % 100)::FLOAT8 / 100.0) <= v_present_threshold THEN
        v_status := CASE WHEN (v_idx + v_day) % 9 = 0 THEN 'late'::attendance_status ELSE 'present'::attendance_status END;
      ELSE
        v_status := 'absent'::attendance_status;
      END IF;

      INSERT INTO public.attendance (
        student_id, class_id, date, check_in_time, status, method, liveness_passed, latitude, longitude, device_id
      ) VALUES (
        v_stu_id,
        v_class_id,
        v_date,
        v_date + TIME '09:08:00' + ((v_idx % 12) || ' minutes')::INTERVAL,
        v_status,
        CASE WHEN v_status = 'absent' THEN 'manual'::attendance_method ELSE 'face'::attendance_method END,
        v_status <> 'absent',
        28.6139 + (v_idx * 0.00003),
        77.2090 + (v_idx * 0.00003),
        'dev-android-' || LPAD(v_idx::TEXT, 3, '0')
      )
      ON CONFLICT (student_id, class_id, date) DO NOTHING;
    END LOOP;

    -- Welcome notification + shortage alert for students below 75%
    INSERT INTO public.notifications (user_id, type, message, read) VALUES (
      v_uid,
      'enrollment_complete',
      'Encrypted face profile enrolled for ' || v_student_code || '.',
      TRUE
    );

    IF v_idx >= 16 THEN
      INSERT INTO public.notifications (user_id, type, message, read) VALUES (
        v_uid,
        'shortage_alert',
        'Attendance is below 75%. Attend upcoming classes consistently to stay eligible for exams.',
        FALSE
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
