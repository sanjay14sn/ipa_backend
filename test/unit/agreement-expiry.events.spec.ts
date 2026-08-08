import { Logger } from '@nestjs/common';
import { AgreementExpiryService } from '@contracting/application/services/agreement-expiry.service';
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
} from '@shared/enums/domain.enums';

const AS_OF = new Date('2026-07-08T00:00:00.000Z');
const SIGNED_AT = new Date('2025-06-01T00:00:00.000Z');
const TX = { __tx: true };

function makeAgreement(
  id: number,
  overrides: Partial<AgreementProps> = {},
): AgreementEntity {
  return AgreementEntity.reconstitute({
    id,
    kind: AgreementKind.FRANCHISE,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Active,
    franchiseId: `FR-${id}`,
    franchiseeId: 40 + id,
    programId: null,
    courseInstructorId: null,
    supersedesId: null,
    title: `Agreement ${id}`,
    notes: null,
    metadata: null,
    terms: {
      version: 1,
      franchiseFee: 1000,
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
    activatedAt: SIGNED_AT,
    expiresAt: new Date('2026-06-01T00:00:00.000Z'), // lapsed before AS_OF
    signatories: [
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISOR,
        signerId: null,
        signOrder: 0,
        signedAt: SIGNED_AT,
      }),
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISEE,
        signerId: 40 + id,
        signOrder: 1,
      }).applySignature({ signedAt: SIGNED_AT }),
    ],
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  });
}

function makeDeps(entitiesById: Map<number, AgreementEntity>) {
  const agreementRepo = {
    findExpiryCandidateIds: jest.fn().mockResolvedValue([]),
    findByIdForUpdate: jest.fn(
      async (id: number) => entitiesById.get(id) ?? null,
    ),
    save: jest.fn(async (entity: AgreementEntity) => entity),
    // No admin prepared an early renewal in these fixtures; the promotion path
    // has its own spec.
    findScheduledRenewalId: jest.fn().mockResolvedValue(null),
  };
  const emitter = {
    emitAgreementExpired: jest.fn().mockResolvedValue(undefined),
    emitAgreementIssued: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(TX)),
  };
  const scopeNames = {
    resolve: jest.fn(async () => ({ franchiseName: null, programName: null })),
    franchiseNames: jest.fn(async () => new Map()),
    programNames: jest.fn(async () => new Map()),
  };
  return { agreementRepo, emitter, transactions, scopeNames };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new AgreementExpiryService(
    d.agreementRepo as any,
    d.emitter as any,
    d.transactions as any,
    d.scopeNames as any,
  );
}

describe('AgreementExpiryService — entity-driven per-row expiry (unified table)', () => {
  it('expires each candidate through the entity and emits one durable AGREEMENT_EXPIRED per row inside its tx', async () => {
    const entities = new Map([
      [11, makeAgreement(11, { programId: 3 })],
      [12, makeAgreement(12)],
    ]);
    const deps = makeDeps(entities);
    deps.agreementRepo.findExpiryCandidateIds
      .mockResolvedValueOnce([11, 12])
      .mockResolvedValue([]);
    const service = makeService(deps);

    const result = await service.runDailyExpiry(AS_OF);

    expect(result).toEqual({ agreementsExpired: 2, runAt: AS_OF });

    // keyset pagination: first page from the start, next page after the last id
    expect(deps.agreementRepo.findExpiryCandidateIds).toHaveBeenNthCalledWith(
      1,
      AS_OF,
      200,
      undefined,
    );
    expect(deps.agreementRepo.findExpiryCandidateIds).toHaveBeenNthCalledWith(
      2,
      AS_OF,
      200,
      12,
    );

    // each row flips via the entity: the SAVED entity is EXPIRED
    expect(deps.agreementRepo.save).toHaveBeenCalledTimes(2);
    for (const [saved] of deps.agreementRepo.save.mock.calls) {
      expect((saved as AgreementEntity).toProps().status).toBe(
        AgreementStatus.Expired,
      );
    }
    expect(deps.agreementRepo.save).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ transaction: TX }),
    );

    // one lifecycle event per row, published in the SAME transaction
    expect(deps.emitter.emitAgreementExpired).toHaveBeenCalledTimes(2);
    const [firstEvent, firstTx] =
      deps.emitter.emitAgreementExpired.mock.calls[0];
    expect(firstTx).toBe(TX);
    expect(firstEvent).toMatchObject({
      agreementId: 11,
      kind: AgreementKind.FRANCHISE,
      origin: AgreementOrigin.NEW,
      franchiseId: 'FR-11',
      franchiseeId: 51,
      programId: 3,
      courseInstructorId: null,
    });
    const [secondEvent] = deps.emitter.emitAgreementExpired.mock.calls[1];
    expect(secondEvent).toMatchObject({ agreementId: 12, programId: null });
  });

  it('skips a row whose expiresAt moved forward under the lock (re-check)', async () => {
    const entities = new Map([
      [11, makeAgreement(11, { expiresAt: new Date('2027-01-01') })],
      [12, makeAgreement(12)],
    ]);
    const deps = makeDeps(entities);
    deps.agreementRepo.findExpiryCandidateIds
      .mockResolvedValueOnce([11, 12])
      .mockResolvedValue([]);
    const service = makeService(deps);

    const result = await service.runDailyExpiry(AS_OF);

    expect(result.agreementsExpired).toBe(1);
    expect(deps.agreementRepo.save).toHaveBeenCalledTimes(1);
    expect(deps.emitter.emitAgreementExpired).toHaveBeenCalledTimes(1);
    expect(deps.emitter.emitAgreementExpired.mock.calls[0][0]).toMatchObject({
      agreementId: 12,
    });
  });

  it('continues past a row that throws and still expires the rest', async () => {
    const entities = new Map([
      [11, makeAgreement(11)],
      [12, makeAgreement(12)],
    ]);
    const deps = makeDeps(entities);
    deps.agreementRepo.findExpiryCandidateIds
      .mockResolvedValueOnce([11, 12])
      .mockResolvedValue([]);
    deps.agreementRepo.save.mockImplementation(
      async (entity: AgreementEntity) => {
        if (entity.toProps().id === 11) throw new Error('deadlock');
        return entity;
      },
    );
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const service = makeService(deps);

    const result = await service.runDailyExpiry(AS_OF);

    expect(result.agreementsExpired).toBe(1);
    expect(deps.emitter.emitAgreementExpired).toHaveBeenCalledTimes(1);
    expect(deps.emitter.emitAgreementExpired.mock.calls[0][0]).toMatchObject({
      agreementId: 12,
    });
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('does nothing when there are no candidates', async () => {
    const deps = makeDeps(new Map());
    const service = makeService(deps);

    const result = await service.runDailyExpiry(AS_OF);

    expect(result).toEqual({ agreementsExpired: 0, runAt: AS_OF });
    expect(deps.transactions.run).not.toHaveBeenCalled();
    expect(deps.emitter.emitAgreementExpired).not.toHaveBeenCalled();
  });
});
