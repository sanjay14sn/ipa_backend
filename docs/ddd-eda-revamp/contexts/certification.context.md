# certification Bounded Context

## 1. Purpose

`certification` owns certificate request and approval workflow.

It is the single source of truth for:
- student certificate requests
- selected Course Instructor on a certificate request
- certificate request approval state

Target location:

```text
src/modules/certification/
```

---

## 2. Responsibilities

`certification` is responsible for:
- accepting franchisee certificate requests for eligible students
- requiring a Course Instructor selection on certificate requests
- validating that the selected Course Instructor is level-validated for the requested student level
- storing the selected Course Instructor on the certificate request
- exposing admin review and approval of certificate requests

Only `certification` may:
- create and mutate certificate request state
- decide whether a certificate request is approved or rejected
- persist the selected Course Instructor for the certificate request

---

## 3. Out of Scope

The following are out of scope for `certification`:
- Course Instructor approval
- CI Agreement signature validity
- CI training package payment
- CI training completion and marks
- defining program levels or CI training levels

`ci-training` owns Level-Validated Course Instructor truth. `course-instructor` owns Course Instructor application state. `academic-catalog` owns student level definitions and the mapping from CI Training Levels to student levels.

`certification` may use a documented read-only query port from `ci-training` to validate the selected Course Instructor before persisting a certificate request.

---

## 4. Ubiquitous Language

### Certificate Request
A franchisee request to issue a certificate for a student after level completion.

### Selected Course Instructor
The Course Instructor attached to a certificate request as the instructor for the completed student level.

### Level-Validated Course Instructor
A Course Instructor that `ci-training` confirms has completed a CI Training Level mapped by `academic-catalog` to the requested student level.

The Course Instructor must still be within CI Agreement validity on the certificate request date.

### Eligible Course Instructor Selector
The certificate request UI list sourced from `ci-training`, filtered by franchise, program, and student level. The server-side certificate request command still validates the selected Course Instructor before writing the request.

---

## 5. Read-only Dependencies

### `ICiTrainingEligibilityReadFacade`

```ts
export interface ICiTrainingEligibilityReadFacade {
  listEligibleCourseInstructorsForCertificate(input: {
    franchiseId: string;
    programId: number;
    levelId: number;
  }): Promise<Array<{
    courseInstructorId: number;
    instructorCode: string;
    name: string;
  }>>;

  assertCourseInstructorEligibleForCertificate(input: {
    franchiseId: string;
    programId: number;
    levelId: number;
    courseInstructorId: number;
  }): Promise<void>;
}
```

The list method supports the UI selector. The assert method protects the certificate request write path.
