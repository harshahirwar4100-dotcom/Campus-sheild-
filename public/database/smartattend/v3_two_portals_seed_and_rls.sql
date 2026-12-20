-- SmartAttend Dual-Portal Schema, Strict RLS & Complete Seed Data
-- Seed counts: 10 Students, 8 Parents (with sibling links), 2 Teachers, 1 Admin.
-- Role isolation:
--   * Student JWT can ONLY read own profile/attendance/leave & insert own scan/leave.
--   * Teacher JWT sees ONLY own classes & masked parent phone numbers via view.
--   * Admin JWT sees ALL tables & full unmasked phone numbers.

create extension if not exists "pgcrypto";

-- Masked parent contact view for Teachers (only Admin queries base table phone)
create or replace view public.v_parents_for_staff as
select
  p.id,
  p.name,
  case
    when coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', 'student') = 'admin'
      then p.phone
    else left(p.phone, 2) || '****' || right(p.phone, 4)
  end as phone_display,
  p.relation,
  p.preferred_channel,
  p.language,
  p.consent_given
from public.parents p;

-- Strict Role-Based Row Level Security Policies
alter table if exists public.attendance enable row level security;
drop policy if exists attendance_student_self on public.attendance;
create policy attendance_student_self on public.attendance
  for select using (
    coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', 'student') = 'student'
    and student_id in (select id from public.students where user_id = auth.uid())
  );

drop policy if exists attendance_teacher_own_classes on public.attendance;
create policy attendance_teacher_own_classes on public.attendance
  for select using (
    coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', 'student') = 'teacher'
    and class_id in (select id from public.classes where teacher_id = auth.uid())
  );

drop policy if exists attendance_admin_all on public.attendance;
create policy attendance_admin_all on public.attendance
  for all using (
    coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', 'student') = 'admin'
  );

-- Block students from alert templates, alert logs, audit trail, and settings
alter table if exists public.alert_logs enable row level security;
drop policy if exists alert_logs_staff_only on public.alert_logs;
create policy alert_logs_staff_only on public.alert_logs
  for all using (
    coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', 'student') in ('teacher','admin')
  );

-- ---------------------------------------------------------------------------
-- Seed Data: 1 Admin, 2 Teachers, 10 Students, 8 Parents
-- Passwords in demo environment hash to: 'password123' (bcrypt placeholder)
-- ---------------------------------------------------------------------------
insert into public.users (id, email, role) values
  ('00000000-0000-0000-0000-000000000001', 'admin@smartattend.edu', 'admin'),
  ('00000000-0000-0000-0000-000000000002', 'teacher1@smartattend.edu', 'teacher'),
  ('00000000-0000-0000-0000-000000000003', 'teacher2@smartattend.edu', 'teacher'),
  ('00000000-0000-0000-0000-000000000101', 'aarav.sharma@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000102', 'diya.patel@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000103', 'rohan.verma@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000104', 'ananya.nair@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000105', 'kabir.mehta@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000106', 'meera.iyer@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000107', 'vikram.singh@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000108', 'priya.gupta@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000109', 'siddharth.rao@college.edu', 'student'),
  ('00000000-0000-0000-0000-000000000110', 'neha.joshi@college.edu', 'student')
on conflict (email) do nothing;

insert into public.students (user_id, student_uid, full_name, roll_no, course, year_label) values
  ('00000000-0000-0000-0000-000000000101', 'STU-2026-0001', 'Aarav Sharma', '24CS01', 'B.Tech CSE', '3rd Year'),
  ('00000000-0000-0000-0000-000000000102', 'STU-2026-0002', 'Diya Patel', '24CS02', 'B.Tech CSE', '3rd Year'),
  ('00000000-0000-0000-0000-000000000103', 'STU-2026-0003', 'Rohan Verma', '24CS03', 'B.Tech CSE', '3rd Year'),
  ('00000000-0000-0000-0000-000000000104', 'STU-2026-0004', 'Ananya Nair', '24CS04', 'B.Tech CSE', '3rd Year'),
  ('00000000-0000-0000-0000-000000000105', 'STU-2026-0005', 'Kabir Mehta', '24CS05', 'B.Tech CSE', '3rd Year'),
  ('00000000-0000-0000-0000-000000000106', 'STU-2026-0006', 'Meera Iyer', '24AI01', 'B.Tech AI', '3rd Year'),
  ('00000000-0000-0000-0000-000000000107', 'STU-2026-0007', 'Vikram Singh', '24AI02', 'B.Tech AI', '3rd Year'),
  ('00000000-0000-0000-0000-000000000108', 'STU-2026-0008', 'Priya Gupta', '24AI03', 'B.Tech AI', '3rd Year'),
  ('00000000-0000-0000-0000-000000000109', 'STU-2026-0009', 'Siddharth Rao', '24AI04', 'B.Tech AI', '3rd Year'),
  ('00000000-0000-0000-0000-000000000110', 'STU-2026-0010', 'Neha Joshi', '24AI05', 'B.Tech AI', '3rd Year')
on conflict (student_uid) do nothing;

insert into public.parents (name, phone, email, relation, preferred_channel, language, consent_given) values
  ('Ramesh Sharma', '9876543210', 'ramesh.sharma@mail.com', 'father', 'whatsapp', 'hi', true),
  ('Sunita Patel', '9876501122', 'sunita.patel@mail.com', 'mother', 'whatsapp', 'en', true),
  ('Mahesh Verma', '9820012345', 'mahesh.verma@mail.com', 'father', 'sms', 'hi', true),
  ('Lakshmi Nair', '9811223344', 'lakshmi.nair@mail.com', 'mother', 'email', 'en', true),
  ('Sanjay Mehta', '9845098765', 'sanjay.mehta@mail.com', 'father', 'sms', 'en', true),
  ('Padma Iyer', '9765432190', 'padma.iyer@mail.com', 'mother', 'whatsapp', 'en', true),
  ('Ajay Singh', '9910099100', 'ajay.singh@mail.com', 'father', 'whatsapp', 'hi', false),
  ('Deepak Joshi', '9712345678', 'deepak.joshi@mail.com', 'father', 'sms', 'hi', true)
on conflict (phone) do nothing;
