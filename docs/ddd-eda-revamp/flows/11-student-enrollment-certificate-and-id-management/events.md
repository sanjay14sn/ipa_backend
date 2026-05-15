# Flow 11 Events: Student Enrollment, Certificate Issuance, and ID Card Management

## Purpose

This file locks the cross-context contracts that Flow 11 depends on.

Internal state changes within `students` (enrollment, level update, ID state transitions) do not produce required cross-context events in v1. Only the post-certificate-approval communication handoff requires an event contract.

---

## Required Events

### `certification.certificate-issued`

Publisher:
- `certification`

Used by:
- `communications`

Meaning:
- an admin has approved a certificate request, the certificate PDF has been generated and stored, and the student is eligible to receive it

It does not mean:
- the student was promoted to the next level (promotion is a separate concern)
- the bulk certificate request was submitted (that is internal state only)
- more than one certificate was issued (this event fires once per approved certificate record)

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `certificateId`
- `studentId`
- `studentName`
- `studentEmail`
- `franchiseId`
- `franchiseeId`
- `franchiseeEmail`
- `programId`
- `levelId`
- `issueDate`
- `certificatePdfPath`

Idempotency note:
- repeated delivery of this event must not send duplicate emails to the same student for the same certificate

---

## Optional Events

### `students.student-enrolled`

May be useful if downstream contexts need to react to new students (e.g., for reporting or welcome communications).

Not required for Flow 11 implementation readiness.

### `students.id-card-issued`

May be useful if the system needs to audit or log ID card lifecycle externally.

Not required for Flow 11 implementation readiness.

---

## Communication Rule

`communications` receives `certification.certificate-issued` and:
- sends an email to `studentEmail` (if not null) with the certificate attached or linked
- sends a copy to `franchiseeEmail`
- does not mutate certificate state; it is a pure side-effect consumer
- email delivery failure is caught, logged, and does not rethrow — it must not roll back the certificate approval
