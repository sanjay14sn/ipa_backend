# Flow 11 Repositories: Student Enrollment, Certificate Issuance, and ID Card Management

## Purpose

This file documents only the repository and read-contract surface that Flow 11 actually needs.

It stays intentionally lean:
- enough to enroll and manage students
- enough to manage ID card state
- enough to submit bulk certificate requests transactionally
- enough to approve certificates with template-based PDF generation
- enough to manage certificate templates per program

---

## `students`

### `IStudentRepository`

Minimum methods:

```ts
export interface IStudentRepository {
  findById(id: number): Promise<StudentRecord | null>;
  findByIdForFranchise(id: number, franchiseId: string): Promise<StudentRecord | null>;
  create(input: EnrollStudentInput): Promise<StudentRecord>;
  updateLevel(studentId: number, levelId: number, updatedBy: number): Promise<void>;
  listByFranchise(franchiseId: string, query: ListQuery): Promise<PaginatedResult<StudentRecord>>;
  listForAdmin(query: ListQuery): Promise<PaginatedResult<StudentRecord>>;
  updateIdStatus(studentId: number, status: IdStatus, issuedAt: string | null): Promise<void>;
  listByIdStatus(status: IdStatus, query: ListQuery): Promise<PaginatedResult<StudentRecord>>;
}

type IdStatus = 'Not Requested' | 'Requested' | 'Issued';
```

Why Flow 11 needs this:
- enrollment creates the record
- certificate bulk request validates student ownership and level match through the read facade
- ID card request transitions the `idIssued` state to `Requested`
- admin ID issuance transitions to `Issued` and records `idIssueDate`

---

### `IStudentsReadFacade`

Exported from `StudentsModule` and consumed by `CertificationModule` for cross-context student validation:

```ts
export interface IStudentsReadFacade {
  findById(id: number): Promise<StudentView | null>;
  findByIdForFranchise(id: number, franchiseId: string): Promise<StudentView | null>;
  listByProgramAndLevel(
    franchiseId: string,
    programId: number,
    levelId: number,
  ): Promise<StudentView[]>;
}

interface StudentView {
  id: number;
  franchiseId: string;
  programId: number;
  levelId: number;
  name: string;
  rollNo: string;
  email: string | null;
  isActive: boolean;
}
```

Why this is a facade and not a repository injection:
- `certification` must never own or write `students` persistence
- a read-only port keeps the bounded context boundary clean
- the facade can add caching or projections later without touching `certification`

---

## `certification`

### `ICertificateRepository`

Minimum methods:

```ts
export interface ICertificateRepository {
  findById(id: number): Promise<CertificateRecord | null>;
  createBulk(inputs: CreateCertificateInput[]): Promise<CertificateRecord[]>;
  update(id: number, patch: CertificatePatch): Promise<void>;
  listForFranchise(franchiseId: string, query: ListQuery): Promise<PaginatedResult<CertificateRecord>>;
  listForAdmin(query: ListQuery): Promise<PaginatedResult<CertificateRecord>>;
}
```

Why `createBulk` instead of a loop over `create`:
- all certificate records in a bulk request must be created atomically
- if any fails (validation, DB error), none should be persisted

### `ICertificateTemplateRepository`

Minimum methods:

```ts
export interface ICertificateTemplateRepository {
  findActiveByProgram(programId: number): Promise<CertificateTemplateRecord | null>;
  create(input: CreateTemplateInput): Promise<CertificateTemplateRecord>;
  update(id: number, patch: TemplatePatch): Promise<void>;
  list(query: ListQuery): Promise<PaginatedResult<CertificateTemplateRecord>>;
}
```

Why Flow 11 needs this:
- template lookup is required on every certificate approval to generate the PDF
- if no active template exists for the program, approval must be blocked
- template CRUD is an admin operation

---

## Read Contracts Reused From Other Flows

### `CITrainingReadFacade` (from `ci-training`, Flow 10)

Already exists at `src/modules/ci-training/application/services/ci-training-read.facade.ts`.

`certification` continues to use:

```ts
listEligibleForCertificate(
  franchiseId: string,
  levelIds: number[],
  programId?: number,
): Promise<EligibleCIView[]>
```

No changes needed to this facade for Flow 11.

---

## Guardrails

- `certification` must never import `StudentRepository` directly; it uses only `IStudentsReadFacade`
- `certification` must never import the `Student` ORM model for reads; the facade returns plain view objects
- `students` must never import `CertificateRepository` or the `Certificate` ORM model in its own services
- `communications` is a pure event consumer; it must never mutate `certification` or `students` persistence
- `academic-catalog` services (`LevelService`, `StreamService`) are acceptable read-only injections in `students` for promotion logic
