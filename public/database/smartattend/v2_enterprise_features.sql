-- SmartAttend v2 Enterprise Features (PostgreSQL / Supabase)
-- Includes: Anti-proxy columns, DPDP Act 2023 Consents, Attendance Edit History,
-- Device Bindings & Change Requests, Leave Requests, Timetable, Holidays,
-- Manual Approval Queue, Admin Audit Trail, Retention Policy, and RLS Policies.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Anti-proxy columns on attendance table
-- ---------------------------------------------------------------------------
alter table if exists public.attendance
  add column if not exists liveness_passed boolean not null default false,
  add column if not exists liveness_challenge text check (liveness_challenge in ('blink','turn_left','turn_right','smile','head_turn','manual')),
  add column if not exists anti_spoof_score numeric(5,2) check (anti_spoof_score between 0 and 100),
  add column if not exists latitude numeric(9,6),
  add column if not exists longitude numeric(9,6),
  add column if not exists distance_meters integer check (distance_meters >= 0),
  add column if not exists mock_location_flag boolean not null default false,
  add column if not exists device_id text,
  add column if not exists risk_score numeric(5,2) not null default 0 check (risk_score between 0 and 100),
  add column if not exists risk_flags text[] not null default '{}',
  add column if not exists verification_method text not null default 'face_liveness'
    check (verification_method in ('face_liveness','qr','offline_sync','manual_teacher','manual_admin','manual_approved')),
  add column if not exists offline_synced boolean not null default false,
  add column if not exists edited_count integer not null default 0,
  add column if not exists last_edit_reason text check (last_edit_reason in ('camera_failure','late_entry','medical','official_duty','other'));

create index if not exists idx_attendance_risk_score on public.attendance (risk_score desc) where risk_score >= 30;
create index if not exists idx_attendance_device_id on public.attendance (device_id);

-- ---------------------------------------------------------------------------
-- 2. DPDP Act 2023 Consent Ledger
-- ---------------------------------------------------------------------------
create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  student_uid text not null,
  policy_version text not null default 'DPDP-2023-v1',
  purpose text not null default 'Campus biometric attendance verification only',
  retention_days_after_exit integer not null default 90 check (retention_days_after_exit between 1 and 730),
  is_minor boolean not null default false,
  guardian_name text,
  guardian_relation text,
  accepted boolean not null,
  withdrawn_at timestamptz,
  accepted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_consents_user on public.consents(user_id);

-- ---------------------------------------------------------------------------
-- 3. Immutable Attendance Edit Timeline
-- ---------------------------------------------------------------------------
create table if not exists public.attendance_edits (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.attendance(id) on delete cascade,
  student_uid text not null,
  course_code text not null,
  previous_status text not null,
  new_status text not null check (new_status in ('present','late','absent','excused','leave')),
  reason text not null check (reason in ('camera_failure','late_entry','medical','official_duty','other')),
  note text not null default '',
  edited_by uuid not null references public.users(id),
  edited_at timestamptz not null default now()
);

create index if not exists idx_attendance_edits_log on public.attendance_edits(attendance_id, edited_at desc);

-- ---------------------------------------------------------------------------
-- 4. One-Device-Per-Student Binding & Admin Change Approval
-- ---------------------------------------------------------------------------
create table if not exists public.device_bindings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  device_id text not null,
  platform text not null default 'web',
  label text,
  shared_device_flag boolean not null default false,
  bound_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists idx_device_bindings_device on public.device_bindings(device_id);

create table if not exists public.device_change_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  old_device_id text not null,
  new_device_id text not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. Leave Requests (Excluded from Absence & Attendance %)
-- ---------------------------------------------------------------------------
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  student_uid text not null,
  course_code text not null default 'ALL',
  start_date date not null,
  end_date date not null,
  days_count integer generated always as ((end_date - start_date) + 1) stored,
  leave_type text not null check (leave_type in ('medical','personal','event')),
  reason text not null,
  attachment_url text,
  status text not null default 'pending_teacher'
    check (status in ('pending_teacher','pending_admin','approved','rejected')),
  approver_note text,
  reviewed_by uuid references public.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint chk_leave_dates check (end_date >= start_date)
);

-- ---------------------------------------------------------------------------
-- 6. Timetable & Holiday Calendar
-- ---------------------------------------------------------------------------
create table if not exists public.timetable (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  start_time time not null,
  end_time time not null,
  scan_window_before_min integer not null default 5,
  scan_window_after_min integer not null default 15,
  room text not null default ''
);

