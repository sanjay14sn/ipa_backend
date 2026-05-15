# Pending Plan: Course Instructor Module Completion

This plan is the continuation checklist for Flow 10 after the first module implementation pass. It audits the intended Course Instructor onboarding and training flow against the current backend and frontend code.

Audit scope:
- Backend: `ipa-new/src/modules/*`, remaining `ipa-new/src/contexts/*`, Flow 10 docs.
- Frontend: `IPA-frontend/app`, `IPA-frontend/services`, `IPA-frontend/hooks`.
- Rule target: new work must live in `src/modules`, use DDD/EDA boundaries, use facades for cross-module reads, and never import cross-module repositories for this feature.

Priority legend:
- P0: flow correctness, security, or data corruption risk.
- P1: required for end-to-end feature completion.
- P2: cleanup, migration hardening, or future maintainability.

## Target Flow To Preserve

1. Franchisee adds a Course Instructor application with required applicant details.
2. Franchisee does not choose whether training is required. Training is mandatory.
3. Assigned admin reviews CI details and approves or rejects.
4. Admin enters CI validity dates during approval.
5. Approval issues CI credentials and a CI Agreement.
6. CI signs the CI Agreement first.
7. Franchisee signs after CI signature.
8. Signed CI Agreement plus current validity window makes the CI a Valid Course Instructor.
9. Valid CI logs into CI portal and pays for CI training packages.
10. Packages are built from CI Training Levels, with a minimum of 3 levels per package.
11. Abacus target package layout is 1-3, 4-6, 7-9, 10-13 unless admin config changes it.
12. Payment grants entitlement, not completion.
13. Attendance is progression-locked by training level order.
14. Admin creates regional sessions by CI Training Level and region.
15. Eligible waiting CIs in the same region are assigned when a future session exists or is created.
16. Admin records marks against an assignment.
17. Passing marks complete that CI Training Level.
18. Completed CI Training Level maps to one or more student Levels.
19. Certificate request CI picker shows only CIs from the franchise who are currently valid and have completed the mapped CI Training Level.
20. Certificate request submit validates the selected CI again server-side.

## Current Implementation Snapshot

Already present in backend:
- `src/modules/course-instructor` exists with franchisee add/list/detail/status APIs and admin approve/reject APIs.
- `src/modules/ci-training` exists with package purchase, entitlement, progression, session assignment, waiting assignment, reassignment, marks completion, and eligibility reads.
- `partner-identity` has CI identity, CI login, refresh, logout, and `GET /ci/me`.
- `contracting` has CI Agreement type, CI signature, franchisee signature, and validity checks.
- `academic-catalog` has CI Training Levels and CI Training Packages.
- `billing` has Course Instructor payer support and CI payment verification.
- Certificate request backend now stores `certificate.instructorId` and validates CI eligibility through `CITrainingReadFacade`.
- Operations CI controllers were moved out of `operations`; only student/certification migration shell controllers remain there.

Still incomplete:
- Frontend is still mostly old CI workflow.
- Some backend endpoints are missing for admin and CI portal screens.
- Several old workflow states and models still exist and can mislead UI or future work.
- Payment and training writes need transaction/idempotency hardening.
- Some cross-module boundaries still use services or repositories directly instead of dedicated facades.

## Model Audit

This section identifies whether each model is correctly implemented for the target Flow 10 domain, whether it contains fields that should move to another owner, and whether it should be removed.

### Keep As Core Flow Models

- [ ] `CourseInstructor` in `src/modules/course-instructor/infrastructure/persistence/course-instructor.model.ts`
  - Correct purpose: CI application/profile owned by `course-instructor`.
  - Keep fields: `id`, `instructorCode`, `franchiseId`, `programId`, applicant details, application `status`, audit fields.
  - Problems to fix:
    - `validFrom` and `expiryDate` duplicate CI Agreement validity truth from `contracting`.
    - `trainingProof` is out of flow because training is mandatory.
    - associations to `CITraining` and `CILevelGraduation` create cross-module persistence coupling. Keep only if Sequelize model registration requires them; do not use them as domain navigation in services.
    - `orderLines` association is outside this flow and should be reviewed; CI use in this application is certificate selection, not ordering.
  - Removal/change action:
    - Remove `trainingProof`.
    - Stop reading/writing `validFrom` and `expiryDate` as behavior truth. Prefer removing after migration or marking as approval snapshot only.
    - Remove old status values from CI lifecycle after UI migration.

- [ ] `CourseInstructorIdentity` in `partner-identity`
  - Correct purpose: CI credentials/session identity.
  - Keep fields: `instructorId`, `franchiseId`, `programId`, `email`, `password`, `refreshToken`, `credentialsIssuedAt`, `mustChangePassword`, `isActive`.
  - Problems to fix:
    - `email` is nullable while login depends on email. Application DTO requires email, so model should be non-null unless there is a migration reason.
    - `refreshToken` single-column storage supports one active refresh token only. Acceptable for v1, but document if multi-device sessions are out of scope.
  - Removal/change action:
    - Make CI identity email required after legacy rows are handled.
    - Add password-change flow because `mustChangePassword` exists.

