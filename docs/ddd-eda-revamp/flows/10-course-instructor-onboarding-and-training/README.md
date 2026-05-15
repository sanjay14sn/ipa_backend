# Flow 10: Course Instructor Onboarding And Training

## Goal

Flow 10 creates the target Course Instructor lifecycle:
- franchisee submits a Course Instructor application
- assigned admin approves or rejects it
- approved CI receives CI portal access
- CI Agreement is issued automatically
- CI signs first, then franchisee signs
- signed agreement makes the CI valid for the validity period
- valid CI pays for training packages
- paid entitlement and progression assign the CI to regional sessions
- admin records marks and completion
- completed CI Training Levels make the CI selectable for certificate requests at mapped student levels

---

## Participating Contexts

Main path:
- `course-instructor`
- `partner-identity`
- `contracting`
- `academic-catalog`
- `billing`
- `ci-training`
- `certification`

Supporting side effects:
- `communications`

Existing migration shells to retire from this flow:
- `src/contexts/course-instructor`
- `src/contexts/ci-training-curriculum`
- `src/modules/operations/api/controllers/course-instructor.controller.ts`
- `src/modules/operations/api/controllers/training-curriculum.controller.ts`

---

## Ownership Summary

`course-instructor` owns CI application and approval.

`partner-identity` owns CI credentials, login, refresh/logout, and CI session identity.

`contracting` owns CI Agreement signature state, validity dates, and agreement lifecycle.

`academic-catalog` owns CI Training Levels, CI Training Packages, marks policy, and the mapping from CI Training Levels to student Levels.

`billing` owns payment records, payer identity, gateway linkage, and payment capture.

`ci-training` owns paid entitlement, regional session assignment, attempts, marks result, progression, and level validation.

`certification` owns certificate request state and must validate the selected CI through a read-only `ci-training` eligibility contract.

---

## Happy Path

1. Franchisee submits CI details for one program.
2. `course-instructor` stores the application in pending approval.
3. Assigned staff admin or super admin reviews the details.
4. Admin enters `validFrom` and `validUntil`.
5. Admin approves the CI.
6. `course-instructor` publishes the approval handoff.
7. `partner-identity` issues CI portal credentials.
8. `contracting` automatically issues a CI Agreement with pending CI signature state.
9. CI logs into CI portal and signs the CI Agreement.
10. Franchisee can view the agreement earlier, but can sign only after CI signature.
11. Franchisee signs; the agreement becomes signed.
12. The CI is now a Valid Course Instructor while current date is inside validity dates.
13. CI buys the next unpaid package or multiple consecutive unpaid packages.
14. `billing` captures CI-paid payment and emits capture.
15. `ci-training` marks the package snapshot as paid and grants entitlement to included CI Training Levels.
16. `ci-training` evaluates the earliest entitled incomplete CI Training Level.
17. If prerequisites are complete and a future regional session exists, CI is assigned.
18. If no future session exists, CI waits for that level and franchise region.
19. When admin creates a future session, all eligible waiting CIs for that region and level are assigned because sessions have no v1 capacity limit.
20. Admin records theory/practical marks for each assigned CI.
21. Passing marks complete the CI Training Level.
22. Completion grants certificate selector eligibility for every student Level mapped to that CI Training Level.
23. Franchisee certificate request UI lists only eligible CIs for the student's program and level.
24. `certification` validates the selected CI again before persisting the certificate request.

---

## Key Business Rules

- Training is mandatory for every new CI.
- Training proof and training-required choices are removed from the franchisee add-CI form.
- Approval does not mean the CI can teach or be selected for certificates.
- Valid CI means the CI Agreement is signed by CI and franchisee and the validity window includes the current date.
- Expired validity blocks new training payment, training attendance, and certificate selection. Training history remains.
- Renewal or extension of expired CI validity is out of v1 scope.
- Packages are built from CI Training Levels, not student Levels.
- Package purchases must be consecutive; no skipped unpaid package.
- Advance purchase is allowed, but attendance and certificate eligibility are progression-locked.
- A failed attempt does not consume entitlement; the CI retakes the same paid level.
- Session region comes from the CI's franchise region/state, not the CI's personal address.
- Staff admins are region-scoped. Super admins can operate across regions.
- Sessions have no capacity limit in v1.

