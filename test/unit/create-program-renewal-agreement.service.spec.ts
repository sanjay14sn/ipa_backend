import { AgreementsService } from "../../src/modules/contracting/application/services/agreements.service";
import {
  AgreementEntity,
  AgreementProps,
} from "../../src/modules/contracting/domain/entities/agreement.entity";
import { AgreementSignatoryEntity } from "../../src/modules/contracting/domain/entities/agreement-signatory.entity";
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
} from "../../src/shared-kernel/enums/domain.enums";
import {
  AgreementNotFoundError,
  AgreementNotRenewableError,
} from "../../src/modules/contracting/contracting.errors";

const SIGNED_AT = new Date("2025-01-01T00:00:00.000Z");

function signedSignatories(franchiseeId: number) {
  return [
    AgreementSignatoryEntity.create({
      role: AgreementSignatoryRole.FRANCHISOR,
      signerId: null,
      signOrder: 0,
      signedAt: SIGNED_AT,
    }),
    AgreementSignatoryEntity.create({
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: franchiseeId,
      signOrder: 1,
    }).applySignature({ signedAt: SIGNED_AT }),
  ];
}

function predecessorProps(over: Partial<AgreementProps> = {}): AgreementProps {
  return {
    id: 50,
    kind: AgreementKind.PROGRAM,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Expired,
    franchiseId: "F-1",
    franchiseeId: 7,
    programId: 3,
    courseInstructorId: null,
    supersedesId: null,
    title: "Abacus L1",
    notes: null,
    metadata: null,
    terms: {
      version: 1,
      franchiseFee: 10000,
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
    expiresAt: new Date("2026-01-01"),
    signatories: signedSignatories(7),
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: 1,
    updatedBy: null,
    ...over,
  };
}

const dto = {
  franchiseFee: 5000,
  monthlyFee: 0,
  royalty: 0,
  materialCost: 0,
  kitCost: 0,
  ciShare: 0,
  franchiseShare: 0,
  gstFranchiseFee: false,
  gstRoyalty: false,
  gstMaterialCost: false,
  installment: false,
  tenure: 12,
  unpaidItemsPolicy: "carry" as const,
};

function makeService(over: { predecessor?: AgreementProps | null } = {}) {
  const predecessor =
    over.predecessor === undefined ? predecessorProps() : over.predecessor;
  const agreementRepo = {
    findByIdForUpdate: jest
      .fn()
      .mockResolvedValue(
        predecessor ? AgreementEntity.reconstitute(predecessor) : null,
      ),
    createAgreement: jest
      .fn()
      .mockImplementation(async (entity: AgreementEntity) =>
        AgreementEntity.reconstitute({ ...entity.toProps(), id: 100 }),
      ),
    findScheduledRenewalId: jest.fn().mockResolvedValue(null),
  };
  const franchiseRepo = { findById: jest.fn(), findAllPaginated: jest.fn() };
  const agreementsEmitter = {
    emitAgreementIssued: jest.fn().mockResolvedValue(undefined),
    emitAgreementActivated: jest.fn().mockResolvedValue(undefined),
    emitAgreementSuspended: jest.fn().mockResolvedValue(undefined),
    emitAgreementReactivated: jest.fn().mockResolvedValue(undefined),
    emitAgreementExpired: jest.fn().mockResolvedValue(undefined),
    emitAgreementSuperseded: jest.fn().mockResolvedValue(undefined),
    emitAgreementVoided: jest.fn().mockResolvedValue(undefined),
    emitAgreementSigned: jest.fn().mockResolvedValue(undefined),
    emitAgreementDraftReady: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn({} as any)),
  };
  const agreementTemplates = {
    getCurrentOrDefault: jest.fn().mockResolvedValue(null),
    getVersion: jest.fn(),
  };
  const catalog = { findTrainingLevelsByProgram: jest.fn() };
  const contentResolver = {} as any;
  const receivables = {
    rebuildPlanForEditedTerms: jest.fn().mockResolvedValue(null),
  };
  const scopeNames = {
    resolve: jest.fn(async () => ({
      franchiseName: "Alpha Centre",
      programName: "Junior Abacus",
    })),
    franchiseNames: jest.fn(async () => new Map()),
    programNames: jest.fn(async () => new Map()),
  };
  const service = new AgreementsService(
    agreementRepo as any,
    franchiseRepo as any,
    agreementsEmitter as any,
    transactions as any,
    agreementTemplates as any,
    catalog as any,
    contentResolver as any,
    receivables as any,
    scopeNames as any,
  );
  return { service, agreementRepo, agreementsEmitter, transactions, scopeNames };
}

