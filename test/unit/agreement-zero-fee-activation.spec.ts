import { AgreementsService } from '@contracting/application/services/agreements.service';
import {
  AgreementEntity,
  AgreementProps,
} from '@contracting/domain/entities/agreement.entity';
import { AgreementSignatoryEntity } from '@contracting/domain/entities/agreement-signatory.entity';
import {
  AgreementNotFoundError,
  AgreementNotZeroFeeError,
  AgreementInvalidTransitionError,
} from '@contracting/contracting.errors';
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
} from '@shared/enums/domain.enums';
const TX = { __tx: true };
const PENDING_SINCE = new Date('2026-07-01T00:00:00.000Z');

function franchiseAgreement(
  over: Partial<AgreementProps> = {},
  opts: { franchiseeSigned?: boolean } = {},
): AgreementEntity {
  const franchiseeSigned = opts.franchiseeSigned ?? true;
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
      franchiseFee: 0,
      monthlyFee: 0,
      materialCost: 2000,
      kitCost: 0,
      royalty: 0,
      ciShare: 0,
      franchiseShare: 0,
      installment: false,
      gst: { franchiseFee: false, royalty: false, materialCost: false },
    },
    tenure: 12,
    activatedAt: null,
    expiresAt: new Date('2027-07-01'),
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
        ...(franchiseeSigned ? { signedAt: new Date('2026-06-02') } : {}),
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

function makeDeps(entity: AgreementEntity | null) {
  const agreementRepo = {
    findByIdForUpdate: jest.fn().mockResolvedValue(entity),
    save: jest.fn(async (e: AgreementEntity) => e),
  };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(TX)),
  };
  const emitter = {
    emitAgreementActivated: jest.fn().mockResolvedValue(undefined),
  };
  return { agreementRepo, transactions, emitter };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new AgreementsService(
    d.agreementRepo as any,
    {} as any, // franchiseRepo
    d.emitter as any,
    d.transactions as any,
    {} as any, // agreementTemplates
    {} as any, // catalog
    {} as any, // contentResolver
    {} as any, // receivables
    {} as any, // scopeNames
  );
}

describe('AgreementsService.activateZeroFeeForFranchisee', () => {
  it('activates a signed APPROVED zero-fee agreement and emits ACTIVATED in-tx', async () => {
    const deps = makeDeps(franchiseAgreement());
    const service = makeService(deps);

    const record = await service.activateZeroFeeForFranchisee(77, 7);

    expect(deps.agreementRepo.save).toHaveBeenCalledTimes(1);
    const saved: AgreementEntity = deps.agreementRepo.save.mock.calls[0][0];
    expect(saved.toProps().status).toBe(AgreementStatus.Active);
    expect(saved.toProps().activatedAt).toBeInstanceOf(Date);

    expect(deps.emitter.emitAgreementActivated).toHaveBeenCalledTimes(1);
    const [event, tx] = deps.emitter.emitAgreementActivated.mock.calls[0];
    expect(tx).toBe(TX);
    expect(event).toMatchObject({
      agreementId: 77,
      kind: AgreementKind.FRANCHISE,
      franchiseId: 'FR-1',
      franchiseeId: 7,
    });

    expect(record.status).toBe(AgreementStatus.Active);
  });

  it('is idempotent when the agreement is already ACTIVE (no save, no event)', async () => {
    const deps = makeDeps(
      franchiseAgreement({
        status: AgreementStatus.Active,
        activatedAt: new Date('2026-06-03'),
      }),
    );
    const service = makeService(deps);

    const record = await service.activateZeroFeeForFranchisee(77, 7);

    expect(record.status).toBe(AgreementStatus.Active);
    expect(deps.agreementRepo.save).not.toHaveBeenCalled();
    expect(deps.emitter.emitAgreementActivated).not.toHaveBeenCalled();
  });

  it('rejects an agreement that carries a payable franchise fee', async () => {
    const deps = makeDeps(
      franchiseAgreement({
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
      }),
    );
    const service = makeService(deps);

    await expect(service.activateZeroFeeForFranchisee(77, 7)).rejects.toThrow(
      AgreementNotZeroFeeError,
    );
    expect(deps.agreementRepo.save).not.toHaveBeenCalled();
    expect(deps.emitter.emitAgreementActivated).not.toHaveBeenCalled();
  });

  it('rejects when the franchisee has not signed yet', async () => {
    const deps = makeDeps(franchiseAgreement({}, { franchiseeSigned: false }));
    const service = makeService(deps);

    await expect(service.activateZeroFeeForFranchisee(77, 7)).rejects.toThrow(
      AgreementInvalidTransitionError,
    );
    expect(deps.agreementRepo.save).not.toHaveBeenCalled();
  });

  it("rejects another franchisee's agreement as not found", async () => {
    const deps = makeDeps(franchiseAgreement());
    const service = makeService(deps);

    await expect(service.activateZeroFeeForFranchisee(77, 999)).rejects.toThrow(
      AgreementNotFoundError,
    );
    expect(deps.agreementRepo.save).not.toHaveBeenCalled();
  });
});