- [ ] `Agreement` in `contracting`
  - Correct purpose: shared agreement table extended to support CI Agreement signature order and validity.
  - Keep CI fields: `courseInstructorId`, `ciSignature`, `ciSignedAt`, `validFrom`, `validUntil`.
  - Problems to fix:
    - One generic `PendingSignature` status hides the distinct CI states: pending CI signature vs pending franchisee signature.
    - Many franchise financial fields are irrelevant for `CI_AGREEMENT`; acceptable only because this is a shared table. API responses should not expose them as meaningful CI agreement fields.
  - Removal/change action:
    - Add computed CI agreement phase in response instead of adding another table.
    - Do not create a separate CI agreement model unless shared table constraints become unmanageable.

- [ ] `CITrainingLevel` in `academic-catalog`
  - Correct purpose: catalog definition of CI Training Levels, marks policy, display order, and program ownership.
  - Keep fields: `programId`, `name`, `code`, `description`, `durationInDays`, marks policy, `displayOrder`, `isActive`.
  - Questionable field:
    - `fee` exists at level level, but target payment is package-level. This can remain for reporting/default pricing only if documented; package fee must be payment truth.
  - Removal/change action:
    - Decide whether `fee` is still needed. If not, remove it after package pricing is fully migrated.

- [ ] `Level.ciTrainingLevelId` in `academic-catalog`
  - Correct purpose: maps many student Levels to one CI Training Level, matching the requirement that one CI Training Level can validate multiple student levels.
  - Keep if the relationship remains "each student level requires one CI training level".
  - Limitation:
    - Does not support one student Level requiring multiple CI Training Levels. Current requirement does not need that.
  - Removal/change action:
    - Do not reintroduce old junction model unless requirements change to many-to-many.

- [ ] `CITrainingPackage` and `CITrainingPackageLevel` in `academic-catalog`
  - Correct purpose: admin-defined package definitions and ordered package composition.
  - Keep fields: `programId`, `packageOrder`, `fee`, `isActive`, package-level mapping rows.
  - Problems to fix:
    - Current validation prevents duplicate package order/code and validates each package internally, but does not prevent active packages from overlapping training levels across the same program.
    - No explicit min/max package size metadata is needed; minimum 3 is a rule, not a model.
  - Removal/change action:
    - Keep both models.
    - Add cross-package overlap validation.

- [ ] `CITrainingPurchase` and `CITrainingPurchasePackage` in `ci-training`
  - Correct purpose: purchase snapshot of CI-paid package entitlement.
  - Keep fields:
    - Purchase: instructor, franchise, program, total amount, currency, status, payment id, payment timestamps.
    - Purchase package snapshot: package id/order/code/name/fee and included training level ids.
  - Problems to fix:
    - `CITrainingPurchasePackage.trainingLevelIds` as JSONB is acceptable for immutable snapshot, but cannot enforce FK integrity. This is fine if treated as snapshot, not live relation.
    - Need unique/idempotency constraints around payment id and paid purchase.
  - Removal/change action:
    - Keep both. They are the correct payment/entitlement audit models.

- [ ] `CITrainingSession` in `ci-training`
  - Correct purpose: regional training date for one CI Training Level.
  - Keep fields: `trainingLevelId`, `region`, `sessionDate`, `notes`, `isActive`, audit fields.
  - Problems to fix:
    - Region should be normalized consistently at write time.
    - No capacity field is correct for v1 because the user explicitly agreed there is no capacity.
  - Removal/change action:
    - Keep. Do not add capacity in v1.

- [ ] `CITrainingAssignment` in `ci-training`
  - Correct purpose: waiting/assigned/completed/failed attempt record for a CI and level.
  - Keep fields: `trainingId`, `sessionId`, `instructorId`, `trainingLevelId`, `region`, status, theory/practical marks, pass flag, timestamps, notes.
  - Problems to fix:
    - Status mixes assignment state and attempt result. This is acceptable for v1, but service must preserve failed attempts and create new retake assignment records.
    - Needs validation against future session dates, marks totals, and agreement validity on completion.
  - Removal/change action:
    - Keep. If attempts become more complex later, split into `CITrainingAssignment` and `CITrainingAttempt`.

### Models That Are Questionable Or Should Be Removed

- [ ] `CITraining` in `ci-training`
  - Current purpose: per-CI, per-CI-training-level progression row.
  - Fit with flow: partially valid, because the flow needs entitlement/completion/progression per CI level.
  - Problems:
    - It stores `paid`, `isActive`, `isCompleted`, `marks`, `dateOfTraining`, and `additionalDetails`, which duplicate truth from purchases and assignments.
    - `amount` duplicates package purchase price and/or catalog level fee.
    - `dateOfTraining` duplicates session assignment.
    - `marks` duplicates assignment marks.
  - Recommended decision:
    - Short term: keep as a progression/read-state table because the current implementation depends on it.
    - Long term: convert it into a clean `CITrainingProgress` or `CITrainingEntitlement` model with only `instructorId`, `trainingLevelId`, `displayOrder`, entitlement state, and completion state, or remove it and compute from purchase snapshots plus assignments.
  - Removal/change action:
    - Remove `amount`, `dateOfTraining`, `marks`, `additionalDetails` if the table remains.
    - Rename to `CITrainingProgress` or `CITrainingEntitlement` if retained.

