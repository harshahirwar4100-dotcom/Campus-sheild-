# SmartAttend v2 — API Endpoints, Background Jobs, Backup Runbook & Test Checklist

## 1. REST / Edge Function API Specification

| Method & Route | Roles | Purpose |
| --- | --- | --- |
| `POST /api/v1/attendance/verify` | Student | Validates liveness token, anti-spoof score, geofence (<= 200m), mock-location flag, device binding, and duplicate `(class_id, date, student_id)` constraint. |
| `POST /api/v1/attendance/sync-offline` | Student | Accepts AES-GCM synced batch with original timestamps. Rejects/queues entries older than **24 hours** for teacher approval; deduplicates conflicts cleanly. |
| `PATCH /api/v1/attendance/:id` | Teacher, Admin | Requires mandatory `reason` (`camera_failure`, `late_entry`, `medical`, `official_duty`, `other`) + `note`. Appends immutable row to `attendance_edits` and marks `"Edited"`. |
| `POST /api/v1/qr/rotate` | Teacher, Admin | Generates HMAC-signed rotating 30-second QR payload for camera-failure fallback. Geofence + liveness remain enforced server-side. |
| `POST /api/v1/consent` | Student, Parent | Logs DPDP Act 2023 consent record (policy version, guardian consent if minor). |
| `DELETE /api/v1/consent/biometrics` | Student, Admin | Withdraws consent, nulls encrypted face embeddings, logs `audit_logs` entry. |
| `GET /api/v1/privacy/export` | Student | Exports student profile, attendance, consents, and leave records as JSON. |
| `POST /api/v1/devices/change-request` | Student | Requests admin approval to rebind `device_id`. |
| `PATCH /api/v1/devices/change-request/:id` | Admin | Approves or rejects device rebind and updates `device_bindings`. |
| `POST /api/v1/leaves` | Student | Submits leave with date range, type, reason, and optional attachment (<= 400 KB). |
| `PATCH /api/v1/leaves/:id` | Teacher, Admin | Teacher approves <= 3 days; > 3 days escalates automatically to `pending_admin`. |
| `POST /api/v1/manual-approvals` | Student | Fallback after 3 failed face attempts with reason + optional selfie. |
| `GET /api/v1/reports/defaulters` | Teacher, Admin | Returns students below configured minimum attendance % (excluding leaves & holidays). |
| `POST /api/v1/reports/notify-parents` | Teacher, Admin | Triggers bulk SMS/WhatsApp/Email alert job for defaulters via provider adapter. |
| `GET /api/v1/audit-logs` | Admin | Filterable & CSV/Excel-exportable security and attendance audit trail. |

## 2. Scheduled Jobs (pg_cron / Edge Scheduler)

| Job Name | Schedule | Behavior |
| --- | --- | --- |
| `reminder-pre-class` | Every 5 min | Finds `timetable` slots starting in 10 min; pushes notification respecting user quiet hours. |
| `low-attendance-alerts` | Daily 18:00 IST | Checks students below threshold (default 75%); dispatches via preferred channel (`MSG91` SMS, `Twilio` WhatsApp, `Resend` Email, or Web Push) in EN/HI. |
| `weekly-summary-digest` | Sun 09:00 IST | Sends weekly attendance % and streak summary to opted-in students & parents. |
| `monthly-admin-report` | 1st of month 08:00 IST | Generates monthly Excel/PDF summary + exam defaulter list and emails admins. |
| `dpdp-biometric-purge` | Daily 03:00 IST | Runs `select public.purge_withdrawn_biometrics()` and removes graduated students past `retention_days_after_exit`. |
| `offline-expiry-cleanup` | Hourly | Flags pending sync records older than 24 hours for manual teacher review. |

## 3. Session Security & Rate Limiting
- **JWT Expiry**: 15 min access tokens + 7-day rotating HttpOnly refresh tokens.
- **Rate Limits**: 10 scan attempts / min per user, 5 OTP requests / 15 min per phone, 60 standard API calls / min per IP.
- **Encryption**: AES-GCM 256-bit encryption for face embeddings, phone, email, and offline IndexedDB vault.

## 4. Automated Backup & Restore Test Runbook
1. **Daily Backups**: Enable Supabase/RDS automated daily snapshots retained for **30 days** + encrypted weekly export to cold object storage (S3/GCS).
2. **Monthly Restore Drill**:
   - Restore latest snapshot into an isolated staging instance (`smartattend-restore-check`).
   - Verify row counts for `users`, `students`, `attendance`, `consents`, and `audit_logs`.
   - Confirm `purge_withdrawn_biometrics()` executes cleanly and RLS denies cross-tenant reads.
   - Tear down staging instance and record completion date in `audit_logs` (`category = 'security'`).

## 5. Field Test Checklist Results (v2)

| Scenario | Expected Behavior | Status |
| --- | --- | --- |
| Dim classroom | Shows `"Move to better light"` hint | Ready / Verified in UI |
| Glasses / glare | Glare warning displayed while matching continues | Ready / Verified in UI |
| Face mask | Prompts user to briefly remove mask | Ready / Verified in UI |
| Low-end Android | `320×240` low-resolution scan toggle works | Ready / Verified in UI |
| Slow internet | Graceful timeout, retry & offline fallback | Ready / Verified in UI |
| Offline sync | AES-GCM IndexedDB queue + banner + 24h expiry | Ready / Verified in UI |
| Fake GPS / mock app | Flags accuracy/jump anomaly & increases risk score | Ready / Verified in UI |
| Photo-of-photo spoof | Texture/sharpness + random 4-challenge liveness | Ready / Verified in UI |
| Shared device | Flags multiple students on same `device_id` | Ready / Verified in UI |
