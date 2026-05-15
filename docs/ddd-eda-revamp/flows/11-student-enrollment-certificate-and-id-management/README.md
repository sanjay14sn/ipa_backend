# Flow 11: Student Enrollment, Certificate Issuance, and ID Card Management

## Goal

Flow 11 creates the target student lifecycle:
- franchisee enrolls a student in a program at a starting level
- student is listed and managed by the franchisee across their academic career
- franchisee submits a bulk certificate request for a cohort of students at a program/level with marks and a selected CI
- admin approves each certificate request
- on approval, the certificate PDF is generated from the program's certificate template
- student and franchisee both receive an email with the issued certificate
- franchisee requests an ID card for a student
- admin issues the ID card, which marks the student record as issued

---

## Participating Contexts

Main path:
- `students`
- `certification`
- `academic-catalog`
- `ci-training`

Supporting side effects:
- `communications`

Existing migration shells to retire from this flow:
- `src/contexts/students/`
- `src/contexts/certification/`
- `src/modules/operations/api/controllers/student.controller.ts`
- `src/modules/operations/api/controllers/certification.controller.ts`

---

## Ownership Summary

`students` owns student enrollment, profile data, level tracking, ID card state, and the `IStudentsReadFacade` read contract that `certification` uses to validate students without direct persistence coupling.

`academic-catalog` owns program and level catalog data. `students` reads levels through `LevelService` and `StreamService` during promotion.

`ci-training` owns CI eligibility for certificate selection. `certification` reads CI eligibility through the existing `CITrainingReadFacade`.

`certification` owns certificate templates per program, bulk certificate request creation, certificate approval, PDF generation from template, and publishing the post-issuance event.

`communications` owns email dispatch and reacts to `certification.certificate-issued`.

---

## Happy Path

### Student Enrollment
1. Franchisee submits student enrollment form with name, roll number, program, level, sex, date of birth, and optional parent/contact details.
2. `students` creates the student record with `idIssued = 'Not Requested'` and `dateOfJoining = today`.
3. Franchisee can list and view students scoped to their franchise.
4. Admin can list all students across franchises with optional franchise filter.

### Certificate Request (Bulk — mirrors CI training session completion)
1. Franchisee opens the certificate request form for a program and level.
2. Frontend fetches students enrolled in that program/level from the franchisee's franchise.
3. Frontend fetches eligible course instructors for that program/level via `GET /course-instructor/eligible-for-certificate?programId=&levelId=`.
4. Franchisee enters marks (marks obtained, total marks) for each student in the cohort.
5. Franchisee selects one eligible CI who conducted the batch.
6. Franchisee submits the bulk request.
7. `certification` validates each student belongs to the franchise and is at the submitted program/level via `IStudentsReadFacade`.
8. `certification` validates the selected CI is eligible for the submitted level via `CITrainingReadFacade`.
9. `certification` creates one `certificate` record per student in a single database transaction.
10. Each certificate starts in `Pending` status.
11. Admin sees the pending list via `GET /admin/certification/requests`.
12. Admin approves a certificate via `PATCH /admin/certification/certificate/:id/approve`.
13. On approval: `certification` sets status to `Approved`, records `issueDate`, generates the certificate PDF using the program's active template, stores the PDF path.
14. `certification` publishes `certification.certificate-issued`.
15. `communications` receives the event and sends an email to the student's email address and the franchisee's email address, attaching or linking the generated PDF.

### Certificate Template Management
1. Admin uploads or configures a certificate template for a program via `POST /admin/certification/template`.
2. Template stores: program, PDF base path, certificate title, issuer name, field coordinates for student name/level/date, additional text.
3. Only one active template per program is needed for v1.
4. Admin can update the template. Previously generated certificates are not affected.