- [ ] `CITrainingFee` in `ci-training`
  - Current purpose: per-training fee allocation linked to `FranchiseePayment`.
  - Fit with flow: weak.
  - Problems:
    - CI pays for packages, not individual training rows.
    - Payment truth belongs to `billing` and package snapshot truth belongs to `CITrainingPurchase`.
    - The field `franchiseePaymentId` is misleading after Course Instructor payer support.
    - It duplicates purchase/payment data and can drift.
  - Recommended decision:
    - Remove unless finance reporting explicitly needs per-level allocation.
  - Removal action:
    - Stop creating `CITrainingFee` on payment capture.
    - Remove `CITrainingFeeRepository`, model export, associations from `CITraining` and `FranchiseePayment`, and table after migration.

- [ ] `CILevelGraduation` in `ci-training`
  - Current purpose: separate record when a CI completes a training level.
  - Fit with flow: questionable duplicate.
  - Problems:
    - Completion truth already exists in `CITrainingAssignment` with `COMPLETED` and in `CITraining.isCompleted`.
    - `certificateNumber` is not part of the requested CI training flow.
    - The term "graduation" is not part of the agreed language; target term is completed/level-validated CI Training Level.
  - Recommended decision:
    - Remove unless there is a real certificate/document issued to CIs after training.
  - Removal action:
    - Use completed assignments/progression for eligibility.
    - Remove graduation repository/model/frontend graduation history once no references remain.

- [ ] `TrainingLevel` in `src/contexts/ci-training-curriculum`
  - Current purpose: old CI training curriculum level.
  - Fit with flow: obsolete.
  - Problems:
    - Replaced by `academic-catalog.CITrainingLevel`.
    - Still imported into `contextModelPool`.
    - Table name `training_level` can confuse it with student levels and CI Training Levels.
  - Removal action:
    - Remove from `model-pool`.
    - Delete `src/contexts/ci-training-curriculum/**` after migration.

- [ ] `CITrainingLevelLevel` in `src/contexts/ci-training-curriculum`
  - Current purpose: old junction between old `TrainingLevel` and student `Level`.
  - Fit with flow: obsolete for current requirement.
  - Problems:
    - Replaced by `Level.ciTrainingLevelId` for one CI Training Level to many student Levels.
    - Still imported into `contextModelPool`.
  - Removal action:
    - Remove from `model-pool`.
    - Drop/delete with old curriculum context after data migration.

- [ ] Old context `CourseInstructor`, `CITraining`, `CITrainingFee`, and `CILevelGraduation` models in `src/contexts/course-instructor`
  - Fit with flow: obsolete.
  - Problems:
    - Duplicates new module models with the same names/concepts.
    - Encourages accidental imports from `contexts`.
  - Removal action:
    - Delete entire `src/contexts/course-instructor/**` once no references remain.

- [ ] `FranchiseePayment` in `billing`
  - Current purpose: generic payment record, still named for franchisee.
  - Fit with flow: works functionally after `payerType` and `courseInstructorId`, but the name is misleading.
  - Problems:
    - Table/model name encourages wrong assumptions that `franchiseeId` is always present.
    - Association to `CITrainingFee` should go away if `CITrainingFee` is removed.
  - Recommended decision:
    - Keep table for now to avoid a large rename.
    - Rename in a later migration to `PaymentRecord` if feasible.

### Models Not Needed For V1 Flow

Do not add these unless a future requirement explicitly asks for them:

- [ ] `CITrainingCapacity` or session capacity model.
  - Not needed because sessions have no capacity limit in v1.

- [ ] Separate `CITrainingWaitlist` model.
  - Not needed because `CITrainingAssignment` with `WAITING` covers waiting CIs.

- [ ] Separate `CITrainingAttempt` model.
  - Not needed for v1 if `CITrainingAssignment` continues to preserve failed attempts. Add only if attempt history becomes more complex.

- [ ] Separate `CIAgreement` model.
  - Not needed because `Agreement` already supports `AgreementType.CI_AGREEMENT` and CI signature fields.

- [ ] Separate many-to-many CI Training Level to student Level junction.
  - Not needed for the agreed rule. `Level.ciTrainingLevelId` supports one CI Training Level validating multiple student Levels.

- [ ] CI teaching assignment/classroom model.
  - Out of scope. The application only uses CI selection during certificate requests.

## P0: Correctness And Boundary Fixes

- [ ] Add a backend smoke test or app bootstrap test for module dependency cycles.
  - Current concern: `CourseInstructorModule`, `CITrainingModule`, `PartnerIdentityModule`, and `ContractingModule` use `forwardRef` in several places. Build success is not enough; verify Nest runtime injection.
  - Acceptance: `npm run build` and an app bootstrap/e2e health check pass.

