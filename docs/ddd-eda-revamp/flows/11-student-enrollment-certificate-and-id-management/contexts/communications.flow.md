# Flow 11 Context Delta: communications

## Action

- `Side effect only`

---

## Role Of The Context In This Flow

`communications` listens for `certification.certificate-issued` and sends email notifications to the student and franchisee. It does not change any business state in any other context.

---

## Events Subscribed

- `certification.certificate-issued`

---

## Events Published

- none

---

## Business Logic Added By This Flow

On `certification.certificate-issued`:
- send an email to `payload.studentEmail` (if not null) with the issued certificate attached or linked via `payload.certificatePdfPath`
- send a copy of the notification email to `payload.franchiseeEmail`
- if `studentEmail` is null, send only to the franchisee
- email delivery failure is caught and logged — it must not rethrow, and it must not affect the approved certificate record

---

## Application-Service Impact

Required listener file:
- `src/modules/communications/application/listeners/certificate-issued.listener.ts`

The listener subscribes to the `certification.certificate-issued` event using NestJS `EventEmitter2` (`@OnEvent`), reads the payload, and calls the existing `MailService`.

---

## Persistence Impact

None. `communications` does not own any persistence for this flow.

---

## Out Of Scope

- certificate approval logic
- student lifecycle
- ID card notifications (v1)
- any write to `certificate`, `students`, or other module tables

---

## Acceptance Criteria

`communications` is correctly specified when:
- `certificate-issued` event triggers email dispatch to student (if email present) and franchisee
- email delivery failure is logged and does not propagate as an exception
- `communications` does not import or mutate any repository from `certification` or `students`
