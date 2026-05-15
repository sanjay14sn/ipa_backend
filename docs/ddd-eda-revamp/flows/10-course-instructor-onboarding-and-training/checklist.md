# Flow 10 Checklist: Course Instructor Onboarding And Training

## Backend

- [ ] Create `src/modules/course-instructor`
- [ ] Create `src/modules/ci-training`
- [ ] Extend `partner-identity` for CI credentials and CI JWT payload/guards
- [ ] Extend `contracting` with CI Agreement type, ordered signatures, and validity dates
- [ ] Extend `academic-catalog` with CI Training Packages and package-level validation
- [ ] Extend `billing` with payer type and Course Instructor payer support
- [ ] Move CI controllers out of `operations` migration shell
- [ ] Persist selected `certificate.instructorId`
- [ ] Add CI eligibility validation to certificate request writes

## Course Instructor

- [ ] Franchisee add-CI accepts all required applicant fields
- [ ] Training proof and optional-training inputs are removed
- [ ] Admin approval requires `validFrom` and `validUntil`
- [ ] Staff admins see only assigned-region CI applications
- [ ] Super admins see all CI applications

## Agreement And Identity

- [ ] Approval issues CI credentials
- [ ] Approval auto-issues CI Agreement
- [ ] CI signs first
- [ ] Franchisee can view before CI signs but can sign only after CI signs
- [ ] Signed agreement plus validity window defines Valid Course Instructor
- [ ] Expired validity blocks new training/payment/certificate selection

## Training

- [ ] CI can buy only next unpaid package or consecutive unpaid packages
- [ ] Payment capture grants entitlement, not completion
- [ ] Attendance is progression-locked
- [ ] Session assignment uses franchise region
- [ ] Session creation assigns all eligible waiting CIs for region and level
- [ ] Manual reassignment is limited to future sessions for same CI Training Level
- [ ] Admin records marks per assignment
- [ ] Pass/fail uses catalog marks policy
- [ ] Failed attempts wait for retake without repayment

## Certificate Requests

- [ ] Eligible CI endpoint filters by franchise, program, student level, completed mapped CI Training Level, and current validity
- [ ] Certificate request submit validates selected CI server-side
- [ ] Single and bulk certificate request modals use eligible CI list

## Verification

- [ ] Unit tests cover package validation and no-skip purchase
- [ ] Unit tests cover agreement signature order
- [ ] Unit tests cover session assignment and waiting behavior
- [ ] Unit tests cover marks pass/fail and retake
- [ ] Integration tests cover certificate request eligibility
- [ ] Frontend smoke tests cover franchisee, admin, and CI portal paths