- [ ] Guard CI payment events in communications.
  - Current issue: `NotificationEventListener.handlePaymentVerified` sends a franchisee notification using `event.franchiseeId`, but CI payments emit `franchiseeId: null`.
  - Required fix: for `PaymentType.CI_TRAINING_FEE`, either send a CI notification through CI identity or skip the franchisee payment notification. Do not write notifications with null recipient ids.

- [ ] Restrict the franchisee generic payment initiate endpoint from initiating CI training fee payments.
  - Current issue: `POST /billing/payment/initiate` accepts arbitrary `PaymentType`, so a franchisee can still initiate `CI_TRAINING_FEE` through the old path.
  - Required fix: only `ci-training` through the CI portal should initiate `CI_TRAINING_FEE`; block this type in franchisee billing controller/service unless payer is `COURSE_INSTRUCTOR`.

- [ ] Remove or hard-block legacy `ciTrainingIds` payment capture path after frontend migration.
  - Current issue: `CITrainingService.onPaymentCaptured` still accepts `event.ciTrainingIds`, which belongs to the old level-payment flow.
  - Target: package purchase capture should use `ciTrainingPurchaseId` only.

- [ ] Make CI training purchase initiation transactional.
  - Current issue: `initiatePackagePurchase` creates a purchase and package snapshot, then calls billing. If billing initiation fails, a pending purchase without payment order can remain.
  - Required fix: wrap purchase plus package snapshot plus payment reference update in a transaction, or add an explicit failed/abandoned recovery path.

- [ ] Make CI payment capture idempotent and transactional.
  - Current issue: payment capture updates purchase, trainings, fee rows, and assignments in multiple steps. A mid-failure can leave paid purchase without assignments or paid trainings without purchase status.
  - Required fix: transaction boundary around capture handling; unique constraints or idempotency checks for purchase payment capture and fee/entitlement rows.

- [ ] Fix franchisee access control on active training read.
  - Current issue: `GET /course-instructor/:id/active-training-level` does not verify that the CI belongs to the current franchise.
  - Recommended fix: either remove the endpoint if no longer needed, or route through `CourseInstructorReadFacade` ownership validation before returning training data.

- [ ] Enforce agreement validity at training completion time.
  - Current issue: validity is checked when assigning to a session, but completion should also verify the CI is currently valid because expired validity blocks training attendance.
  - Required fix: `completeAssignment` should check current agreement validity before accepting marks.

- [ ] Enforce session date rules for marks completion.
  - Current issue: admin can complete an assignment for a future session.
  - Recommended fix: only allow completion on or after `sessionDate`, unless a super admin override is explicitly added and documented.

## P1: Course Instructor Module

- [ ] Replace old CI lifecycle statuses with split status language.
  - Current issue: `CiStatus` still includes `Payment`, `Training`, and `Active`, and `CourseInstructorEntity` still has `scheduleTrainingPayment`, `enterTraining`, and `activate`.
  - Target: `course-instructor` owns only application status: `Pending`, `Approved`, `Rejected`, optionally `Inactive`.
  - Display statuses like "credentials issued", "agreement pending CI signature", "valid", "package payment pending", "waiting for session", and "level validated" should be computed from owning modules.

- [ ] Remove `trainingProof` from backend model, DTOs, mappers, and frontend displays.
  - Current issue: `CourseInstructor.trainingProof` still exists in the new model and frontend detail screens still display it.
  - Target: no training proof can skip mandatory training.

- [ ] Stop storing CI validity as independent truth on `CourseInstructor`.
  - Current issue: `CourseInstructor.validFrom` and `expiryDate` are written during approval while `Agreement.validFrom` and `validUntil` are the intended truth.
  - Recommended decision: pass validity dates through the approval event to `contracting`, but do not use CI table validity for behavior. Remove the columns later if not needed for audit.

- [ ] Add idempotency for approval side effects.
  - Current issue: approval publishes `COURSE_INSTRUCTOR_APPROVED`; if one listener fails, credentials/agreement/training bootstrap can be partially created.
  - Required fix: listeners should be idempotent, and approval side effects should be retryable through outbox or repair command.

- [ ] Add an admin detail response that includes onboarding summary.
  - Current issue: franchisee has `/course-instructor/:id/onboarding-status`; admin detail returns only CI row.
  - Target: admin review/detail can see credentials, agreement state, validity, package/payment/training state, and latest session assignment.

## P1: Partner Identity And CI Portal

- [ ] Add CI password change/reset flow.
  - Current issue: CI credentials have `mustChangePassword`, but no CI password change screen/API is present.
  - Required API options: `POST /ci/change-password`, admin reset, or first-login forced password change.

- [ ] Add notification/email for issued CI credentials.
  - Current issue: `CourseInstructorCredentialsIssuedEvent` exists, but communications does not handle it.
  - Required fix: send credentials or password setup link to the CI email. Prefer setup link over plain password if feasible.

