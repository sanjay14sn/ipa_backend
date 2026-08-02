import { toLifecycleStatus } from '@contracting/application/services/agreement-lifecycle.mapper';
import {
  AgreementStatus,
  ProgramRequestStatus,
} from '@shared/enums/domain.enums';

/**
 * The unified-agreement refactor rewrote this mapper's contract:
 *
 * - `AgreementLifecycleStatus` is gone. The return type is now
 *   `SwitcherLifecycleStatus = 'Pending' | AgreementStatus` — the agreement
 *   status passes straight through, and the single extra value `'Pending'`
 *   covers a program request that has no agreement yet.
 * - Precedence INVERTED. The agreement used to lose to the program request;
 *   now the agreement IS the lifecycle and wins whenever one exists.
 * - Enum remap: request `Requested`→`Pending`, request `Active`/`Cancelled`
 *   removed (they moved onto the agreement as `ACTIVE`/`VOID`); agreement
 *   `PendingSignature`+`Signed`-unpaid→`APPROVED`, `Signed`-paid→`ACTIVE`.
 *   `paymentLinked` is now purely informational — the status already encodes
 *   whether the agreement is in force.
 */
describe('toLifecycleStatus', () => {
  describe('program-request branch (fallback — only when no agreement exists)', () => {
    it('maps a submitted, undecided request (was Requested) → Pending', () => {
      expect(
        toLifecycleStatus({ programRequestStatus: ProgramRequestStatus.Pending }),
      ).toBe('Pending');
    });

    it('maps Approved → Approved (approval spawns an APPROVED agreement)', () => {
      expect(
        toLifecycleStatus({
          programRequestStatus: ProgramRequestStatus.Approved,
          agreementStatus: AgreementStatus.Approved,
        }),
      ).toBe(AgreementStatus.Approved);
    });

    it('maps Active → Active (the request\'s old Active value now lives on the agreement)', () => {
      expect(
        toLifecycleStatus({
          programRequestStatus: ProgramRequestStatus.Approved,
          agreementStatus: AgreementStatus.Active,
        }),
      ).toBe(AgreementStatus.Active);
    });

    it('maps Rejected and Cancelled directly', () => {
      // A rejected request never spawns an agreement, so it has no lifecycle.
      expect(
        toLifecycleStatus({ programRequestStatus: ProgramRequestStatus.Rejected }),
      ).toBeNull();
      // Cancelled is now the agreement's VOID terminal state.
      expect(
        toLifecycleStatus({
          programRequestStatus: ProgramRequestStatus.Approved,
          agreementStatus: AgreementStatus.Void,
        }),
      ).toBe(AgreementStatus.Void);
    });

    it('agreement inputs now WIN over the program-request status (precedence inverted)', () => {
      expect(
        toLifecycleStatus({
          programRequestStatus: ProgramRequestStatus.Pending,
          agreementStatus: AgreementStatus.Active,
          paymentLinked: true,
        }),
      ).toBe(AgreementStatus.Active);
    });
  });

  describe('agreement-only branch (NEW / RENEWAL origin)', () => {
    it('APPROVED passes through unchanged when nothing has been paid', () => {
      expect(
        toLifecycleStatus({
          agreementStatus: AgreementStatus.Approved,
          paymentLinked: false,
        }),
      ).toBe(AgreementStatus.Approved);
    });

    it('ACTIVE passes through unchanged — the status already means "in force"', () => {
      expect(
        toLifecycleStatus({
          agreementStatus: AgreementStatus.Active,
          paymentLinked: true,
        }),
      ).toBe(AgreementStatus.Active);
    });

    it('paymentLinked cannot promote APPROVED to ACTIVE any more', () => {
      // APPROVED == terms locked, awaiting signature(s)/payment. The status is
      // authoritative, so a stray paymentLinked cannot promote it to Active.
      expect(
        toLifecycleStatus({
          agreementStatus: AgreementStatus.Approved,
          paymentLinked: true,
        }),
      ).toBe(AgreementStatus.Approved);
    });

    it('Draft passes through as Draft (no longer collapsed to Approved)', () => {
      expect(
        toLifecycleStatus({ agreementStatus: AgreementStatus.Draft }),
      ).toBe(AgreementStatus.Draft);
    });

    it('VOID passes through — it is the terminal state the old Cancelled became', () => {
      expect(
        toLifecycleStatus({ agreementStatus: AgreementStatus.Void }),
      ).toBe(AgreementStatus.Void);
    });

    it('Expired stays Expired', () => {
      expect(
        toLifecycleStatus({ agreementStatus: AgreementStatus.Expired }),
      ).toBe(AgreementStatus.Expired);
    });
  });

  it('returns null when both inputs are absent', () => {
    expect(toLifecycleStatus({})).toBeNull();
  });
});