---

## Catalog Model

`academic-catalog` must support:
- CI Training Level definitions under a program
- marks policy: theory total/pass, practical total/pass, practical required flag
- mapping from one CI Training Level to one or more student Levels
- CI Training Package definitions under a program
- package fee at package level
- package composition as a contiguous ordered range of CI Training Levels

For Abacus with thirteen CI Training Levels, default packages are:
- package 1: CI Training Levels 1-3
- package 2: CI Training Levels 4-6
- package 3: CI Training Levels 7-9
- package 4: CI Training Levels 10-13

---

## API Surface Plan

Franchisee:
- `POST /course-instructor`
- `GET /course-instructor`
- `GET /course-instructor/:id/onboarding-status`
- `GET /contracting/ci-agreements`
- `POST /contracting/ci-agreements/:id/sign-franchisee`
- `GET /course-instructor/eligible-for-certificate?programId=&levelId=`
- `POST /certification/request`

Admin:
- `GET /admin/course-instructor`
- `GET /admin/course-instructor/:id`
- `PATCH /admin/course-instructor/:id/approve`
- `PATCH /admin/course-instructor/:id/reject`
- `POST /admin/catalog/ci-training-package`
- `PATCH /admin/catalog/ci-training-package/:id`
- `POST /admin/ci-training/session`
- `PATCH /admin/ci-training/session/:id`
- `POST /admin/ci-training/session/:id/reassign`
- `PATCH /admin/ci-training/assignment/:id/complete`

CI portal:
- `POST /ci/login`
- `POST /ci/refresh`
- `POST /ci/logout`
- `GET /ci/me`
- `GET /ci/agreement`
- `POST /ci/agreement/:id/sign`
- `GET /ci/training/packages`
- `POST /ci/training/purchase/initiate`
- `POST /ci/billing/payment/verify`
- `GET /ci/training/progress`
- `GET /ci/training/upcoming`

---

## Persistence Plan

New or migrated tables should represent:
- Course Instructor application/profile with approval status, franchise, program, and admin approval metadata
- CI identity credentials or CI credential fields in `partner-identity`
- CI Agreement type/status/signature fields in `contracting`
- CI Training Package and package-level mapping in `academic-catalog`
- payment payer type and payer id in `billing`
- CI training purchase snapshot
- CI training entitlement
- regional training session
- session assignment
- training attempt/result

The existing `certificate.instructorId` field should be used, but the request DTO/service must start accepting and persisting the selected CI.

---

## Frontend Plan

Franchisee portal:
- simplify Add CI modal to required applicant fields only
- remove training proof, training required, initial level, and expiry fields
- show CI onboarding status from split backend state
- expose CI Agreement tracking and franchisee signature action
- update certificate request modals to load eligible CIs by student program and level

Admin portal:
- update CI approval screen to require `validFrom` and `validUntil`
- show pending/approved/rejected applications scoped by admin region
- add CI Training Package management
- add Regional Training Session management
- add session assignment/reassignment and marks entry workflows

CI portal:
- login and account shell
- CI Agreement signing screen
- package purchase screen
- payment verification handling
- training progress screen
- upcoming session screen

---

## Migration Notes

Build new feature ownership under `src/modules/`.

Preserve route names where useful for frontend compatibility, but move controllers out of `operations` and into owning modules.

Replace the old single `CiStatus` workflow with split ownership and computed display status.

Replace frontend certificate request typo `courseInstructerId` with `courseInstructorId` and ensure backend persists `instructorId`.

Stop using old behavior where training proof can skip training.