- [ ] Build frontend CI portal.
  - Missing screens:
    - `/ci/login`
    - CI authenticated layout/session handling
    - `/ci/agreement`
    - `/ci/training/packages`
    - package payment checkout and verify
    - `/ci/training/progress`
    - `/ci/training/upcoming`
  - Current frontend search shows no CI portal routes or CI auth client.

- [ ] Add CI auth client services and cookie/session handling in frontend.
  - Required service calls:
    - `POST /ci/login`
    - `POST /ci/refresh`
    - `POST /ci/logout`
    - `GET /ci/me`
  - Keep CI user state separate from franchisee/admin state.

## P1: Contracting And Agreement

- [ ] Represent CI Agreement signature phase explicitly in API response.
  - Current issue: both "pending CI signature" and "pending franchisee signature" are stored as `PendingSignature`; consumers must infer from `ciSignedAt`.
  - Recommended fix: add computed response state like `PENDING_CI_SIGNATURE`, `PENDING_FRANCHISEE_SIGNATURE`, `SIGNED`, `EXPIRED`.

- [ ] Emit agreement-issued event when CI Agreement is issued.
  - Current issue: franchise agreements emit `AgreementIssuedEvent` on send-for-signature; CI agreement issuance currently creates a pending agreement but does not emit the same issued event.
  - Required decision: either emit a CI-specific agreement-issued event or document why CI agreement issuance is intentionally silent.

- [ ] Ensure `AgreementSignedEvent` consumers ignore CI agreements unless intended.
  - Current issue: CI agreement franchisee signature emits `AgreementSignedEvent`. Any listener assuming franchise/program agreements must check `AgreementType`.
  - Verify existing listeners and add guards where needed.

- [ ] Add CI agreement admin visibility if operations needs review/support.
  - Current franchisee and CI reads exist, but there is no dedicated admin list/detail for CI agreements.
  - Recommended endpoint: filter existing admin agreement views by `type=CI_AGREEMENT` and `courseInstructorId`.

- [ ] Define renewal/extension handling as out of v1.
  - Current target says expired validity blocks training/payment/certificate selection. If extension is needed later, add a separate renewal flow rather than editing signed agreement history.

## P1: Academic Catalog

- [ ] Add package overlap/gap validation.
  - Current implementation validates minimum 3 levels and contiguous levels inside one package, but does not prevent overlapping packages for the same program.
  - Required fix: for active packages in a program, CI Training Level ranges must not overlap. Decide whether gaps are allowed; recommended default for Abacus is no gaps across the active package ladder.

- [ ] Add default package generator for Abacus.
  - Target default: 1-3, 4-6, 7-9, 10-13.
  - Recommended command/API: "generate default CI training packages for program" after 13 levels exist.

- [ ] Add a clear mapping API from CI Training Level to student Levels.
  - Current implementation stores `Level.ciTrainingLevelId`, which supports one CI Training Level mapping to many student Levels.
  - Missing: admin UX/API to manage that mapping directly by CI Training Level.
  - Required endpoint option: `PATCH /catalog/ci-training-level/:id/student-levels`.

- [ ] Align catalog route prefix with docs.
  - Current backend controller prefix is `/catalog`; Flow 10 docs list `/admin/catalog`.
  - Required decision: either update docs/frontend to `/catalog` with admin guard, or move admin catalog routes to `/admin/catalog`.

- [ ] Add package read/admin screens to frontend.
  - Current frontend has CI Training Level management but no CI Training Package management.
  - Missing UI: package create/edit, package active toggle, level range selection, fee, package order, validation error display.

- [ ] Protect catalog edits that would invalidate existing purchases.
  - Current purchase snapshots protect paid purchases from price/composition changes, but active package edits may confuse pending purchases.
  - Required rule: changing active package composition should not mutate existing purchase snapshots. Pending purchases should either use snapshot terms or be expired/recreated.

## P1: Billing

- [ ] Add CI payment abandon API.
  - Current CI billing controller has verify only.
  - Required endpoint: `POST /ci/billing/payment/abandon` using `courseInstructorId`.

- [ ] Add CI payer filters in admin payment listing.
  - Current admin payment UI groups by franchise and assumes franchisee payments.
  - Required backend/frontend support: `payerType`, `courseInstructorId`, CI name/code, and package purchase reference.

- [ ] Introduce a Billing command facade for CI training payment initiation.
  - Current issue: `CITrainingService` injects `PaymentService` directly from `billing`.
  - Recommended fix: export `BillingCommandFacade` or `TrainingPaymentGateway` from billing with only `initiateCourseInstructorTrainingPayment`.

- [ ] Remove direct cross-module repository imports from Flow 10 paths.
  - Current related examples:
    - `contracting` imports billing/franchise repositories in `AgreementsService`.
    - `communications` imports partner identity repository.
    - `franchise-network` imports contracting service.
  - Recommended fix for touched CI flow: introduce small read/command facades instead of importing another module's repositories.

