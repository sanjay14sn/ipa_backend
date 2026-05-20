import { toLifecycleStatus } from '@contracting/application/services/agreement-lifecycle.mapper';
import {
  AgreementLifecycleStatus,
  AgreementStatus,
  ProgramRequestStatus,
} from '@shared/enums/domain.enums';

describe('toLifecycleStatus', () => {
  describe('program-request branch (authoritative)', () => {
    it('maps Requested → Requested', () => {
      expect(
        toLifecycleStatus({ programRequestStatus: ProgramRequestStatus.Requested }),
      ).toBe(AgreementLifecycleStatus.Requested);
    });

    it('maps Approved → Approved', () => {
      expect(
        toLifecycleStatus({ programRequestStatus: ProgramRequestStatus.Approved }),
      ).toBe(AgreementLifecycleStatus.Approved);
    });

    it('maps Active → Active', () => {
      expect(
        toLifecycleStatus({ programRequestStatus: ProgramRequestStatus.Active }),
      ).toBe(AgreementLifecycleStatus.Active);
    });

    it('maps Rejected and Cancelled directly', () => {
      expect(
        toLifecycleStatus({ programRequestStatus: ProgramRequestStatus.Rejected }),
      ).toBe(AgreementLifecycleStatus.Rejected);
      expect(
        toLifecycleStatus({ programRequestStatus: ProgramRequestStatus.Cancelled }),
      ).toBe(AgreementLifecycleStatus.Cancelled);
    });

    it('ignores agreement inputs when program-request status is supplied', () => {
      expect(
        toLifecycleStatus({
          programRequestStatus: ProgramRequestStatus.Approved,
          agreementStatus: AgreementStatus.Signed,
          paymentLinked: true,
        }),
      ).toBe(AgreementLifecycleStatus.Approved);
    });
  });

  describe('agreement-only branch (NEW_FRANCHISE / RENEWAL)', () => {
    it('Signed without payment is Approved, not Active', () => {
      expect(
        toLifecycleStatus({
          agreementStatus: AgreementStatus.Signed,
          paymentLinked: false,
        }),
      ).toBe(AgreementLifecycleStatus.Approved);
    });

    it('Signed + paymentLinked is Active', () => {
      expect(
        toLifecycleStatus({
          agreementStatus: AgreementStatus.Signed,
          paymentLinked: true,
        }),
      ).toBe(AgreementLifecycleStatus.Active);
    });

    it('PendingSignature is Approved', () => {
      expect(
        toLifecycleStatus({ agreementStatus: AgreementStatus.PendingSignature }),
      ).toBe(AgreementLifecycleStatus.Approved);
    });

    it('Draft is Approved', () => {
      expect(
        toLifecycleStatus({ agreementStatus: AgreementStatus.Draft }),
      ).toBe(AgreementLifecycleStatus.Approved);
    });

    it('Void maps to Cancelled', () => {
      expect(
        toLifecycleStatus({ agreementStatus: AgreementStatus.Void }),
      ).toBe(AgreementLifecycleStatus.Cancelled);
    });

    it('Expired stays Expired', () => {
      expect(
        toLifecycleStatus({ agreementStatus: AgreementStatus.Expired }),
      ).toBe(AgreementLifecycleStatus.Expired);
    });
  });

  it('returns null when both inputs are absent', () => {
    expect(toLifecycleStatus({})).toBeNull();
  });
});
