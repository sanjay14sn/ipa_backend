import {
  AgreementEntity,
  AgreementProps,
} from '@contracting/domain/entities/agreement.entity';
import { AgreementStatus, AgreementType } from '@shared/enums/domain.enums';
import {
  AgreementInvalidTransitionError,
  FranchiseKitDispatchNotAllowedError,
} from '@contracting/contracting.errors';

function baseProps(overrides: Partial<AgreementProps> = {}): AgreementProps {
  return {
    id: 1,
    type: AgreementType.NEW_FRANCHISE,
    status: AgreementStatus.Valid,
    signed: true,
    franchiseId: 'AP_DL_001',
    franchiseeId: 10,
    courseInstructorId: null,
    programId: 5,
    title: 'Test agreement',
    notes: null,
    metadata: null,
    tenure: 12,
    expiresAt: null,
    franchiseFee: 100000,
    monthlyFee: 0,
    materialCost: 0,
    kitCost: 0,
    royalty: 0,
    ciShare: 0,
    franchiseShare: 0,
    gstFranchiseFee: null,
    gstRoyalty: null,
    gstMaterialCost: null,
    installment: null,
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    franchiseeSignedAt: new Date(),
    dateOfSigning: new Date(),
    paymentId: 7,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

describe('AgreementEntity.assertCanDispatchFranchiseKit', () => {
  it('passes for a Valid NEW_FRANCHISE agreement with no prior dispatch', () => {
    const entity = AgreementEntity.reconstitute(baseProps());
    expect(() => entity.assertCanDispatchFranchiseKit()).not.toThrow();
  });

  it('rejects non-NEW_FRANCHISE agreements', () => {
    const entity = AgreementEntity.reconstitute(
      baseProps({ type: AgreementType.NEW_PROGRAM }),
    );
    expect(() => entity.assertCanDispatchFranchiseKit()).toThrow(
      FranchiseKitDispatchNotAllowedError,
    );
  });

  it('rejects agreements that are not Valid', () => {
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
  const terms = {
    type: AgreementType.NEW_FRANCHISE,
    franchiseId: 'AP_DL_001',
    franchiseeId: 10,
    programId: 5,
    title: 'Test agreement',
    tenure: 12,
    expiresAt: null,
    franchiseFee: 100000,
    monthlyFee: 0,
    materialCost: 0,
    kitCost: 0,
    royalty: 0,
    ciShare: 0,
    franchiseShare: 0,
    gstFranchiseFee: false,
    gstRoyalty: false,
    gstMaterialCost: false,
    installment: false,
    createdBy: 1,
  };

  it('defaults materialsDispatched to false (new franchise — admin dispatches first)', () => {
    const props = AgreementEntity.createApproved({ ...terms }).toProps();
    expect(props.materialsDispatched).toBe(false);
    expect(props.materialsDispatchedAt).toBeNull();
  });

  it('carries materialsDispatched=true when set (admin onboarding an existing franchise)', () => {
    const props = AgreementEntity.createApproved({
      ...terms,
      materialsDispatched: true,
    }).toProps();
    expect(props.materialsDispatched).toBe(true);
  });
});
