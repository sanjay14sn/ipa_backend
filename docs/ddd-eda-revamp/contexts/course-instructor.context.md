# course-instructor Bounded Context

## 1. Purpose

`course-instructor` owns Course Instructor application and approval before a Course Instructor becomes eligible for training.

It is the single source of truth for:
- Course Instructor application details submitted by a franchisee
- Course Instructor approval or rejection by the assigned admin
- Course Instructor lifecycle state before agreement validity and training

Target location:

```text
src/modules/course-instructor/
```

---

## 2. Responsibilities

`course-instructor` is responsible for:
- accepting Course Instructor applications from active franchisees
- storing the applicant details captured during registration
- enforcing that new Course Instructors require training
- routing applications to the admin assigned to the franchise
- recording admin approval or rejection
- collecting CI validity terms from the admin during approval for the CI Agreement
- treating approval as permission to enter CI portal onboarding, not permission to teach
- publishing the handoff that allows `partner-identity` to issue Course Instructor credentials
- publishing the handoff that allows `contracting` to issue the CI Agreement
- publishing the handoff that makes an approved Course Instructor visible to `ci-training`

Only `course-instructor` may:
- create and mutate Course Instructor application state
- decide whether a Course Instructor application is approved or rejected
- publish Course Instructor approval lifecycle events

---

## 3. Out of Scope

The following are out of scope for `course-instructor`:
- defining CI training levels or marks policy
- owning Course Instructor login credentials or portal sessions
- packaging training levels for payment
- owning CI agreement signature state
- initiating or verifying payment
- scheduling regional training sessions
- recording training marks or level completion
- activating a Course Instructor after training
- renewing or extending expired CI validity

Those belong to `academic-catalog`, `contracting`, `billing`, and `ci-training` respectively.

---

## 4. Ubiquitous Language

### Course Instructor
A person submitted by a franchisee to become selectable for level-scoped certificate requests after approval, CI Agreement validity, and completion of the corresponding CI training level.

### Course Instructor Application
The submitted Course Instructor details awaiting admin review.

Required application details are program, full name, date of birth, phone, email, address, city, blood group, education, occupation, and reference. The franchisee application does not choose whether training is required, does not upload training proof to skip training, does not choose initial training levels, and does not set CI validity dates.

### Approved Course Instructor
A Course Instructor application accepted by the assigned admin and handed off for CI credential issuance and mandatory training.

Approved Course Instructor does not mean active teacher.

Course Instructor application status is separate from agreement validity, payment entitlement, session assignment, and level validation.

### Valid Course Instructor
A Course Instructor whose CI Agreement has been signed by the Course Instructor and then by the franchisee. Valid Course Instructor means the CI relationship is valid, but it still does not mean the Course Instructor has completed training.

### CI Validity Term
The explicit `validFrom` and `validUntil` dates captured by the admin during Course Instructor approval and written into the CI Agreement.

### Level-Validated Course Instructor
A Course Instructor who is valid and has completed the CI training level required for a specific student level.

### Rejected Course Instructor
A Course Instructor application declined during admin review.

### Assigned Admin
The admin responsible for a franchise based on the franchise's assignment.

### Admin Scope
Staff admins may review Course Instructor applications only for franchises assigned to them. Super admins may review Course Instructor applications across all regions.
