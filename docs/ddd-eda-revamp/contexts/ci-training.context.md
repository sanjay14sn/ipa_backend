# ci-training Bounded Context

## 1. Purpose

`ci-training` owns Course Instructor training after a Course Instructor application is approved.

It is the single source of truth for:
- Course Instructor validity for training attendance
- training entitlement created from paid training packages
- per-level training progression
- regional training session assignment
- marks and completion state for Course Instructor training levels
- whether a Course Instructor is validated for a student level

Target location:

```text
src/modules/ci-training/
```

---

## 2. Responsibilities

`ci-training` is responsible for:
- starting the training workflow after Course Instructor approval
- requiring a valid Course Instructor before training package payment and attendance can proceed
- consuming Course Instructor validity from `contracting`
- tracking paid training entitlement by Course Instructor, package, and level
- allowing advance package purchase while keeping attendance progression-locked
- consuming captured CI training payments to grant package entitlement
- assigning eligible Course Instructors to regional training sessions
- maintaining waiting Course Instructors when no future regional session exists
- allowing constrained manual reassignment between future sessions
- enforcing ordered progression through training levels
- allowing admins to record marks and complete training levels
- evaluating training results against catalog marks policy
- keeping failed Course Instructors eligible to retake the same paid level
- determining which student levels a Course Instructor is validated for
- exposing Course Instructor portal views for upcoming training dates, entitlement, and training progress
- exposing eligible Course Instructor reads for level-scoped certificate request selection
- enforcing regional admin scope for session management and training completion

Only `ci-training` may:
- write Course Instructor training progression state
- decide which training level is currently eligible
- decide whether a Course Instructor can move to the next training level
- record training marks and completion
- decide whether a Course Instructor is eligible to appear in level-scoped certificate request CI selection

Training progression state is separate from Course Instructor application approval and CI Agreement signature state.

---

## 3. Out of Scope

The following are out of scope for `ci-training`:
- Course Instructor application approval or rejection
- Course Instructor credential or session ownership
- defining CI training level structure or marks policy
- collecting payment
- verifying gateway capture
- owning the legal agreement record
- storing Course Instructor or franchisee agreement signatures
- directly mutating catalog, billing, or contracting write models

`course-instructor` owns approval. `partner-identity` owns CI credentials and sessions. `academic-catalog` owns CI training level definitions and package definitions. `billing` owns payment records. `contracting` owns agreement records and signature truth.

---

## 4. Ubiquitous Language

### CI Training
The mandatory training workflow an approved Course Instructor must complete progressively. Completion is meaningful per level, because a Course Instructor becomes selectable for certificate requests only for levels they have completed training for.

### CI Portal
The Course Instructor-facing portal used to sign the CI Agreement, pay for training packages, view upcoming training dates, and track training progress.

### Training Entitlement
The set of training levels a Course Instructor is allowed to attend because payment has been captured for those levels.

### Training Package Purchase
A Valid Course Instructor-paid purchase of one or more CI Training Packages that grants entitlement to the package's CI Training Levels. Certificate selector eligibility later fans out through the catalog mapping from completed CI Training Levels to student Levels.

Training Package Purchase may happen ahead of completion. A Course Instructor may buy the next unpaid package or multiple consecutive unpaid packages at once, but cannot skip unpaid earlier packages. Attendance and completion remain locked by training progression.

### Purchase Snapshot
The immutable package ids, included level ids, package fees, and total amount captured when a Course Instructor initiates or completes a CI training payment. Later catalog price changes do not change the snapshot.

The purchase snapshot is referenced by a billing payment where the payer is the Course Instructor.

### Payment Capture Handoff
When `billing` publishes capture for a CI training payment, `ci-training` marks the purchase snapshot as paid, grants entitlement for included CI Training Levels, evaluates the earliest entitled incomplete CI Training Level, and either assigns the Course Instructor to the next future regional session or records them as waiting.

### Valid Course Instructor
A Course Instructor whose CI Agreement from `contracting` has been signed first by the Course Instructor and then by the franchisee and whose validity dates include the current date. Only a Valid Course Instructor can pay for CI training packages, attend training, or appear in certificate request selection.

### Regional Training Session
A dated training event for a specific franchise region or state and CI training level.

Regional Training Sessions have no capacity limit in the first implementation.

### Waiting Training Assignment
A Course Instructor who is valid, paid for a CI Training Level, has completed all prerequisite CI Training Levels, and has not completed the target CI Training Level, but has no available future Regional Training Session for their franchise region.

### Session Assignment
The link between a Course Instructor and a Regional Training Session. Assignment region is derived from the Course Instructor's franchise, not the Course Instructor's personal address. When a future session exists, all currently eligible waiting Course Instructors for the same franchise region and CI Training Level are assigned to that session. If eligibility happens after a session date, the Course Instructor waits for the next future session. Because sessions have no capacity limit in v1, no prioritization or overflow waitlist is needed.

### Manual Session Reassignment
An admin action that moves a Course Instructor between future Regional Training Sessions for the same CI Training Level. It must preserve progression rules, cannot target a past session, and cannot be used after the Course Instructor has completed that CI Training Level.

### Regional Training Admin
A staff admin who can create sessions, manage assignments, and record completion only for their assigned region. A super admin can perform those actions across all regions.

### Training Progression
The ordered movement from one training level to the next, where a Course Instructor cannot attend or complete a later level before completing earlier CI Training Levels. Purchased entitlement alone does not create certificate eligibility.

### Completed Training Level
A training level where the admin has recorded completion and marks.

### Failed Training Attempt
A training attempt where the Course Instructor's marks do not satisfy the CI Training Level marks policy from `academic-catalog`. A failed attempt does not consume payment entitlement; the Course Instructor waits for the next future session for the same CI Training Level.

### Training Attempt
The marks-bearing result for one Course Instructor in one Regional Training Session. It records theory marks and practical marks when practical marks are required by the CI Training Level.

### Level-Validated Course Instructor
A Valid Course Instructor who has completed a CI Training Level that `academic-catalog` maps to the requested student level. Only Level-Validated Course Instructors may appear in the Course Instructor selector for certificate requests at that level. If the CI Agreement validity expires, previous training history remains but new certificate selection and training actions are blocked.

### Eligible Course Instructor for Certificate
A Level-Validated Course Instructor belonging to the requesting franchise and program, not rejected or inactive, returned for a specific certificate request level.
