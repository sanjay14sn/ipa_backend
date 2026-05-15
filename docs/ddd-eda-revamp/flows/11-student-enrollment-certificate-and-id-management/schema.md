# Flow 11 Schema: Student Enrollment, Certificate Issuance, and ID Card Management

## Purpose

This document captures the persistence shape that Flow 11 has earned.

All required columns already exist in the current database. No new Sequelize migrations are needed for v1 of this flow. The implementation work is module migration and new service logic, not schema changes.

---

## Scope

This schema covers:
- `students` table — student profile, enrollment state, ID card lifecycle
- `certificate` table — certificate request and approval lifecycle
- `certificate_template` table — per-program certificate template configuration

This schema does not cover:
- CI training tables (owned by `ci-training`, Flow 10)
- agreement or billing tables
- franchise or franchisee tables
- catalog tables

---

## Context Ownership

### `students`
Owns:
- `students` table and all its columns
- ID card state columns: `id_issued`, `id_issue_date`

### `certification`
Owns:
- `certificate` table
- `certificate_template` table

---

## 1. `students`

### Primary table
- `students`

### All Flow 11 relevant fields

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK AutoIncrement | student identity |
| `franchise_id` | varchar NOT NULL | owning franchise — all franchise-scoped reads use this |
| `program_id` | integer NOT NULL FK → programs | enrolled program |
| `level_id` | integer NOT NULL FK → levels | current level; updated on promotion |
| `name` | varchar NOT NULL | student name |
| `roll_no` | varchar NOT NULL | student roll number |
| `sex` | varchar NOT NULL | student sex |
| `date_of_birth` | date NOT NULL | |
| `email` | varchar nullable | used by `communications` for certificate delivery |
| `father_name` | varchar nullable | |
| `father_occupation` | varchar nullable | |
| `father_qualification` | varchar nullable | |
| `mother_name` | varchar nullable | |
| `mother_occupation` | varchar nullable | |
| `mother_qualification` | varchar nullable | |
| `residential_address` | varchar nullable | |
| `father_contact_no` | varchar nullable | |
| `mother_contact_no` | varchar nullable | |
| `standard` | varchar nullable | school grade/standard |
| `existing` | boolean default false | pre-migration data flag |
| `is_active` | boolean default true | |
| `id_issued` | varchar default 'Not Requested' | ID card state: `Not Requested` / `Requested` / `Issued` |
| `id_issue_date` | date nullable | set when admin marks the ID as issued |
| `date_of_joining` | date NOT NULL | set automatically on enrollment |
| `deactivate_date` | date nullable | |
| `created_by` | integer NOT NULL | franchisee id who enrolled the student |
| `updated_by` | integer nullable | last editor |

### ID Card State Machine

```
Not Requested ──(franchisee requests)──► Requested ──(admin issues)──► Issued
```

Transitions are one-way. No reversal in v1.

### Rule

`id_issued` and `id_issue_date` are owned exclusively by `students`. `certification` must never read or write these columns.

---

## 2. `certification`

### Table: `certificate`

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK AutoIncrement | |
| `student_id` | integer NOT NULL FK → students | |
| `instructor_id` | integer nullable FK → course_instructor | selected CI for this certificate |
| `franchise_id` | varchar NOT NULL FK → franchise | |
| `program_id` | integer NOT NULL FK → programs | |
| `level_id` | integer NOT NULL FK → levels | student level at time of request |
| `request_date` | date NOT NULL | date the bulk batch was submitted |
| `marks_obtained` | decimal(5,2) nullable | marks entered by franchisee |
| `total_marks` | decimal(5,2) nullable | total marks entered by franchisee |
| `issue_date` | date nullable | set on approval |
| `status` | varchar default 'Pending' | `Pending` / `Approved` / `Rejected` |
| `certificate_pdf_path` | varchar nullable | populated on approval after PDF generation |
| `rejection_reason` | varchar nullable | set on rejection |
| `created_by` | integer NOT NULL | franchisee id |
| `updated_by` | integer nullable | admin id on approval/rejection |

### Certificate Status Machine

```
Pending ──(admin approves)──► Approved
Pending ──(admin rejects)───► Rejected
```

No reversal. Approved and Rejected are terminal states.

### Table: `certificate_template`

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK AutoIncrement | |
| `program_id` | integer NOT NULL FK → programs | one active template per program |
| `template_pdf_path` | varchar NOT NULL | path to the base PDF template file |
| `certificate_title` | varchar NOT NULL | e.g. "Certificate of Achievement" |
| `issuer_name` | varchar NOT NULL | e.g. organization/institute name |
| `field_coordinates` | jsonb NOT NULL | coordinate map for PDF overlay: `{studentName, level, date, rollNo, ciName, marksObtained}` |
| `additional_text` | text nullable | footer or body text rendered on the certificate |
| `is_active` | boolean default true | only one active template per program is used for PDF generation |
| `created_by` | integer nullable | |
| `updated_by` | integer nullable | |

### Template Lookup Rule

When approving a certificate:
1. Find the active template for `certificate.program_id` using `findActiveByProgram(programId)`.
2. If no active template exists, block approval with error `CERTIFICATE_TEMPLATE_NOT_FOUND`.
3. Generate the PDF using `template_pdf_path` as the base and `field_coordinates` to overlay student data.
4. Persist the generated PDF path in `certificate.certificate_pdf_path`.

### Recommended Index

```sql
CREATE INDEX IF NOT EXISTS idx_certificate_template_program_active
ON certificate_template (program_id, is_active);
```

---

## No New Migrations Required

All columns described in this schema already exist in the current Sequelize model files:
- `src/contexts/students/infrastructure/persistence/student.model.ts`
- `src/contexts/certification/infrastructure/persistence/certificate.model.ts`
- `src/contexts/certification/infrastructure/persistence/certificate-template.model.ts`

The migration work for this flow is module reorganisation, not schema evolution.
