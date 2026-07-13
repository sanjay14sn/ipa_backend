import { AgreementMapper } from '@contracting/infrastructure/mappers/agreement.mapper';
import {
  AgreementEntity,
  AgreementProps,
} from '@contracting/domain/entities/agreement.entity';
import { AgreementSignatoryEntity } from '@contracting/domain/entities/agreement-signatory.entity';
import {
  FranchiseTerms,
  parseAgreementTerms,
} from '@contracting/domain/value-objects/agreement-terms';
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
} from '@shared/enums/domain.enums';

const SIGNED_AT = new Date('2026-03-01T00:00:00.000Z');

const trainingPlanRow = {
  order: 1,
  label: 'Receivable 1',
  levelFrom: 1,
  levelTo: 5,
  fee: 5000,
  trainingLevelIds: [
    { id: 11, name: 'L1', code: 'l1', displayOrder: 1 },
  ],
};

function baseProps(over: Partial<AgreementProps> = {}): AgreementProps {
  return {
    id: 42,
    kind: AgreementKind.FRANCHISE,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Active,
    franchiseId: 'FR-1',
    franchiseeId: 7,
    programId: 3,
    courseInstructorId: null,
    supersedesId: null,
    title: 'Agreement',
    notes: null,
    metadata: null,
    terms: {
      version: 1,
      franchiseFee: 100000,
      monthlyFee: 500,
      materialCost: 200,
      kitCost: 300,
      royalty: 10,
      ciShare: 40,
      franchiseShare: 60,
      installment: true,
      installmentMonths: 6,
      downPayment: 20000,
      gst: { franchiseFee: true, royalty: false, materialCost: true },
    },
    tenure: 12,
    activatedAt: SIGNED_AT,
    expiresAt: new Date('2027-03-01T00:00:00.000Z'),
    signatories: [
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISOR,
        signerId: null,
        signOrder: 0,
        signedAt: SIGNED_AT,
      }),
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISEE,
        signerId: 7,
        signOrder: 1,
      }).applySignature({ signedAt: SIGNED_AT, signaturePath: 'sig/f.svg' }),
    ],
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: 1,
    updatedBy: null,
    ...over,
  };
}

