import { AgreementSigningService } from '@contracting/application/services/agreement-signing.service';
import {
  AgreementEntity,
  AgreementProps,
} from '@contracting/domain/entities/agreement.entity';
import { AgreementSignatoryEntity } from '@contracting/domain/entities/agreement-signatory.entity';
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';

const TX = { __tx: true };
const PENDING_SINCE = new Date('2026-07-01T00:00:00.000Z');

function ciAgreement(opts: { ciSigned?: boolean } = {}): AgreementEntity {
  const ci = AgreementSignatoryEntity.create({
    role: AgreementSignatoryRole.COURSE_INSTRUCTOR,
    signerId: 9,
    signOrder: 1,
  });
  const props: AgreementProps = {
    id: 70,
    kind: AgreementKind.CI,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Approved,
    franchiseId: 'FR-1',
    franchiseeId: 7,
    programId: 3,
    courseInstructorId: 9,
    supersedesId: null,
    title: 'CI agreement',
    notes: null,
    metadata: null,
    terms: { version: 1, ciShare: 30 },
    tenure: 24,
    activatedAt: null,
    expiresAt: null,
    signatories: [
      opts.ciSigned
        ? ci.applySignature({ signedAt: new Date('2026-07-02') })
        : ci,
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISEE,
        signerId: 7,
        signOrder: 2,
      }),
    ],
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: null,
    updatedBy: null,
    pendingSince: PENDING_SINCE,
  };
  return AgreementEntity.reconstitute(props);
}

function franchiseAgreement(
  over: Partial<AgreementProps> = {},
): AgreementEntity {
  return AgreementEntity.reconstitute({
    id: 77,
    kind: AgreementKind.FRANCHISE,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Approved,
    franchiseId: 'FR-1',
    franchiseeId: 7,
    programId: null,
    courseInstructorId: null,
    supersedesId: null,
    title: 'Franchise agreement',
    notes: null,
    metadata: null,
    terms: {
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
    },
    tenure: 12,
    activatedAt: null,
    expiresAt: null,
    signatories: [
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISOR,
        signerId: null,
        signOrder: 0,
        signedAt: new Date('2026-06-01'),
      }),
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISEE,
        signerId: 7,
        signOrder: 1,
      }),
    ],
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: null,
    updatedBy: null,
    pendingSince: PENDING_SINCE,
    ...over,
  });
}

function makeDeps(entity: AgreementEntity) {
  const agreementRepo = {
    findEntityById: jest.fn().mockResolvedValue(entity),
    findByIdForUpdate: jest.fn().mockResolvedValue(entity),
    save: jest.fn(async (e: AgreementEntity) => e),
    findEntityByIdForFranchisee: jest.fn(),
    findEntityByIdForInstructor: jest.fn(),
  };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(TX)),
  };
  const franchiseeSignature = {
    resolveOrCaptureSignature: jest.fn().mockResolvedValue('sig/path.svg'),
    replaceSignature: jest.fn(),
  };
  const ciSignature = {
    resolveOrCaptureSignature: jest.fn().mockResolvedValue('sig/path.svg'),
    replaceSignature: jest.fn(),
  };
  const signatureAudit = { record: jest.fn().mockResolvedValue(1) };
  const franchiseePaymentRepo = {
    findCompletedFeesForAgreementResolution: jest.fn().mockResolvedValue([]),
  };
  const emitter = {
    emitAgreementSigned: jest.fn().mockResolvedValue(undefined),
    emitAgreementActivated: jest.fn().mockResolvedValue(undefined),
  };
  return {
    agreementRepo,
    transactions,
    franchiseeSignature,
    ciSignature,
    signatureAudit,
    franchiseePaymentRepo,
    emitter,
  };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new AgreementSigningService(
    d.agreementRepo as any,
    d.transactions as any,
    d.franchiseeSignature as any,
    d.ciSignature as any,
    d.signatureAudit as any,
    d.franchiseePaymentRepo as any,
    d.emitter as any,
  );
}

