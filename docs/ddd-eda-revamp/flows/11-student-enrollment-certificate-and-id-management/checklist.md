# Flow 11 Checklist: Student Enrollment, Certificate Issuance, and ID Card Management

## Purpose

This checklist is the readiness gate for Flow 11.

Flow 11 is complete at the planning level only when:
- the full flow package exists
- the participating canonical context specs are aligned
- student enrollment, certificate issuance, and ID card lifecycle ownership are unambiguous
- the bulk certificate request pattern (mirrors CI session completion) is locked

---

## Flow Summary

### Flow name
- `11-student-enrollment-certificate-and-id-management`

### Participating contexts
- `students`
- `certification`
- `academic-catalog` (read-only catalog reference)
- `ci-training` (read-only CI eligibility via existing `CITrainingReadFacade`)
- `communications` as side-effect support

### Entry points
- Franchisee enroll: `POST /student`
- Bulk certificate request: `POST /certification/bulk-request`
- ID card request: `POST /id-card/request`

### Main business outcomes
- students can be enrolled and managed per franchise
- certificate requests are submitted in bulk with marks and a CI selection
- certificates are approved, PDFs generated from program templates, and emailed to student and franchisee
- ID cards are requested by franchisees and issued by admins with a clear state machine

---

## Required Documents For This Flow

### Flow package files
- [x] `README.md`
- [x] `events.md`
- [x] `repositories.md`
- [x] `schema.md`
- [x] `checklist.md`
- [x] `contexts/students.flow.md`
- [x] `contexts/certification.flow.md`
- [x] `contexts/academic-catalog.flow.md`
- [x] `contexts/communications.flow.md`

---

## Architectural Decisions That Must Be Locked

- `students` module is the sole owner of the `students` table; `certification` reads student data only through `IStudentsReadFacade`
- `certification` reads CI eligibility only through the existing `CITrainingReadFacade`; it does not import CI repositories
- bulk certificate request creates all records atomically in one database transaction
- PDF generation occurs inside `certification` on approval; it is not delegated to another context
- `communications` is a pure side-effect consumer of `certification.certificate-issued`; it must not change certificate state
- ID card state machine lives on the Student record; no separate ID card table is needed in v1
- new controllers live in `src/modules/students/controllers/` and `src/modules/certification/controllers/`, not in `src/modules/operations/`

---

## Business Logic Checklist

### Student enrollment
- [ ] franchisee can only enroll students into their own franchise
- [ ] `dateOfJoining` is set to today automatically on enrollment
- [ ] `idIssued` defaults to `Not Requested` on creation
- [ ] `isActive` defaults to true

### Bulk certificate request
- [ ] all students in the request belong to the requesting franchisee's franchise
- [ ] all students are currently at the submitted `programId` and `levelId`
- [ ] the selected CI is validated via `CITrainingReadFacade.listEligibleForCertificate` at submit time
- [ ] all certificate records are created in one transaction — any failure rolls back all records
- [ ] each certificate starts as `Pending`

### Certificate approval
- [ ] only `Pending` certificates can be approved or rejected
- [ ] on approval: `issueDate` is set, PDF is generated from the active template, `certificatePdfPath` is stored, `certification.certificate-issued` is emitted
- [ ] approval is blocked if no active template exists for the program (`CERTIFICATE_TEMPLATE_NOT_FOUND`)
- [ ] on rejection: `rejectionReason` is stored, status is `Rejected`

### Post-issuance email
- [ ] `communications` handles `certification.certificate-issued`
- [ ] email goes to `studentEmail` if not null; franchisee always receives a copy
- [ ] email failure is caught and logged, not rethrown — it must not roll back certificate approval

### ID card lifecycle
- [ ] franchisee can only request an ID for a student in their franchise
- [ ] request is rejected if `idIssued` is already `Requested` or `Issued`
- [ ] admin ID request list shows only students where `idIssued = 'Requested'`
- [ ] admin issue transitions `idIssued` to `Issued` and sets `idIssueDate` to today
- [ ] issuing a card for a non-Requested student is rejected

---

## Repository And Read-Contract Checklist

### `students`
- [ ] `IStudentRepository` supports enrollment, level update, ID status update, and `listByIdStatus`
- [ ] `IStudentsReadFacade` is exported from `StudentsModule` and consumed by `CertificationModule`
- [ ] `findByIdForFranchise` enforces franchise ownership on student reads

### `certification`
- [ ] `ICertificateRepository.createBulk` is transactional
- [ ] `ICertificateTemplateRepository.findActiveByProgram` returns the active template or null
- [ ] `certification` imports `IStudentsReadFacade` as an injected provider, not the `StudentRepository` or `Student` ORM model

---

## Schema Checklist

### `students`
- [ ] `id_issued` column exists with default `'Not Requested'`
- [ ] `id_issue_date` column exists as nullable date
- [ ] `email` column exists as nullable varchar (required for certificate email dispatch)
- [ ] `date_of_joining` column exists

### `certification`
- [ ] `certificate.instructor_id` column exists as nullable integer FK
- [ ] `certificate.certificate_pdf_path` column exists as nullable varchar
- [ ] `certificate_template.template_pdf_path` column exists
- [ ] `certificate_template.field_coordinates` column exists as jsonb
- [ ] `certificate_template.is_active` column exists with default true