- [ ] Consider renaming `FranchiseePayment` model later.
  - Current model/table name is still franchisee-specific while payer type now supports Course Instructor.
  - This is not a blocker if the table is intentionally generic internally, but future code should not assume every payment has a franchisee.

## P1: CI Training

- [ ] Add admin list/detail APIs for sessions and assignments.
  - Current admin APIs create/update/reassign/complete but do not list sessions, waiting assignments, assigned CIs, completed attempts, or failed attempts.
  - Needed by frontend:
    - list sessions by region, level, date range
    - list assignments by session
    - list waiting assignments by region and level
    - list instructor training progress by CI

- [ ] Fix reassignment route contract.
  - Current route is `POST /admin/ci-training/session/:id/reassign`, but the `:id` parameter is ignored and the DTO carries both `assignmentId` and `targetSessionId`.
  - Recommended fix: use either `POST /admin/ci-training/assignment/:id/reassign` with `{ targetSessionId }`, or make `:id` the target session and validate it explicitly.

- [ ] Tighten reassignment allowed states.
  - Current code blocks only `COMPLETED`.
  - Target: reassignment should apply to active assigned/waiting attempts before completion. Failed attempts should create a new retake assignment, not move the failed assignment.

- [ ] Validate marks against catalog totals.
  - Current code checks pass marks but does not clearly reject marks above total or negative marks.
  - Required fix: theory marks must be between 0 and theory total; practical marks must be between 0 and practical total when provided.

- [ ] Preserve attempt history cleanly.
  - Current failed attempts remain as `FAILED`, and a new assignment is created through the retake path, but progress response uses a latest-by-training map that can become order-dependent.
  - Required fix: sort attempts by attempted/assigned date, expose full attempts, and expose current attempt separately.

- [ ] Normalize region storage consistently.
  - Current region matching lowercases for comparison in some methods, but stored session/assignment region can preserve arbitrary casing.
  - Required fix: choose canonical region storage, probably trimmed lower-case plus display label if needed.

- [ ] Add no-capacity rule as an explicit invariant.
  - Current implementation assigns all waiting CIs to a future session. Keep this behavior and document/test that sessions have no capacity in v1.

- [ ] Add package entitlement visibility.
  - Current CI portal API can list packages/progress/upcoming. Admin and franchisee status screens need package purchase/payment state and waiting reasons.

- [ ] Revisit `CITrainingFee`.
  - Current implementation creates fee rows per training level on package payment capture.
  - Flow source of truth can be `CITrainingPurchase` and `CITrainingPurchasePackage`. If no reporting requires `CITrainingFee`, remove it after migration. If kept, rename/document it as a derived payment allocation ledger.

- [ ] Revisit `CILevelGraduation`.
  - Current implementation stores both completed `CITraining` rows and `CILevelGraduation`.
  - If graduation is only an eligibility index, make it a read model or remove it and query passed assignments/completed trainings directly.

## P1: Certification

- [ ] Move certification out of old `contexts` if this flow continues to change it.
  - Current certificate request write still lives in `src/contexts/certification`, exposed through `src/modules/operations/api/controllers/certification.controller.ts`.
  - User rule says new feature changes should be in `src/modules`.
  - Recommended fix: create `src/modules/certification` and move request validation there, or explicitly mark old context migration as a separate scheduled task before more CI work lands.

- [ ] Remove `courseInstructerId` typo alias after frontend migration.
  - Current backend accepts both `courseInstructorId` and `courseInstructerId`.
  - Current frontend mostly sends `courseInstructorId`, but `services/student.service.ts` still documents the typo alias.

- [ ] Add bulk certificate request server-side transaction.
  - Current frontend bulk flow sends multiple individual `/certification/request` calls.
  - Recommended fix: backend bulk endpoint validates all rows first, then creates all requests or none.

- [ ] Keep certificate eligibility as a read facade call.
  - Current service uses `CITrainingReadFacade`, which matches the rule.
  - Do not import CI training repositories into certification.

## P1: Frontend Flow Completion

- [ ] Replace old franchisee CI status tabs.
  - Current franchisee CI page groups by `Active`, `Training`, and `Payment`.
  - Target: show computed onboarding states:
    - Pending admin approval
    - Rejected
    - Approved, credentials issued
    - Agreement pending CI signature
    - Agreement pending franchisee signature
    - Valid, training payment pending
    - Waiting for session
    - Assigned to upcoming session
    - Level validated
    - Expired validity

- [ ] Add franchisee CI onboarding status calls.
  - Current backend has `GET /course-instructor/:id/onboarding-status`.
  - Frontend currently maps only raw CI row status.

- [ ] Add franchisee CI Agreement signing UI.
  - Backend has:
    - `GET /contracting/ci-agreements`
    - `POST /contracting/ci-agreements/:id/sign-franchisee`
  - Missing frontend screen/action for franchisee to sign after CI signature.

- [ ] Replace old franchisee training payment components.
  - Current components still reference request-training, multi-level training by raw level ids, and legacy payment helpers.
  - Target: CI pays in CI portal only. Franchisee should not initiate CI training payment.

