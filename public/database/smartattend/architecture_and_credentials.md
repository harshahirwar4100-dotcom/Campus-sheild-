# SmartAttend — Two-Portal Architecture & Demo Credentials

## 1. Folder Structure
```text
src/
├── App.tsx                                    # Root router, role guards, AccessDenied gate & idle timeout
├── lib/
│   ├── portalAuth.ts                          # Dual-portal session, rate limiter, phone masking & seed data
│   ├── alertService.ts                        # WhatsApp Business API / MSG91 SMS adapter, EN/HI templates, dedup
│   ├── deviceService.ts                       # One-device-per-student binding & shared-device alerts
│   ├── offlineQueue.ts                        # AES-GCM IndexedDB queue (24h expiry + auto-sync)
│   ├── faceEngine.ts                          # Liveness + anti-spoof sharpness/glare/mask hints
│   ├── geofence.ts                            # Campus radius check + mock GPS heuristics
│   └── enterpriseService.ts                   # DPDP consents, edit timelines, leaves, holidays, QR & audit
└── components/
    ├── portals/
    │   ├── StudentLogin.tsx                   # Portal 1 login: Student ID + password + OTP
    │   ├── StaffLogin.tsx                     # Portal 2 login (/staff): Email + password + 2FA OTP
    │   ├── StudentPortalShell.tsx             # Mobile-first bottom tabs (Home, Scan, Leave, History, Profile)
    │   ├── StaffPortalShell.tsx               # Web left sidebar (Dashboard..Settings) + bell badge
    │   └── AccessDenied.tsx                   # Clean block screen if Student opens /staff
    └── staff/
        ├── StaffLiveClassView.tsx             # Live class roster, rotating QR, mandatory-reason edits, suspicious scans
        ├── StaffWarningsAndAnalytics.tsx      # Risk bands (85+/75-85/<75), Warning Center, charts & defaulter export
        └── StaffParentAlerts.tsx              # Bulk WhatsApp/SMS, editable templates, preview, delivery log & retry
```

## 2. Routes & Role Guards
- `/` — **Student App** (`student` role only). Students cannot open staff views, edit attendance, see classmates, or touch parent alert controls.
- `/staff` — **Teacher / Admin Panel** (`teacher` and `admin` roles only).
  - If a signed-in **student** opens `/staff`, `App.tsx` renders `<AccessDenied />`.
  - **Teacher** sees ONLY own assigned classes and masked parent/student phone numbers (`98****3210`).
  - **Admin** sees ALL classes, full phone numbers, Settings, Geofence map, Backup status, and Audit Trail.
- **Session Timeout**: 30 min idle timeout (Student) / 15 min idle timeout (Staff).
- **Rate Limit**: 5 failed login attempts trigger a 60-second lockout.

## 3. Demo Login Credentials (All passwords: `password123`)

| Role | Portal URL | Login ID / Email | Demo OTP | Notes |
| --- | --- | --- | --- | --- |
| **Admin** | `/staff` | `admin@smartattend.edu` | `998877` | Full access, unmasked phones, Settings & Audit |
| **Teacher 1** | `/staff` | `teacher1@smartattend.edu` | `112233` | CS301 & CS304 only, masked phones |
| **Teacher 2** | `/staff` | `teacher2@smartattend.edu` | `445566` | AI308 & AI310 only, masked phones |
| **Student 1** | `/` | `STU-2026-0001` | `482910` | Aarav Sharma (68%, 3 consecutive absences) |
| **Student 2** | `/` | `STU-2026-0002` | `482910` | Diya Patel (92%, healthy) |
| **Students 3–10** | `/` | `STU-2026-0003` .. `STU-2026-0010` | `482910` | Full 10-student seeded cohort |

*(Real Google SSO continues to connect to Firebase Auth & live Firestore alongside the demo accounts.)*

## 4. WhatsApp / SMS Provider Integration
In production, route `dispatchParentAlert()` (`src/lib/alertService.ts`) through a server endpoint (`POST /api/v1/alerts/dispatch`) keeping `WHATSAPP_TOKEN`, `MSG91_AUTH_KEY`, and `RESEND_API_KEY` inside server environment variables. The client preview simulates delivery (`sent` / `failed` / `read`), consent/opt-out blocking, daily duplicate prevention, and retry.