---

## Event Contract Checklist

- [ ] `certification.certificate-issued` carries all required payload fields including `studentEmail`, `franchiseeEmail`, and `certificatePdfPath`
- [ ] event is emitted only after approval persistence, PDF generation, and path storage succeed
- [ ] `communications` handles the event without mutating certification state
- [ ] repeated delivery does not send duplicate emails for the same certificate

---

## Future Source Files Implied By This Flow

### `students`
- [ ] `src/modules/students/students.module.ts`
- [ ] `src/modules/students/students.errors.ts`
- [ ] `src/modules/students/domain/entities/student.entity.ts`
- [ ] `src/modules/students/domain/interfaces/student.repository.interface.ts`
- [ ] `src/modules/students/domain/interfaces/students-read.facade.interface.ts`
- [ ] `src/modules/students/domain/validators/student.validator.ts`
- [ ] `src/modules/students/application/services/student-enrollment.service.ts`
- [ ] `src/modules/students/application/services/student-id-card.service.ts`
- [ ] `src/modules/students/application/facades/students-read.facade.ts`
- [ ] `src/modules/students/application/dto/enroll-student.dto.ts`
- [ ] `src/modules/students/application/dto/request-id-card.dto.ts`
- [ ] `src/modules/students/infrastructure/persistence/student.model.ts`
- [ ] `src/modules/students/infrastructure/repositories/student.repository.ts`
- [ ] `src/modules/students/infrastructure/mappers/student.mapper.ts`
- [ ] `src/modules/students/controllers/franchisee-auth.controller.ts`
- [ ] `src/modules/students/controllers/admin-auth.controller.ts`

### `certification`
- [ ] `src/modules/certification/certification.module.ts`
- [ ] `src/modules/certification/certification.errors.ts`
- [ ] `src/modules/certification/domain/entities/certificate.entity.ts`
- [ ] `src/modules/certification/domain/entities/certificate-template.entity.ts`
- [ ] `src/modules/certification/domain/interfaces/certificate.repository.interface.ts`
- [ ] `src/modules/certification/domain/interfaces/certificate-template.repository.interface.ts`
- [ ] `src/modules/certification/domain/events/certificate-issued.event.ts`
- [ ] `src/modules/certification/application/services/certificate-issuance.service.ts`
- [ ] `src/modules/certification/application/services/certificate-template.service.ts`
- [ ] `src/modules/certification/application/dto/bulk-certificate-request.dto.ts`
- [ ] `src/modules/certification/application/dto/reject-certificate.dto.ts`
- [ ] `src/modules/certification/application/dto/set-certificate-template.dto.ts`
- [ ] `src/modules/certification/infrastructure/persistence/certificate.model.ts`
- [ ] `src/modules/certification/infrastructure/persistence/certificate-template.model.ts`
- [ ] `src/modules/certification/infrastructure/repositories/certificate.repository.ts`
- [ ] `src/modules/certification/infrastructure/repositories/certificate-template.repository.ts`
- [ ] `src/modules/certification/infrastructure/mappers/certificate.mapper.ts`
- [ ] `src/modules/certification/infrastructure/mappers/certificate-template.mapper.ts`
- [ ] `src/modules/certification/controllers/franchisee-auth.controller.ts`
- [ ] `src/modules/certification/controllers/admin-auth.controller.ts`

---

## Tests Required Before Flow 11 Can Be Considered Complete

### Student enrollment
- [ ] `POST /student` creates a student with `idIssued = 'Not Requested'` and `dateOfJoining = today`
- [ ] franchisee cannot view a student from a different franchise

### Bulk certificate request
- [ ] `POST /certification/bulk-request` with N students creates N `Pending` certificate records
- [ ] ineligible CI → 400, no records created
- [ ] student from different franchise → 400, no records created
- [ ] partial failure in bulk transaction → zero records created

### Certificate approval
- [ ] `PATCH /admin/certification/certificate/:id/approve` → status `Approved`, `certificatePdfPath` populated
- [ ] approval with no active template → 400 with `CERTIFICATE_TEMPLATE_NOT_FOUND`
- [ ] double approve → 400

### ID card lifecycle
- [ ] `POST /id-card/request` → `idIssued = 'Requested'`
- [ ] second request → 400
- [ ] `PATCH /admin/id-card/:studentId/issue` → `idIssued = 'Issued'`, `idIssueDate = today`
- [ ] issue for non-Requested student → 400

### Email
- [ ] `certification.certificate-issued` event triggers email to student and franchisee
- [ ] email failure does not affect the approved certificate record

---

## Review Gate

Flow 11 may proceed only when:
- [ ] the full package exists and all context delta files are present
- [ ] event names and payloads match across all docs
- [ ] `IStudentsReadFacade` contract is consistent between `repositories.md` and `contexts/students.flow.md`
- [ ] `ICertificateRepository.createBulk` transaction guarantee is documented
- [ ] new work is owned by exactly one bounded context under `src/modules/<context>`
- [ ] no new business logic is assigned to `src/contexts/`, `src/modules/commerce/`, or `src/modules/operations/`
- [ ] operations shell controllers are scheduled for removal after new module controllers are live