- [ ] Replace admin approval prompt with a real approval modal.
  - Current admin approval uses `window.prompt` for validity dates.
  - Required UI: date inputs, validation, review details, approve/reject buttons, loading/error states.

- [ ] Replace admin CI training monitor.
  - Current admin CI training screen derives pending/completed from old CI statuses and calls removed endpoints:
    - `/admin/course-instructor/:id/next-completable-training`
    - `/admin/course-instructor/training/:trainingId/complete`
  - Target: session/assignment management against `/admin/ci-training/*`.

- [ ] Add admin session management UI.
  - Missing:
    - create regional session by CI Training Level and date
    - list sessions
    - list assigned/waiting CIs
    - reassign assignment to future same-level session
    - record theory/practical marks

- [ ] Add admin package management UI.
  - Missing:
    - create/edit package with minimum 3 levels
    - package order
    - fee
    - active/inactive
    - display package coverage for Abacus 13 levels

- [ ] Add CI Training Level to student Level mapping UI.
  - Current CI Training Level screen does not manage which student levels each CI training level validates.

- [ ] Update certificate request modals to pass program id when loading eligible CIs.
  - Current frontend calls `getEligibleCourseInstructorsForCertificate(levelIds)` without `programId`.
  - Backend can infer by level mapping, but passing program id makes intent explicit and avoids ambiguity.

- [ ] Add CI portal checkout using CI billing routes.
  - Required calls:
    - `POST /ci/training/purchase/initiate`
    - Razorpay checkout
    - `POST /ci/billing/payment/verify`
    - `POST /ci/billing/payment/abandon` after backend endpoint exists

## P2: Cleanup And Removal Candidates

Remove only after references are cleared and tests pass.

- [ ] Delete `src/contexts/course-instructor/**`.
  - Reason: new `src/modules/course-instructor` owns CI application/approval.
  - Current old context is not imported by app module, but source remains and can confuse future work.

- [ ] Delete `src/contexts/ci-training-curriculum/**`.
  - Reason: new `academic-catalog` owns CI Training Levels and packages.
  - Blocker: `src/infrastructure/database/model-pool.ts` still imports `TrainingLevel` and `CITrainingLevelLevel` into `contextModelPool`.

- [ ] Remove old `TrainingLevel` and `CITrainingLevelLevel` from `model-pool`.
  - Reason: old context curriculum tables are not part of target Flow 10.
  - Migration note: verify no database sync/migration still depends on these classes.

- [ ] Remove or refactor `CITrainingFee`.
  - Reason: package purchase/payment truth is already represented by `CITrainingPurchase`, `CITrainingPurchasePackage`, and billing payment record.
  - Remove if no finance report needs per-level allocation.
  - If kept, rename fields away from `franchiseePaymentId` and document it as a derived allocation ledger, not entitlement truth.

- [ ] Remove or refactor `CILevelGraduation`.
  - Reason: completed training truth is already represented by completed/passed assignments and progression state.
  - Remove if no CI graduation certificate/document is issued.
  - If kept, rename to a read model matching domain language, such as `CITrainingLevelCompletion`.

- [ ] Refactor `CITraining` into a cleaner progression/entitlement model.
  - Reason: current model duplicates amount, marks, session date, assignment state, and completion state.
  - Short-term keep because current service depends on it.
  - Long-term either rename to `CITrainingProgress` and remove duplicate fields, or compute progression from purchases and assignments.

- [ ] Remove `CourseInstructor.trainingProof`.
  - Reason: training is mandatory and proof cannot skip training.

- [ ] Remove or demote `CourseInstructor.validFrom` and `CourseInstructor.expiryDate`.
  - Reason: agreement validity belongs to `contracting.Agreement`.
  - Keep only as an approval snapshot if a reporting requirement exists.

- [ ] Remove stale associations that are outside Flow 10.
  - Candidate: `CourseInstructor.orderLines`, unless another implemented module still uses CI order lines.
  - Candidate: `FranchiseePayment.ciTrainingFees`, if `CITrainingFee` is removed.

- [ ] Remove old Course Instructor training routes from frontend services.
  - Remove references to:
    - `scheduleTrainingAdmin`
    - `getNextCompletableTrainingId`
    - `completeTraining(trainingId)` against `/admin/course-instructor/training/:id/complete`
    - `approveTraining`
    - old request-training components

- [ ] Remove old frontend training proof displays and types.
  - Remove `trainingProof` from:
    - `services/course-instructor.service.ts`
    - admin approval detail components
    - any add/edit CI form remnants

- [ ] Remove old frontend payment helpers.
  - Remove or replace:
    - `initiateCITrainingPayment`
    - `initiateMultiLevelCITrainingPayment`
    - `verifyMultiLevelCITrainingPayment` if it still uses franchisee billing
    - `MultiLevelTrainingPaymentModal` once CI portal package purchase replaces it