### ID Card Request
1. Franchisee requests an ID card for a student via `POST /id-card/request` with `studentId`.
2. `students` validates the student belongs to the franchisee's franchise and that `idIssued` is `Not Requested`.
3. `students` sets `idIssued` to `Requested`.
4. Admin sees pending ID requests via `GET /admin/id-card/requests` (students where `idIssued = 'Requested'`).
5. Admin issues the ID via `PATCH /admin/id-card/:studentId/issue`.
6. `students` sets `idIssued` to `Issued` and records `idIssueDate` as today.

---

## Key Business Rules

- A franchisee may only enroll, view, and request certificates/IDs for students in their own franchise.
- Bulk certificate request must include at least one student.
- All students in a bulk request must belong to the same franchise, program, and level.
- The selected CI must be eligible for the submitted level (valid agreement, completed the mapped CI Training Level).
- `certification` re-validates the CI at submit time, not just at UI load time.
- Certificate status transitions: `Pending → Approved` or `Pending → Rejected`. No reversal.
- Certificate PDF is generated only on approval, using the program's active template.
- If no active template exists for the program, approval is blocked with a clear error.
- ID card state machine: `Not Requested → Requested → Issued`. No reversal.
- Only one ID card lifecycle per student record. Requesting again when already Requested or Issued is rejected.

---

## Catalog Model

`academic-catalog` continues to own:
- Level definitions per program and stream
- Stream transition rules (for promotion across streams)
- CI Training Level to student Level mapping (consumed by `ci-training` and `certification`)

No new catalog models are required for Flow 11.

---

## API Surface Plan

Franchisee:
- `POST /student` — enroll student
- `GET /student` — list students in franchise
- `GET /student/:id` — view student
- `POST /certification/bulk-request` — submit bulk certificate request with marks and CI
- `GET /certification` — list certificate requests for franchise
- `POST /id-card/request` — request ID card for a student

Admin:
- `GET /admin/student` — list all students (optional franchiseId filter)
- `GET /admin/student/:id` — view student
- `GET /admin/certification/requests` — list all certificate requests
- `PATCH /admin/certification/certificate/:id/approve` — approve certificate
- `PATCH /admin/certification/certificate/:id/reject` — reject with reason
- `GET /admin/certification/template` — list certificate templates
- `POST /admin/certification/template` — create template
- `PATCH /admin/certification/template/:id` — update template
- `GET /admin/id-card/requests` — list pending ID card requests
- `PATCH /admin/id-card/:studentId/issue` — mark ID as issued

---

## Persistence Plan

Models in scope for this flow (all columns already exist in the current database):
- `students` table — gains no new columns; `idIssued` and `idIssueDate` are already present
- `certificate` table — no schema changes needed
- `certificate_template` table — confirm `fieldCoordinates`, `templatePdfPath`, `isActive` are present

No new database migrations are required for v1 of this flow.

Recommended new index: `certificate_template(program_id, is_active)` for efficient template lookup on approval.

---

## Frontend Plan

Franchisee portal:
- Student enrollment form (name, roll number, DOB, sex, program, level, optional parent/contact fields)
- Student list and detail pages
- Bulk certificate request modal: student list with marks input per student, CI selector, submit button
- Certificate list with status indicators (Pending / Approved / Rejected)
- ID card request button on student detail page

Admin portal:
- Student list across franchises with franchise filter
- Certificate request list with approve/reject actions
- Certificate template management page per program (upload base PDF, configure field coordinates)
- ID card request list with issue action

---

## Migration Notes

Build new feature ownership under `src/modules/students/` and `src/modules/certification/`.

Preserve route names for frontend compatibility:
- `GET /student` → moves from operations shell to `students` module franchisee controller
- `POST /certification/request` → superseded by `POST /certification/bulk-request`; old single-record endpoint can remain briefly for backward compat
- `GET /admin/certification/requests` → moves from operations shell to `certification` module admin controller

Remove controllers from `src/modules/operations/` once new module controllers are live.

Do not add new features to `src/contexts/students/` or `src/contexts/certification/`. They are migration shells.
