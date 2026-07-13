import {
  AgreementEntity,
  AgreementProps,
} from '@contracting/domain/entities/agreement.entity';
import { AgreementSignatoryEntity } from '@contracting/domain/entities/agreement-signatory.entity';
import { FranchiseTerms } from '@contracting/domain/value-objects/agreement-terms';
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
} from '@shared/enums/domain.enums';
import {
  AgreementInvalidTransitionError,
  FranchiseKitDispatchNotAllowedError,
} from '@contracting/contracting.errors';

const SIGNED_AT = new Date('2026-01-15T00:00:00.000Z');

function franchiseTerms(): FranchiseTerms {
  return {
    version: 1,
    franchiseFee: 100000,
    monthlyFee: 0,
    materialCost: 0,
    kitCost: 0,
    royalty: 0,
    ciShare: 0,
    franchiseShare: 0,
    installment: false,
    gst: { franchiseFee: false, royalty: false, materialCost: false },
  };
}

function signedSignatories() {
  return [
    AgreementSignatoryEntity.create({
      role: AgreementSignatoryRole.FRANCHISOR,
      signerId: null,
      signOrder: 0,
      signedAt: SIGNED_AT,
    }),
    AgreementSignatoryEntity.create({
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: 10,
      signOrder: 1,
    }).applySignature({ signedAt: SIGNED_AT }),
  ];
}

function baseProps(overrides: Partial<AgreementProps> = {}): AgreementProps {
  return {
    id: 1,
    kind: AgreementKind.FRANCHISE,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Active,
    franchiseId: 'AP_DL_001',
    franchiseeId: 10,
    programId: 5,
    courseInstructorId: null,
    supersedesId: null,
    title: 'Test agreement',
    notes: null,
    metadata: null,
    terms: franchiseTerms(),
    tenure: 12,
    activatedAt: SIGNED_AT,
    expiresAt: new Date('2027-01-15T00:00:00.000Z'),
    signatories: signedSignatories(),
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

describe('AgreementEntity.assertCanDispatchFranchiseKit', () => {
  it('passes for an ACTIVE FRANCHISE agreement with no prior dispatch', () => {
    const entity = AgreementEntity.reconstitute(baseProps());
    expect(() => entity.assertCanDispatchFranchiseKit()).not.toThrow();
  });

  it('rejects non-FRANCHISE kinds', () => {
    const entity = AgreementEntity.reconstitute(
      baseProps({ kind: AgreementKind.PROGRAM }),
    );
    expect(() => entity.assertCanDispatchFranchiseKit()).toThrow(
      FranchiseKitDispatchNotAllowedError,
    );
  });

  it('rejects agreements that are not ACTIVE', () => {
    const entity = AgreementEntity.reconstitute(
      baseProps({ status: AgreementStatus.Approved }),
    );
    expect(() => entity.assertCanDispatchFranchiseKit()).toThrow(
      AgreementInvalidTransitionError,
    );
  });

  it('rejects when the kit was already dispatched', () => {
    const entity = AgreementEntity.reconstitute(
      baseProps({ franchiseKitOrderId: 42 }),
    );
    expect(() => entity.assertCanDispatchFranchiseKit()).toThrow(
      FranchiseKitDispatchNotAllowedError,
    );
  });

  it('rejects when materials are flagged dispatched without an order (admin-onboarded existing franchise)', () => {
    const entity = AgreementEntity.reconstitute(
      baseProps({ franchiseKitOrderId: null, materialsDispatched: true }),
    );
    expect(() => entity.assertCanDispatchFranchiseKit()).toThrow(
      FranchiseKitDispatchNotAllowedError,
    );
  });
});

describe('AgreementEntity.createApproved materialsDispatched', () => {
  it('defaults materialsDispatched to false (new franchise — admin dispatches first)', () => {
    const props = AgreementEntity.createApproved({
      kind: AgreementKind.FRANCHISE,
      franchiseId: 'AP_DL_001',
      franchiseeId: 10,
      programId: 5,
      title: 'Test agreement',
      terms: franchiseTerms(),
      tenure: 12,
      createdBy: 1,
    }).toProps();
    expect(props.materialsDispatched).toBe(false);
    expect(props.materialsDispatchedAt).toBeNull();
    expect(props.franchiseKitOrderId).toBeNull();
  });
});