- [ ] Remove `CiMaterialsOrderNeededEvent` if CI training materials order is not part of Flow 10.
  - Current event still exists in shared events, but the target flow does not require material ordering after CI payment.
  - If material ordering is required later, model it as a fulfillment/order-management flow with explicit requirements.

- [ ] Remove old CI status values after UI migration.
  - Candidate removals: `Payment`, `Training`, `Active` as workflow statuses.
  - Keep `Inactive` only if there is a real manual deactivate/reactivate use case.

- [ ] Decide whether to keep `CITrainingFee`.
  - Remove if `CITrainingPurchase` and purchase package snapshots are the payment audit source.
  - Keep only if reporting needs per-level fee allocation.

- [ ] Decide whether to keep `CILevelGraduation`.
  - Remove if completed CI training assignments are the level validation truth.
  - Keep only as a documented read model or certificate eligibility cache.

## DDD/EDA Rule Conformance Tasks

- [ ] Add explicit module boundary checklist to Flow 10 docs.
  - Reads across modules use read facades.
  - Commands across modules use command facades or domain events, not repositories.
  - Events are not used for synchronous reads.
  - No new code in `src/contexts` for this feature.

- [ ] Replace cross-module repository imports in touched Flow 10 paths.
  - For CI flow, prioritize:
    - `contracting` reads from franchise/billing through facades.
    - `communications` reads CI/franchisee contact through identity facade or event payload.
    - `ci-training` initiates payment through billing command facade.

- [ ] Keep event listeners idempotent.
  - `COURSE_INSTRUCTOR_APPROVED` listeners should safely rerun:
    - issue credentials once
    - issue CI Agreement once
    - bootstrap training rows once

- [ ] Consider using the existing outbox model for critical handoffs.
  - Approval, credential issuance, agreement issuance, payment capture, and training completion are business-critical state transitions.

## Verification Plan

Backend tests to add:
- [ ] Course Instructor application required fields; no training proof/optional training.
- [ ] Admin approval scope by assigned admin and super admin.
- [ ] Approval side effects are idempotent.
- [ ] CI Agreement signature order: CI first, franchisee second.
- [ ] Expired agreement blocks CI package payment.
- [ ] Expired agreement blocks training completion.
- [ ] Package validation: minimum 3, contiguous, no overlap, no skipped purchase.
- [ ] Package payment capture grants entitlement, not completion.
- [ ] Waiting assignment is created when no future session exists.
- [ ] Future session creation assigns all eligible waiting CIs in region.
- [ ] Manual reassignment only to future active same-region same-level session.
- [ ] Marks validation: totals, pass/fail, practical required.
- [ ] Failed attempt creates retake eligibility without repayment.
- [ ] Certificate eligible CI list filters by franchise, program, student level mapping, completed CI level, and current validity.
- [ ] Certificate request submit rejects an ineligible CI.
- [ ] Payment event listeners ignore or correctly handle `franchiseeId: null`.

Frontend tests/smoke paths:
- [ ] Franchisee adds CI with simplified mandatory-training form.
- [ ] Admin approves with validity dates through modal.
- [ ] CI logs in and signs agreement.
- [ ] Franchisee signs CI agreement after CI signature.
- [ ] CI buys next package and verifies payment.
- [ ] Admin creates session and sees waiting CI assigned.
- [ ] Admin records marks and sees level completion.
- [ ] Certificate request modal shows only eligible CIs.
- [ ] Bulk certificate request handles mixed levels correctly or blocks when one CI is not eligible for all selected levels.

Manual end-to-end scenarios:
- [ ] CI approved before regional Level 1 session date is assigned to that session.
- [ ] CI approved after regional Level 1 session date waits for the next future session.
- [ ] CI paid for Levels 1-3 completes Level 1 and only then becomes eligible for Level 2 session assignment.
- [ ] CI fails Level 1 and gets retake assignment without paying again.
- [ ] CI completes Level 1 and appears for a Level 1 certificate request but not Level 2.
- [ ] CI agreement expires after completion; CI no longer appears in certificate selector until renewal exists.

## Recommended Implementation Order

1. P0 backend hardening:
   - payment event guard
   - block legacy CI payment initiation
   - active-training ownership guard/remove
   - completion validity/date checks
   - build/bootstrap smoke

2. Backend API completion:
   - admin session/assignment list APIs
   - CI payment abandon
   - package overlap validation/default package generator
   - mapping API for CI Training Level to student Levels
   - computed onboarding status for admin/franchisee

3. Boundary cleanup:
   - billing command facade
   - facade replacements for touched cross-module repository reads
   - idempotent listeners and transaction boundaries

4. Frontend migration:
   - admin approval modal
   - CI portal auth/agreement/package/progress/upcoming
   - franchisee CI agreement signing
   - admin session/assignment/marks UI
   - certificate selector final integration

5. Remove old flow:
   - old contexts
   - old model-pool entries
   - old frontend CI training/payment components
   - old statuses and training proof fields

6. Full verification:
   - backend unit/integration tests
   - frontend typecheck/build
   - manual end-to-end flow through franchisee, admin, and CI portal.
