# Flow 11 Context Delta: certification

## Action

- `Create` (bulk certificate request, certificate template)
- `Read` (certificate list, template list)
- `Update` (certificate approval/rejection, template update)

---

## Role Of The Context In This Flow

`certification` owns the full certificate request lifecycle — from bulk submission through template-based PDF generation and post-approval event emission.

It reads student data through `IStudentsReadFacade` (provided by `students`) and reads CI eligibility through `CITrainingReadFacade` (provided by `ci-training`). It does not own student or CI persistence.

---

## Business Logic Added By This Flow

**Bulk certificate request** (new, replaces single-record `requestCertificate`):
- accept a list of student entries (studentId + marks), a programId, a levelId, and a courseInstructorId
- validate each student via `IStudentsReadFacade.findByIdForFranchise` (ownership) and `listByProgramAndLevel` (level match)
- validate the selected CI via `CITrainingReadFacade.listEligibleForCertificate`
- create all certificate records atomically in one database transaction
- each record starts as `Pending`

**Template-based PDF generation on approval** (new):
- load the active certificate template for the certificate's program via `ICertificateTemplateRepository.findActiveByProgram`
- if no active template exists, block approval with `CERTIFICATE_TEMPLATE_NOT_FOUND`
- generate the certificate PDF using `pdf-lib` or Puppeteer with the template's base PDF and field coordinates
- store the generated PDF path in `certificate.certificatePdfPath`

**Post-issuance event** (new):
- after successful approval persistence and PDF generation, emit `certification.certificate-issued`
- payload must include `studentEmail`, `franchiseeEmail`, and `certificatePdfPath`

**Certificate template CRUD** (new):
- admin creates and updates templates per program
- `findActiveByProgram` ensures only the active template is used on approval

The existing single-record `requestCertificate` logic is preserved for backward compat but superseded by the bulk endpoint. The existing `approveCertificate` logic is extended with PDF generation and event emission.

---

## Events Published And Subscribed In This Flow

### Subscribed
- none

### Published
- `certification.certificate-issued` — emitted after approval, PDF generation, and path persistence succeed

---

## Repository Impact

Required interfaces:
- `ICertificateRepository` with `createBulk(inputs)` (transactional) and `update(id, patch)`
- `ICertificateTemplateRepository` with `findActiveByProgram(programId)`

---

## Read Contracts Consumed

- `IStudentsReadFacade` — injected from `StudentsModule`; used for student ownership and level validation in bulk request
- `CITrainingReadFacade` — injected from `CITrainingModule` (existing); used for CI eligibility validation

---

## Application-Service Impact

Required service files:
- `certificate-issuance.service.ts`:
  - `bulkRequestCertificate(franchiseeId, franchiseId, input)` — validate + create all in transaction
  - `approveCertificate(id, adminId)` — approve, generate PDF, emit event
  - `rejectCertificate(id, reason, adminId)` — reject with reason
  - `listForFranchise(franchiseId, query)` — paginated list for franchisee portal
  - `listForAdmin(query)` — paginated list for admin portal
- `certificate-template.service.ts`:
  - `createTemplate(input)` — create template for a program
  - `updateTemplate(id, patch)` — update template
  - `listTemplates(query)` — list with optional programId filter

---

## Controller Surface

Franchisee controller (`/certification` prefix, `FranchiseeJwtGuard`, `FranchiseOperationalAccessGuard`):
- `POST /certification/bulk-request` — submit bulk certificate request
- `GET /certification` — list certificate requests for franchise

Admin controller (`/admin/certification` prefix, `AdminJwtGuard`):
- `GET /admin/certification/requests` — list all certificates with optional filters
- `PATCH /admin/certification/certificate/:id/approve` — approve
- `PATCH /admin/certification/certificate/:id/reject` — reject with reason
- `GET /admin/certification/template` — list templates
- `POST /admin/certification/template` — create template
- `PATCH /admin/certification/template/:id` — update template

---

## Persistence Impact

Models (migrated from `src/contexts/certification/`):
- `certificate.model.ts` — no schema changes; `instructorId`, `certificatePdfPath`, `rejectionReason` already present
- `certificate-template.model.ts` — no schema changes; `templatePdfPath`, `fieldCoordinates`, `isActive` already present

Recommended index: `certificate_template(program_id, is_active)`.

---

## Required Source Tree

```
src/modules/certification/
├── application/
│   ├── dto/
│   │   ├── bulk-certificate-request.dto.ts
│   │   ├── reject-certificate.dto.ts
│   │   └── set-certificate-template.dto.ts
│   └── services/
│       ├── certificate-issuance.service.ts
│       └── certificate-template.service.ts
├── controllers/
│   ├── franchisee-auth.controller.ts
│   └── admin-auth.controller.ts
├── domain/
│   ├── entities/
│   │   ├── certificate.entity.ts
│   │   └── certificate-template.entity.ts
│   ├── events/
│   │   └── certificate-issued.event.ts
│   └── interfaces/
│       ├── certificate.repository.interface.ts
│       └── certificate-template.repository.interface.ts
├── infrastructure/
│   ├── persistence/
│   │   ├── certificate.model.ts
│   │   └── certificate-template.model.ts
│   ├── repositories/
│   │   ├── certificate.repository.ts
│   │   └── certificate-template.repository.ts
│   └── mappers/
│       ├── certificate.mapper.ts
│       └── certificate-template.mapper.ts
├── certification.module.ts
└── certification.errors.ts
```

---

## Out Of Scope In This Flow

- student level promotion on certificate approval (a separate concern; can be triggered by the service calling the student facade's updateLevel if promotion is desired, but the decision is deferred)
- ID card lifecycle (owned by `students`)
- CI training marks and session management (owned by `ci-training`, Flow 10)
- payment for certificates (not required in this domain)

---

## Acceptance Criteria For This Context In Flow 11

`certification` is correctly specified when:
- bulk request validates all students belong to the franchise and are at the correct program/level
- bulk request validates the CI through `CITrainingReadFacade` and rejects if ineligible
- all certificate records in a bulk request are created atomically; partial failure creates zero records
- approval generates a PDF using the program's active template and blocks if no template exists
- `certification.certificate-issued` is emitted with all required payload fields after successful approval
- `IStudentsReadFacade` and `CITrainingReadFacade` are the only cross-context read contracts used; no repository imports from other modules exist