describe('AgreementSigningService.submitSignature', () => {
  it('CI first signature: audits as ci_agreement/course_instructor, emits SIGNED (not fully signed), no activation', async () => {
    const deps = makeDeps(ciAgreement());
    const service = makeService(deps);

    const record = await service.submitSignature({
      agreementId: 70,
      role: AgreementSignatoryRole.COURSE_INSTRUCTOR,
      signerId: 9,
      useExisting: true,
    });

    expect(deps.ciSignature.resolveOrCaptureSignature).toHaveBeenCalledWith(
      9,
      undefined,
    );
    expect(deps.franchiseeSignature.resolveOrCaptureSignature).not.toHaveBeenCalled();

    // one save (the signed row) — no activation save
    expect(deps.agreementRepo.save).toHaveBeenCalledTimes(1);
    const saved: AgreementEntity = deps.agreementRepo.save.mock.calls[0][0];
    expect(saved.toProps().status).toBe(AgreementStatus.Approved);
    expect(saved.fullySigned).toBe(false);

    expect(deps.signatureAudit.record).toHaveBeenCalledTimes(1);
    expect(deps.signatureAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        agreementKind: 'ci_agreement',
        signerKind: 'course_instructor',
        agreementId: 70,
        signerId: 9,
        signaturePath: 'sig/path.svg',
      }),
      expect.objectContaining({ transaction: TX }),
    );

    expect(deps.emitter.emitAgreementSigned).toHaveBeenCalledTimes(1);
    const [event, tx] = deps.emitter.emitAgreementSigned.mock.calls[0];
    expect(tx).toBe(TX);
    expect(event).toMatchObject({
      agreementId: 70,
      kind: AgreementKind.CI,
      courseInstructorId: 9,
      signatoryRole: AgreementSignatoryRole.COURSE_INSTRUCTOR,
      fullySigned: false,
      expiresAt: null,
      tenure: 24,
    });
    expect(deps.emitter.emitAgreementActivated).not.toHaveBeenCalled();

    expect(record.status).toBe(AgreementStatus.Approved);
    expect(record.fullySigned).toBe(false);
  });

  it('franchisee countersign completes a CI agreement: activates in-tx, emits SIGNED(fullySigned) + ACTIVATED', async () => {
    const deps = makeDeps(ciAgreement({ ciSigned: true }));
    const service = makeService(deps);

    const record = await service.submitSignature({
      agreementId: 70,
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: 7,
      uploadedPath: 'uploads/sig-new.png',
      signatureMethod: 'drawn',
    });

    expect(
      deps.franchiseeSignature.resolveOrCaptureSignature,
    ).toHaveBeenCalledWith(7, 'uploads/sig-new.png');

    // two saves: signed row, then the ACTIVE flip
    expect(deps.agreementRepo.save).toHaveBeenCalledTimes(2);
    const activated: AgreementEntity = deps.agreementRepo.save.mock.calls[1][0];
    expect(activated.toProps().status).toBe(AgreementStatus.Active);

    expect(deps.signatureAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        agreementKind: 'ci_agreement',
        signerKind: 'franchisee',
        signatureMethod: 'drawn',
      }),
      expect.objectContaining({ transaction: TX }),
    );

    expect(deps.emitter.emitAgreementSigned).toHaveBeenCalledTimes(1);
    expect(deps.emitter.emitAgreementSigned.mock.calls[0][0]).toMatchObject({
      agreementId: 70,
      fullySigned: true,
    });
    expect(deps.emitter.emitAgreementActivated).toHaveBeenCalledTimes(1);
    const [lifecycle, tx] = deps.emitter.emitAgreementActivated.mock.calls[0];
    expect(tx).toBe(TX);
    expect(lifecycle).toMatchObject({
      agreementId: 70,
      kind: AgreementKind.CI,
      courseInstructorId: 9,
    });

    expect(record.status).toBe(AgreementStatus.Active);
    expect(record.fullySigned).toBe(true);
    expect(record.expiresAt).not.toBeNull();
  });

  it('FRANCHISE fully signed with a captured lump-sum fee on file activates immediately (webhook-ordering catch)', async () => {
    const deps = makeDeps(franchiseAgreement());
    deps.franchiseePaymentRepo.findCompletedFeesForAgreementResolution.mockResolvedValue(
      [
        {
          type: PaymentType.FRANCHISE_FEE,
          receivableItemId: null,
          acquirerData: { agreementId: 77 },
          paidAt: new Date('2026-07-05T00:00:00.000Z'),
        },
      ],
    );
    const service = makeService(deps);

    const record = await service.submitSignature({
      agreementId: 77,
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: 7,
      useExisting: true,
    });

    expect(
      deps.franchiseePaymentRepo.findCompletedFeesForAgreementResolution,
    ).toHaveBeenCalledWith('FR-1', [
      PaymentType.FRANCHISE_FEE,
      PaymentType.PROGRAM_FEE,
      PaymentType.RENEWAL_FEE,
    ]);
    expect(deps.agreementRepo.save).toHaveBeenCalledTimes(2);
    expect(deps.signatureAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        agreementKind: 'franchisee_agreement',
        signerKind: 'franchisee',
      }),
      expect.objectContaining({ transaction: TX }),
    );
    expect(deps.emitter.emitAgreementActivated).toHaveBeenCalledTimes(1);
    expect(record.status).toBe(AgreementStatus.Active);
  });

  it('FRANCHISE fully signed WITHOUT a matching lump-sum payment stays APPROVED (payment event will activate it)', async () => {
    const deps = makeDeps(franchiseAgreement());
    // an installment (receivable-item) payment must never satisfy the lump-sum check
    deps.franchiseePaymentRepo.findCompletedFeesForAgreementResolution.mockResolvedValue(
      [
        {
          type: PaymentType.FRANCHISE_FEE,
          receivableItemId: 501,
          acquirerData: { agreementId: 77 },
          paidAt: new Date('2026-07-05T00:00:00.000Z'),
        },
      ],
    );
    const service = makeService(deps);

    const record = await service.submitSignature({
      agreementId: 77,
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: 7,
      useExisting: true,
    });

    expect(deps.agreementRepo.save).toHaveBeenCalledTimes(1);
    expect(deps.emitter.emitAgreementSigned).toHaveBeenCalledTimes(1);
    expect(deps.emitter.emitAgreementSigned.mock.calls[0][0]).toMatchObject({
      fullySigned: true,
    });
    expect(deps.emitter.emitAgreementActivated).not.toHaveBeenCalled();
    expect(record.status).toBe(AgreementStatus.Approved);
    expect(record.fullySigned).toBe(true);
  });

  // A5 — the activation backstop used to accept ANY untagged lump-sum fee
  // payment on the franchise paid after `pendingSince`. Combined with the
  // generic initiate endpoint's client-supplied amount, that meant a ₹1
  // untagged payment activated whatever agreement was awaiting signature.
  // These paidAt values are deliberately after PENDING_SINCE, which is what
  // the old time-window fallback keyed on.
  it('A5: an UNTAGGED lump-sum fee payment does not activate the agreement', async () => {
    const deps = makeDeps(franchiseAgreement());
    deps.franchiseePaymentRepo.findCompletedFeesForAgreementResolution.mockResolvedValue(
      [
        {
          type: PaymentType.FRANCHISE_FEE,
          receivableItemId: null,
          agreementId: null,
          acquirerData: null,
          paidAt: new Date('2026-07-05T00:00:00.000Z'),
        },
      ],
    );
    const service = makeService(deps);

    const record = await service.submitSignature({
      agreementId: 77,
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: 7,
      useExisting: true,
    });

    expect(deps.emitter.emitAgreementActivated).not.toHaveBeenCalled();
    expect(deps.agreementRepo.save).toHaveBeenCalledTimes(1);
    expect(record.status).toBe(AgreementStatus.Approved);
  });

  it('A5: a fee payment tagged for a DIFFERENT agreement does not activate this one', async () => {
    const deps = makeDeps(franchiseAgreement());
    deps.franchiseePaymentRepo.findCompletedFeesForAgreementResolution.mockResolvedValue(
      [
        {
          type: PaymentType.FRANCHISE_FEE,
          receivableItemId: null,
          agreementId: 999,
          acquirerData: { agreementId: 999 },
          paidAt: new Date('2026-07-05T00:00:00.000Z'),
        },
      ],
    );
    const service = makeService(deps);

    const record = await service.submitSignature({
      agreementId: 77,
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: 7,
      useExisting: true,
    });

    expect(deps.emitter.emitAgreementActivated).not.toHaveBeenCalled();
    expect(record.status).toBe(AgreementStatus.Approved);
  });

  it('A5: the server-set agreementId column alone is enough to activate', async () => {
    const deps = makeDeps(franchiseAgreement());
    deps.franchiseePaymentRepo.findCompletedFeesForAgreementResolution.mockResolvedValue(
      [
        {
          type: PaymentType.FRANCHISE_FEE,
          receivableItemId: null,
          agreementId: 77,
          acquirerData: null,
          paidAt: new Date('2026-07-05T00:00:00.000Z'),
        },
      ],
    );
    const service = makeService(deps);

    const record = await service.submitSignature({
      agreementId: 77,
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: 7,
      useExisting: true,
    });

    expect(deps.emitter.emitAgreementActivated).toHaveBeenCalledTimes(1);
    expect(record.status).toBe(AgreementStatus.Active);
  });

  it('rejects signing an agreement that is not APPROVED before any file/lock work', async () => {
    const deps = makeDeps(
      franchiseAgreement({ status: AgreementStatus.Active }),
    );
    const service = makeService(deps);

    await expect(
      service.submitSignature({
        agreementId: 77,
        role: AgreementSignatoryRole.FRANCHISEE,
        signerId: 7,
        useExisting: true,
      }),
    ).rejects.toMatchObject({
      constructor: ErrorException,
      code: 'INVALID_STATE',
    });

    expect(deps.franchiseeSignature.resolveOrCaptureSignature).not.toHaveBeenCalled();
    expect(deps.transactions.run).not.toHaveBeenCalled();
    expect(deps.agreementRepo.save).not.toHaveBeenCalled();
  });
});