describe('AgreementMapper.toPlain', () => {
  it('flattens FranchiseTerms into the legacy flat fields and derives signing facts', () => {
    const record = AgreementMapper.toPlain(
      AgreementEntity.reconstitute(baseProps()),
    );

    expect(record).toMatchObject({
      id: 42,
      kind: AgreementKind.FRANCHISE,
      status: AgreementStatus.Active,
      franchiseFee: 100000,
      monthlyFee: 500,
      materialCost: 200,
      kitCost: 300,
      royalty: 10,
      ciShare: 40,
      franchiseShare: 60,
      gstFranchiseFee: true,
      gstRoyalty: false,
      gstMaterialCost: true,
      installment: true,
      installmentMonths: 6,
      downPayment: 20000,
      trainingPlan: null,
    });

    // derived signing facts
    expect(record.fullySigned).toBe(true);
    expect(record.signed).toBe(record.fullySigned);
    expect(record.franchiseeSignedAt).toEqual(SIGNED_AT);
    expect(record.dateOfSigning).toEqual(SIGNED_AT);

    expect(record.signatories).toHaveLength(2);
    expect(record.signatories[1]).toEqual({
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: 7,
      signOrder: 1,
      signedAt: SIGNED_AT,
      signaturePath: 'sig/f.svg',
      inheritedFromAgreementId: null,
    });
  });

  it('reports unsigned agreements as signed=false with null signing dates', () => {
    const record = AgreementMapper.toPlain(
      AgreementEntity.reconstitute(
        baseProps({
          status: AgreementStatus.Approved,
          activatedAt: null,
          expiresAt: null,
          signatories: [
            AgreementSignatoryEntity.create({
              role: AgreementSignatoryRole.FRANCHISOR,
              signerId: null,
              signOrder: 0,
              signedAt: SIGNED_AT,
            }),
            AgreementSignatoryEntity.create({
              role: AgreementSignatoryRole.FRANCHISEE,
              signerId: 7,
              signOrder: 1,
            }),
          ],
        }),
      ),
    );
    expect(record.signed).toBe(false);
    expect(record.fullySigned).toBe(false);
    expect(record.franchiseeSignedAt).toBeNull();
    expect(record.dateOfSigning).toBeNull();
  });

  it('CI kind: surfaces trainingPlan + ciShare from CiTerms and nulls the franchise flat fields', () => {
    const record = AgreementMapper.toPlain(
      AgreementEntity.reconstitute(
        baseProps({
          kind: AgreementKind.CI,
          courseInstructorId: 9,
          terms: { version: 1, ciShare: 30, trainingPlan: [trainingPlanRow] },
          signatories: [
            AgreementSignatoryEntity.create({
              role: AgreementSignatoryRole.COURSE_INSTRUCTOR,
              signerId: 9,
              signOrder: 1,
            }).applySignature({ signedAt: SIGNED_AT }),
            AgreementSignatoryEntity.create({
              role: AgreementSignatoryRole.FRANCHISEE,
              signerId: 7,
              signOrder: 2,
            }).applySignature({ signedAt: SIGNED_AT }),
          ],
        }),
      ),
    );

    expect(record.ciShare).toBe(30);
    expect(record.trainingPlan).toEqual([trainingPlanRow]);
    expect(record.franchiseFee).toBeNull();
    expect(record.monthlyFee).toBeNull();
    expect(record.materialCost).toBeNull();
    expect(record.kitCost).toBeNull();
    expect(record.royalty).toBeNull();
    expect(record.franchiseShare).toBeNull();
    expect(record.gstFranchiseFee).toBeNull();
    expect(record.gstRoyalty).toBeNull();
    expect(record.gstMaterialCost).toBeNull();
    expect(record.installment).toBeNull();
    expect(record.installmentMonths).toBeNull();
    expect(record.downPayment).toBeNull();
    expect(record.fullySigned).toBe(true);
  });
});

describe('parseAgreementTerms — jsonb round-trip', () => {
  it('parseFranchiseTerms coerces string numerics and defaults missing gst booleans', () => {
    const terms = parseAgreementTerms(AgreementKind.FRANCHISE, {
      franchiseFee: '100000.5',
      monthlyFee: '500',
      materialCost: 200,
      royalty: '10',
      installment: true,
      installmentMonths: '6',
      downPayment: '20000',
      gst: { franchiseFee: true },
    }) as FranchiseTerms;

    expect(terms).toEqual({
      version: 1,
      franchiseFee: 100000.5,
      monthlyFee: 500,
      materialCost: 200,
      kitCost: 0,
      royalty: 10,
      ciShare: 0,
      franchiseShare: 0,
      installment: true,
      installmentMonths: 6,
      downPayment: 20000,
      gst: { franchiseFee: true, royalty: false, materialCost: false },
    });
  });

  it('parsed franchise terms flatten through toPlain unchanged (round-trip)', () => {
    const terms = parseAgreementTerms(AgreementKind.FRANCHISE, {
      franchiseFee: '5000',
      installment: false,
    });
    const record = AgreementMapper.toPlain(
      AgreementEntity.reconstitute(baseProps({ terms })),
    );
    expect(record.franchiseFee).toBe(5000);
    expect(record.installment).toBe(false);
    expect(record.installmentMonths).toBeNull();
    expect(record.gstFranchiseFee).toBe(false);
  });

  it('parses CI terms: coerces ciShare and normalizes trainingPlan rows', () => {
    const terms = parseAgreementTerms(AgreementKind.CI, {
      ciShare: '30',
      trainingPlan: [
        { levelFrom: '1', levelTo: '5', fee: '5000', label: '' },
      ],
    });
    expect(terms).toEqual({
      version: 1,
      ciShare: 30,
      trainingPlan: [
        {
          order: 1,
          label: 'Receivable 1',
          levelFrom: 1,
          levelTo: 5,
          fee: 5000,
          trainingLevelIds: [],
        },
      ],
    });
  });
});