create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null unique,
  title text not null,
  kind text not null default 'holiday' check (kind in ('holiday','exam','no_class')),
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 7. Manual Approval Queue (Fallback after 3 Failed Face Attempts)
-- ---------------------------------------------------------------------------
create table if not exists public.manual_approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  attendance_date date not null default current_date,
  reason text not null,
  selfie_storage_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 8. Filterable Admin Audit Trail (Append-Only)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users(id),
  actor_role text not null,
  category text not null check (category in ('security','attendance','consent','leave','settings','device','export')),
  action text not null,
  target_ref text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);

-- ---------------------------------------------------------------------------
-- 9. Automated Biometric Purge / DPDP Retention Function
-- ---------------------------------------------------------------------------
create or replace function public.purge_withdrawn_biometrics()
returns integer language plpgsql security definer as $$
declare
  purged_count integer;
begin
  update public.students s
  set face_embeddings_encrypted = null,
      face_enrolled = false,
      updated_at = now()
  from public.consents c
  where c.user_id = s.user_id
    and c.withdrawn_at is not null
    and s.face_enrolled = true;
  get diagnostics purged_count = row_count;
  return purged_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Row Level Security (RLS) Policies
-- ---------------------------------------------------------------------------
alter table public.consents enable row level security;
alter table public.attendance_edits enable row level security;
alter table public.device_bindings enable row level security;
alter table public.device_change_requests enable row level security;
alter table public.leave_requests enable row level security;
alter table public.timetable enable row level security;
alter table public.holidays enable row level security;
alter table public.manual_approvals enable row level security;
alter table public.audit_logs enable row level security;

-- Helper assuming JWT claim app_role
create or replace function public.current_role_claim()
returns text language sql stable as $$
  select coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', 'student');
$$;

create policy consents_self_or_admin on public.consents
  for all using (auth.uid() = user_id or public.current_role_claim() = 'admin');

create policy attendance_edits_read on public.attendance_edits
  for select using (true);
create policy attendance_edits_staff_insert on public.attendance_edits
  for insert with check (public.current_role_claim() in ('teacher','admin'));

create policy device_bindings_self_or_staff on public.device_bindings
  for select using (auth.uid() = user_id or public.current_role_claim() in ('teacher','admin'));
create policy device_bindings_self_insert on public.device_bindings
  for insert with check (auth.uid() = user_id);
create policy device_bindings_admin_update on public.device_bindings
  for update using (public.current_role_claim() = 'admin');

create policy device_change_self_or_admin on public.device_change_requests
  for all using (auth.uid() = user_id or public.current_role_claim() = 'admin');

create policy leave_requests_self_or_staff on public.leave_requests
  for select using (auth.uid() = user_id or public.current_role_claim() in ('teacher','admin'));
create policy leave_requests_self_insert on public.leave_requests
  for insert with check (auth.uid() = user_id);
create policy leave_requests_staff_update on public.leave_requests
  for update using (public.current_role_claim() in ('teacher','admin'));

create policy timetable_read_all on public.timetable for select using (true);
create policy timetable_admin_write on public.timetable for all using (public.current_role_claim() = 'admin');

create policy holidays_read_all on public.holidays for select using (true);
create policy holidays_admin_write on public.holidays for all using (public.current_role_claim() = 'admin');

create policy manual_approvals_self_or_staff on public.manual_approvals
  for select using (auth.uid() = user_id or public.current_role_claim() in ('teacher','admin'));
create policy manual_approvals_self_insert on public.manual_approvals
  for insert with check (auth.uid() = user_id);
create policy manual_approvals_staff_update on public.manual_approvals
  for update using (public.current_role_claim() in ('teacher','admin'));

create policy audit_logs_admin_read on public.audit_logs
  for select using (public.current_role_claim() = 'admin');
create policy audit_logs_insert on public.audit_logs
  for insert with check (auth.uid() is not null);

-- ---------------------------------------------------------------------------
-- 11. Sample Seed Data (Holidays 2026)
-- ---------------------------------------------------------------------------
insert into public.holidays (holiday_date, title, kind) values
  ('2026-01-26', 'Republic Day', 'holiday'),
  ('2026-08-15', 'Independence Day', 'holiday'),
  ('2026-10-02', 'Gandhi Jayanti', 'holiday'),
  ('2026-12-10', 'Semester Final Exams', 'exam')
on conflict (holiday_date) do nothing;