describe("AgreementsService.renewAgreement", () => {
  it("renews an EXPIRED predecessor: APPROVED RENEWAL row, supersedes linkage, fresh unsigned franchisee signatory, ISSUED with policy", async () => {
    const { service, agreementRepo, agreementsEmitter } = makeService();

    const result = await service.renewAgreement(50, 1, dto as any);

    expect(agreementRepo.findByIdForUpdate).toHaveBeenCalledWith(
      50,
      expect.objectContaining({ transaction: expect.anything() }),
    );

    const created: AgreementEntity =
      agreementRepo.createAgreement.mock.calls[0][0];
    const p = created.toProps();
    expect(p.kind).toBe(AgreementKind.PROGRAM);
    expect(p.origin).toBe(AgreementOrigin.RENEWAL);
    expect(p.status).toBe(AgreementStatus.Approved);
    expect(p.supersedesId).toBe(50);
    expect(p.programId).toBe(3);
    expect((p.terms as { franchiseFee: number }).franchiseFee).toBe(5000);
    expect(p.metadata).toMatchObject({
      renewal: { ofAgreementId: 50, unpaidItemsPolicy: "carry" },
    });

    // fresh signatory set: pre-signed facsimile + UNSIGNED franchisee
    const franchisee = p.signatories.find(
      (s) => s.role === AgreementSignatoryRole.FRANCHISEE,
    )!;
    expect(franchisee.isSigned).toBe(false);
    expect(franchisee.signOrder).toBe(1);
    expect(created.fullySigned).toBe(false);

    expect(agreementsEmitter.emitAgreementIssued).toHaveBeenCalledTimes(1);
    const [event, tx] = agreementsEmitter.emitAgreementIssued.mock.calls[0];
    expect(tx).toBeDefined();
    expect(event).toMatchObject({
      agreementId: 100,
      kind: AgreementKind.PROGRAM,
      origin: AgreementOrigin.RENEWAL,
      franchiseId: "F-1",
      supersedesId: 50,
      unpaidItemsPolicy: "carry",
    });

    expect(result.id).toBe(100);
    expect(result.status).toBe(AgreementStatus.Approved);
  });

  it("rejects renewal of a predecessor in a non-renewable status", async () => {
    const { service, agreementRepo, agreementsEmitter } = makeService({
      predecessor: predecessorProps({ status: AgreementStatus.Void }),
    });

    await expect(
      service.renewAgreement(50, 1, dto as any),
    ).rejects.toBeInstanceOf(AgreementNotRenewableError);
    expect(agreementRepo.createAgreement).not.toHaveBeenCalled();
    expect(agreementsEmitter.emitAgreementIssued).not.toHaveBeenCalled();
  });

  /**
   * The point of early renewal: an admin who knows the term ends tomorrow can
   * prepare the next agreement today. It is parked in DRAFT and must NOT raise
   * ISSUED yet — that event is what receivables turns into a payable plan, and
   * raising it while the predecessor is still live would bill the franchisee
   * for a period they have already paid for.
   */
  it("schedules a DRAFT renewal against a live predecessor without issuing it", async () => {
    const { service, agreementRepo, agreementsEmitter } = makeService({
      predecessor: predecessorProps({ status: AgreementStatus.Active }),
    });

    const result = await service.renewAgreement(50, 1, dto as any);

    expect(result.status).toBe(AgreementStatus.Draft);
    expect(result.supersedesId).toBe(50);
    expect(agreementRepo.createAgreement).toHaveBeenCalled();
    expect(agreementsEmitter.emitAgreementIssued).not.toHaveBeenCalled();
  });

  it("refuses a second scheduled renewal for the same predecessor", async () => {
    const { service, agreementRepo } = makeService({
      predecessor: predecessorProps({ status: AgreementStatus.Active }),
    });
    agreementRepo.findScheduledRenewalId.mockResolvedValue(77);

    await expect(
      service.renewAgreement(50, 1, dto as any),
    ).rejects.toBeInstanceOf(AgreementNotRenewableError);
    expect(agreementRepo.createAgreement).not.toHaveBeenCalled();
  });

  it("rejects a CI-kind predecessor (use the CI renewal endpoint)", async () => {
    const { service } = makeService({
      predecessor: predecessorProps({
        kind: AgreementKind.CI,
        courseInstructorId: 9,
        terms: { version: 1, ciShare: 30 },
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
    });

    await expect(service.renewAgreement(50, 1, dto as any)).rejects.toThrow(
      /CI renewal endpoint/i,
    );
  });

  it("throws when the predecessor is missing", async () => {
    const { service } = makeService({ predecessor: null });
    await expect(
      service.renewAgreement(50, 1, dto as any),
    ).rejects.toBeInstanceOf(AgreementNotFoundError);
  });
});
