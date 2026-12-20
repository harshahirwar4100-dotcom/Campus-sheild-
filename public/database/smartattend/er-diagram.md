# SmartAttend — PostgreSQL / Supabase ER Diagram

```mermaid
erDiagram
    USERS ||--o| STUDENTS : "has profile"
    USERS ||--o{ CLASSES : "teaches"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ ATTENDANCE_AUDIT_LOG : "changed_by"

    COURSES ||--o{ STUDENTS : "enrolls"
    COURSES ||--o{ CLASSES : "contains"

    STUDENTS ||--o{ FACE_EMBEDDINGS : "stores encrypted"
    STUDENTS ||--o{ ATTENDANCE : "logs"

    CLASSES ||--o{ ATTENDANCE : "records"
    ATTENDANCE ||--o{ ATTENDANCE_AUDIT_LOG : "audited by"

    USERS {
        uuid id PK
        text email UK
        text password_hash
        user_role role
        timestamptz created_at
    }

    COURSES {
        uuid id PK
        text code UK
        text name
        text department
        timestamptz created_at
    }

    STUDENTS {
        uuid id PK
        text student_uid UK "e.g. STU-2026-0001"
        uuid user_id FK
        text name
        text roll_no UK
        uuid course_id FK
        smallint year
        text phone
        text photo_url
        boolean consent_given
        timestamptz consent_at
    }

    FACE_EMBEDDINGS {
        uuid id PK
        uuid student_id FK
        bytea encrypted_embedding "PGP encrypted"
        vector_128 embedding "pgvector HNSW"
        text embedding_sha256
        smallint key_version
        timestamptz created_at
    }

    CLASSES {
        uuid id PK
        uuid course_id FK
        text subject
        uuid teacher_id FK
        text schedule
        text room
    }

    ATTENDANCE {
        uuid id PK
        uuid student_id FK "UQ(student,class,date)"
        uuid class_id FK "UQ(student,class,date)"
        date date "UQ(student,class,date)"
        timestamptz check_in_time
        attendance_status status "present/absent/late"
        attendance_method method "face/manual"
        boolean liveness_passed
        float latitude
        float longitude
        text device_id
    }

    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        notification_type type
        text message
        boolean read
        timestamptz created_at
    }

    ATTENDANCE_AUDIT_LOG {
        bigserial id PK
        uuid attendance_id
        audit_action action "INSERT/UPDATE/DELETE"
        uuid changed_by FK
        jsonb old_data
        jsonb new_data
        timestamptz changed_at
    }
```

## Key Guarantees
- **Duplicate Protection:** `UNIQUE (student_id, class_id, date)` on `attendance` rejects duplicate check-ins at the database level.
- **Liveness Enforcement:** `CHECK (method = 'manual' OR liveness_passed = TRUE)` ensures face-recognition entries cannot bypass liveness verification.
- **Privacy & Consent:** `face_embeddings` accepts inserts only when `students.consent_given = TRUE`, stores PGP-encrypted vectors (no raw face images), and restricts reads strictly to the owning student or an admin.
- **Immutable Auditing:** `trg_audit_attendance` logs every `INSERT`, `UPDATE`, and `DELETE` on `attendance` into `attendance_audit_log` with before/after JSONB snapshots.
- **Analytics Views:** `attendance_percentage`, `monthly_attendance_summary`, and `low_attendance_list` (< 75%) stay automatically up to date.
