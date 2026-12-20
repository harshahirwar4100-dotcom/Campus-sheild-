# CampusShield Security Specification

## 1. Data Invariants
1. A non-admin user can never assign or escalate themselves to `teacher` or `admin` in `/users/{uid}`.
2. PII (`email`, encrypted `phone`) and encrypted biometric face embeddings live strictly in `/studentPrivate/{uid}`, readable only by the owning student or a verified admin.
3. Every `/attendanceLogs/{logId}` entry has a deterministic ID (`{courseId}_{date}_{studentUid}`) preventing duplicate marking for the same student, course, and calendar day.
4. Students can only create attendance logs for themselves when `verificationMethod == 'face_liveness'`, `livenessPassed == true`, and `markedByUid == request.auth.uid`.
5. Only teachers or admins may edit/correct an existing attendance log or create manual attendance records.
6. Every timestamp (`createdAt`, `markedAt`, `updatedAt`) is strictly checked against `request.time`.
7. Every list query enforces `resource.data` ownership or RBAC constraints directly in Firestore rules.
8. Every write validates `email_verified == true` and enforces exact schema keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) with `.size()` limits on all strings.

## 2. The Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Privilege escalation on signup**: Student creates `/users/stu1` with `{ role: "admin" }`.
2. **Role tampering on update**: Student updates `/users/stu1` changing `{ role: "teacher" }`.
3. **Shadow field injection**: User creates `/users/stu1` with extra key `{ isVerified: true }`.
4. **Cross-user PII read**: Student A reads `/studentPrivate/stuB`.
5. **Fake email spoof**: Token `{ email: "harshahirwar4100@gmail.com", email_verified: false }` attempts admin update.
6. **Impersonated attendance scan**: Student A creates `/attendanceLogs/CS101_2026-12-19_stuB` with `studentUid: "stuB"`.
7. **Bypassed liveness check**: Student creates `/attendanceLogs/CS101_2026-12-19_stuA` with `livenessPassed: false`.
8. **Student self-correction**: Student updates `/attendanceLogs/CS101_2026-12-19_stuA` changing `status` to `"present"`.
9. **Spoofed timestamp**: Student creates `/attendanceLogs/...` with client-provided `markedAt: "2020-01-01T00:00:00Z"`.
10. **Oversized ID poisoning**: Write to `/courses/` with 300-character ID containing special characters.
11. **Cross-user notification read**: Student A lists `/notifications` without `where('recipientUid', '==', 'stuA')`.
12. **Unauthorized geofence override**: Student updates `/campusSettings/default` expanding `geofenceRadiusMeters` to `999999`.

## 3. Master Source of Truth
- Verified initial admin email: `harshahirwar4100@gmail.com` (`request.auth.token.email_verified == true`).
- Role lookup source of truth: `/users/{request.auth.uid}.data.role`.
- Course existence verified on attendance log creation via `exists(/databases/$(database)/documents/courses/$(incoming().courseId))`.
