import { CIAgreementEntity, CIAgreementProps } from '@contracting/domain/entities/ci-agreement.entity';
import { AgreementStatus } from '@shared/enums/domain.enums';
import {
  AgreementForbiddenError,
  AgreementInvalidTransitionError,
} from '@contracting/contracting.errors';

function baseProps(overrides: Partial<CIAgreementProps> = {}): CIAgreementProps {
  return {
    id: 1,
    franchiseId: 'FR-001',
    franchiseeId: 10,
    courseInstructorId: 20,
    programId: 5,
    title: 'Test CI Agreement',
    tenure: 12,
    ciShare: null,
    ciSigned: false,
    ciSignedAt: null,
    franchiseeSigned: false,
    franchiseeSignedAt: null,
    dateOfSigning: null,
    status: AgreementStatus.Approved,
    metadata: null,
    expiresAt: null,
    ...overrides,
  };
}

describe('CIAgreementEntity', () => {
  describe('create', () => {
    it('creates with Approved status and both booleans false', () => {
      const entity = CIAgreementEntity.create({
        franchiseId: 'FR-001',
        franchiseeId: 10,
        courseInstructorId: 20,
        programId: 5,
        title: 'Test',
        tenure: 12,
      });
      const p = entity.toProps();
      expect(p.status).toBe(AgreementStatus.Approved);
      expect(p.ciSigned).toBe(false);
      expect(p.franchiseeSigned).toBe(false);
      expect(p.metadata).toBeNull();
    });

    it('derives phase PENDING_CI_SIGNATURE', () => {
      const entity = CIAgreementEntity.create({
        franchiseId: 'FR-001',
        franchiseeId: 10,
        courseInstructorId: 20,
        programId: 5,
        title: 'Test',
        tenure: 12,
      });
      expect(entity.phase).toBe('PENDING_CI_SIGNATURE');
    });
  });

  describe('ciSign', () => {
    it('happy path: sets ciSigned=true, status stays Approved', () => {
      const entity = CIAgreementEntity.reconstitute(baseProps());
      const signed = entity.ciSign(20);
      const p = signed.toProps();
      expect(p.ciSigned).toBe(true);
      expect(p.ciSignedAt).toBeInstanceOf(Date);
      expect(p.status).toBe(AgreementStatus.Approved);
      expect(p.franchiseeSigned).toBe(false);
    });

    it('accepts an historical signedAt override', () => {
      const historicalDate = new Date('2025-06-01T10:00:00Z');
      const entity = CIAgreementEntity.reconstitute(baseProps());
      const signed = entity.ciSign(20, historicalDate);
      expect(signed.toProps().ciSignedAt).toEqual(historicalDate);
    });

    it('phase becomes PENDING_FRANCHISEE_SIGNATURE after ciSign', () => {
      const entity = CIAgreementEntity.reconstitute(baseProps());
      expect(entity.ciSign(20).phase).toBe('PENDING_FRANCHISEE_SIGNATURE');
    });

    it('throws AgreementForbiddenError on wrong instructor', () => {
      const entity = CIAgreementEntity.reconstitute(baseProps());
      expect(() => entity.ciSign(99)).toThrow(AgreementForbiddenError);
    });

    it('throws AgreementInvalidTransitionError if already signed', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ ciSigned: true, ciSignedAt: new Date() }),
      );
      expect(() => entity.ciSign(20)).toThrow(AgreementInvalidTransitionError);
    });

    it('throws AgreementInvalidTransitionError if status is not Approved', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Valid }),
      );
      expect(() => entity.ciSign(20)).toThrow(AgreementInvalidTransitionError);
    });
  });

  describe('franchiseeSign', () => {
    it('happy path: transitions Approved → Valid, franchiseeSigned=true, dateOfSigning set', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ ciSigned: true, ciSignedAt: new Date() }),
      );
      const signed = entity.franchiseeSign(10);
      const p = signed.toProps();
      expect(p.status).toBe(AgreementStatus.Valid);
      expect(p.franchiseeSigned).toBe(true);
      expect(p.franchiseeSignedAt).toBeInstanceOf(Date);
      expect(p.dateOfSigning).toBeInstanceOf(Date);
    });

    it('derives expiresAt = franchiseeSignedAt + tenure months', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ tenure: 12, ciSigned: true, ciSignedAt: new Date() }),
      );
      const signed = entity.franchiseeSign(10);
      const p = signed.toProps();
      expect(p.expiresAt).toBeInstanceOf(Date);
      // expiresAt should be roughly 12 months after now
      const approxExpiry = new Date();
      approxExpiry.setMonth(approxExpiry.getMonth() + 12);
      expect(Math.abs(p.expiresAt!.getTime() - approxExpiry.getTime())).toBeLessThan(5000);
    });

    it('expiresAt is null when tenure is null', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ tenure: null, ciSigned: true, ciSignedAt: new Date() }),
      );
      expect(entity.franchiseeSign(10).toProps().expiresAt).toBeNull();
    });

    it('accepts an historical signedAt override and derives expiresAt from it', () => {
      const historicalDate = new Date('2025-01-01T00:00:00Z');
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ tenure: 12, ciSigned: true, ciSignedAt: historicalDate }),
      );
      const signed = entity.franchiseeSign(10, historicalDate);
      const p = signed.toProps();
      expect(p.franchiseeSignedAt).toEqual(historicalDate);
      expect(p.expiresAt).toBeInstanceOf(Date);
      // Should be Jan 2026
      expect(p.expiresAt!.getFullYear()).toBe(2026);
      expect(p.expiresAt!.getMonth()).toBe(0); // January
    });

    it('phase becomes SIGNED after both parties sign', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ ciSigned: true, ciSignedAt: new Date() }),
      );
      expect(entity.franchiseeSign(10).phase).toBe('SIGNED');
    });

    it('throws if CI has not signed yet', () => {
      const entity = CIAgreementEntity.reconstitute(baseProps());
      expect(() => entity.franchiseeSign(10)).toThrow(AgreementInvalidTransitionError);
    });

    it('throws AgreementForbiddenError on wrong franchisee', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ ciSigned: true, ciSignedAt: new Date() }),
      );
      expect(() => entity.franchiseeSign(99)).toThrow(AgreementForbiddenError);
    });

    it('throws if franchiseeSigned is already true', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({
          ciSigned: true,
          ciSignedAt: new Date(),
          franchiseeSigned: true,
          franchiseeSignedAt: new Date(),
        }),
      );
      expect(() => entity.franchiseeSign(10)).toThrow(AgreementInvalidTransitionError);
    });

    it('throws if status is not Approved', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Valid, ciSigned: true }),
      );
      expect(() => entity.franchiseeSign(10)).toThrow(AgreementInvalidTransitionError);
    });
  });

  describe('suspend', () => {
    it('happy path: Valid → Suspended, stores reason in metadata', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Valid, ciSigned: true, franchiseeSigned: true }),
      );
      const suspended = entity.suspend('non-compliance');
      const p = suspended.toProps();
      expect(p.status).toBe(AgreementStatus.Suspended);
      expect(p.metadata?.suspendReason).toBe('non-compliance');
    });

    it('Suspended → phase is still SIGNED', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Valid }),
      );
      expect(entity.suspend().phase).toBe('SIGNED');
    });

    it('throws if status is not Valid', () => {
      const entity = CIAgreementEntity.reconstitute(baseProps());
      expect(() => entity.suspend()).toThrow(AgreementInvalidTransitionError);
    });
  });

  describe('reactivate', () => {
    it('happy path: Suspended → Valid, clears suspendReason', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({
          status: AgreementStatus.Suspended,
          metadata: { suspendReason: 'test' },
        }),
      );
      const reactivated = entity.reactivate();
      const p = reactivated.toProps();
      expect(p.status).toBe(AgreementStatus.Valid);
      expect(p.metadata).toBeNull();
    });

    it('throws if status is not Suspended', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Valid }),
      );
      expect(() => entity.reactivate()).toThrow(AgreementInvalidTransitionError);
    });
  });

  describe('voidAgreement', () => {
    it.each([
      AgreementStatus.Approved,
      AgreementStatus.Valid,
      AgreementStatus.Suspended,
    ])('voids from %s and stores reason', (status) => {
      const entity = CIAgreementEntity.reconstitute(baseProps({ status }));
      const voided = entity.voidAgreement('admin request');
      const p = voided.toProps();
      expect(p.status).toBe(AgreementStatus.Void);
      expect(p.metadata?.voidReason).toBe('admin request');
    });

    it('phase becomes EXPIRED when Void', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Valid }),
      );
      expect(entity.voidAgreement().phase).toBe('EXPIRED');
    });

    it('throws if already Void', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Void }),
      );
      expect(() => entity.voidAgreement()).toThrow(AgreementInvalidTransitionError);
    });
  });

  describe('phase getter', () => {
    it('Approved + ciSigned=false → PENDING_CI_SIGNATURE', () => {
      const entity = CIAgreementEntity.reconstitute(baseProps());
      expect(entity.phase).toBe('PENDING_CI_SIGNATURE');
    });

    it('Approved + ciSigned=true → PENDING_FRANCHISEE_SIGNATURE', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ ciSigned: true }),
      );
      expect(entity.phase).toBe('PENDING_FRANCHISEE_SIGNATURE');
    });

    it('Valid → SIGNED', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Valid }),
      );
      expect(entity.phase).toBe('SIGNED');
    });

    it('Suspended → SIGNED (surfaced as signed on non-admin screens)', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Suspended }),
      );
      expect(entity.phase).toBe('SIGNED');
    });

    it('Void → EXPIRED', () => {
      const entity = CIAgreementEntity.reconstitute(
        baseProps({ status: AgreementStatus.Void }),
      );
      expect(entity.phase).toBe('EXPIRED');
    });
  });
});
