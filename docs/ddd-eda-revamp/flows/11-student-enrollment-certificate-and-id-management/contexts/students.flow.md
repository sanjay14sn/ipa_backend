# Flow 11 Context Delta: students

## Action

- `Create` (student enrollment, ID card request)
- `Read` (student list, student detail)
- `Update` (level promotion, ID card state)

---

## Role Of The Context In This Flow

`students` is the primary owner of the student lifecycle in Flow 11.

It is responsible for:
- enrolling students into a program at a starting level
- listing students scoped to a franchise (franchisee surface) or across all franchises (admin surface)
- exposing `IStudentsReadFacade` so `certification` can validate students without coupling to `students` persistence
- managing the ID card state machine on the student record
- accepting ID card requests from franchisees and ID card issuance from admins

---

## Business Logic Added By This Flow

Flow 11 adds:

**ID card request** (new):
- validate student belongs to the requesting franchisee's franchise
- validate current `idIssued` state is `Not Requested`; reject if already `Requested` or `Issued`
- set `idIssued` to `Requested`

**ID card issuance** (new):
- validate student exists and `idIssued` is `Requested`; reject otherwise
- set `idIssued` to `Issued` and `idIssueDate` to today

**Student enrollment, listing, and level update** — migrated from `src/contexts/students/` migration shell; logic preserved, controllers moved into this module.

---

## Events Published And Subscribed In This Flow

### Subscribed
- none in v1

### Published
- none required in v1 (ID state changes are internal to `students`)

---

## Repository Impact

Required interface: `IStudentRepository`

Methods needed in Flow 11:
- `findById(id)` — load student by id
- `findByIdForFranchise(id, franchiseId)` — load with franchise ownership enforcement
- `create(input)` — enrollment
- `updateLevel(studentId, levelId, updatedBy)` — level promotion
- `listByFranchise(franchiseId, query)` — franchisee-scoped paginated list
- `listForAdmin(query)` — admin paginated list with optional franchiseId filter
- `updateIdStatus(studentId, status, issuedAt)` — ID card state transition
- `listByIdStatus(status, query)` — admin list for pending ID requests

---

## Read Facade Exported By This Context

`StudentsReadFacade` implements `IStudentsReadFacade` and is exported from `StudentsModule`:

```ts
interface IStudentsReadFacade {
  findById(id: number): Promise<StudentView | null>;
  findByIdForFranchise(id: number, franchiseId: string): Promise<StudentView | null>;
  listByProgramAndLevel(
    franchiseId: string,
    programId: number,
    levelId: number,
  ): Promise<StudentView[]>;
}
```

This is the only student read contract available to `certification`. No repository or ORM model is exported.

---

## Application-Service Impact

Required service files:
- `student-enrollment.service.ts` — `enroll`, `listByFranchise`, `listForAdmin`, `findById`, `findByIdForFranchise`, `updateLevel`
- `student-id-card.service.ts` — `requestIdCard`, `issueIdCard`, `listPendingIdRequests`

---

## Controller Surface

Franchisee controller (`/student` and `/id-card` prefixes, `FranchiseeJwtGuard`, `FranchiseOperationalAccessGuard`):
- `POST /student` — enroll
- `GET /student` — list students in franchise
- `GET /student/:id` — view student
- `POST /id-card/request` — request ID card for a student

Admin controller (`/admin/student` and `/admin/id-card` prefixes, `AdminJwtGuard`):
- `GET /admin/student` — list all students (optional `franchiseId` query filter)
- `GET /admin/student/:id` — view student
- `GET /admin/id-card/requests` — list pending ID card requests (students where `idIssued = 'Requested'`)
- `PATCH /admin/id-card/:studentId/issue` — issue ID card

---

## Persistence Impact

Primary model: `student.model.ts`

No new columns needed. All required fields already exist:
- `idIssued` (varchar, default `'Not Requested'`)
- `idIssueDate` (date, nullable)
- `email` (varchar, nullable — needed for `certification.certificate-issued` payload)

The `HasMany(() => Certificate)` association on the Student model may cause a circular import with the `certificate.model.ts`. Resolve by removing the HasMany from the Student model (the FK lives on Certificate; Student does not need the association for any query in this module).

---

## Required Source Tree

```
src/modules/students/
├── application/
│   ├── dto/
│   │   ├── enroll-student.dto.ts
│   │   └── request-id-card.dto.ts
│   ├── services/
│   │   ├── student-enrollment.service.ts
│   │   └── student-id-card.service.ts
│   └── facades/
│       └── students-read.facade.ts
├── controllers/
│   ├── franchisee-auth.controller.ts
│   └── admin-auth.controller.ts
├── domain/
│   ├── entities/
│   │   └── student.entity.ts
│   ├── interfaces/
│   │   ├── student.repository.interface.ts
│   │   └── students-read.facade.interface.ts
│   └── validators/
│       └── student.validator.ts
├── infrastructure/
│   ├── persistence/
│   │   └── student.model.ts
│   ├── repositories/
│   │   └── student.repository.ts
│   └── mappers/
│       └── student.mapper.ts
├── students.module.ts
└── students.errors.ts
```

---

## Out Of Scope In This Flow

- student deactivation and reactivation (future flow)
- student-level promotion triggered by certificate approval (handled inside `certification` service calling `IStudentsReadFacade` + the `updateLevel` path can stay in certification for promotion, or surface a write facade — defer to implementation decision)
- certificate state (owned by `certification`)
- email dispatch (owned by `communications`)

---

## Acceptance Criteria For This Context In Flow 11

`students` is correctly specified when:
- a franchisee can enroll a student and list/view students in their franchise only
- admin can list all students with optional franchise filter
- ID card request is rejected if `idIssued` is already `Requested` or `Issued`
- ID card issuance is only available to admin and requires the student to be in `Requested` state
- `IStudentsReadFacade` is the only student read contract exported and available to `certification`
- no `CertificateRepository` or `Certificate` ORM model import exists in this module
