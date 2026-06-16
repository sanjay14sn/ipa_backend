import { AgreementsService } from "../../src/modules/contracting/application/services/agreements.service";
import { AgreementEntity } from "../../src/modules/contracting/domain/entities/agreement.entity";
import {
  AgreementStatus,
  AgreementType,
} from "../../src/shared-kernel/enums/domain.enums";
import { AgreementNotFoundError } from "../../src/modules/contracting/contracting.errors";

function expiredProps(over: Partial<any> = {}) {
  return {
    id: 50,
    type: AgreementType.NEW_PROGRAM,
    status: AgreementStatus.Expired,
    signed: true,
    franchiseId: "F-1",
    franchiseeId: 7,
    courseInstructorId: null,
    programId: 3,
    title: "Abacus L1",
    notes: null,
    metadata: null,
    tenure: 12,
    expiresAt: new Date("2026-01-01"),
    franchiseFee: 10000,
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
    franchiseeSignedAt: null,
    dateOfSigning: null,
    paymentId: 99,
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
};

function makeService(over: { expired?: any; activeRenewalId?: number | null } = {}) {
  const expired =
    over.expired === undefined ? expiredProps() : over.expired;
  const agreementRepo = {
    findEntityById: jest
      .fn()
      .mockResolvedValue(expired ? AgreementEntity.reconstitute(expired) : null),
    findActiveRenewalIdForProgram: jest
      .fn()
      .mockResolvedValue(over.activeRenewalId ?? null),
    createWithProgram: jest.fn().mockImplementation(async (entity: AgreementEntity) =>
      AgreementEntity.reconstitute({ ...entity.toProps(), id: 100 }),
    ),
  };
  const franchiseRepo = {};
  const franchiseePaymentRepo = {};
  const agreementsEmitter = { emitAgreementIssued: jest.fn().mockResolvedValue(undefined) };
  const franchiseeSignature = {};
  const transactions = {};
  const signatureAudit = {};
  const agreementTemplates = {
    getCurrentOrDefault: jest.fn().mockResolvedValue(null),
    getVersion: jest.fn().mockResolvedValue(null),
  };
  const contentResolver = { resolve: jest.fn() };
  const service = new AgreementsService(
    agreementRepo as any,
    franchiseRepo as any,
    franchiseePaymentRepo as any,
    agreementsEmitter as any,
    franchiseeSignature as any,
    transactions as any,
    signatureAudit as any,
    agreementTemplates as any,
    contentResolver as any,
  );
  jest
    .spyOn(service as any, "assertAdminCanAccessFranchise")
    .mockResolvedValue(undefined);
  return { service, agreementRepo, agreementsEmitter };
}

describe("AgreementsService.createProgramRenewalAgreement", () => {
  it("creates an Approved RENEWAL with the distinct fee, linkage, and emits issued", async () => {
    const { service, agreementRepo, agreementsEmitter } = makeService();

    const result = await service.createProgramRenewalAgreement(50, 1, dto as any);

    const created: AgreementEntity = agreementRepo.createWithProgram.mock.calls[0][0];
    const p = created.toProps();
    expect(p.type).toBe(AgreementType.RENEWAL);
    expect(p.status).toBe(AgreementStatus.Approved);
    expect(p.programId).toBe(3);
    expect(p.franchiseFee).toBe(5000);
    expect(p.metadata).toEqual({ renewalOfAgreementId: 50 });
    expect(agreementsEmitter.emitAgreementIssued).toHaveBeenCalledTimes(1);
    expect(result.id).toBe(100);
  });

  it("rejects when the source agreement is not Expired", async () => {
    const { service } = makeService({
      expired: expiredProps({ status: AgreementStatus.Valid }),
    });
    await expect(
      service.createProgramRenewalAgreement(50, 1, dto as any),
    ).rejects.toThrow(/expired/i);
  });

  it("rejects when an active renewal already exists", async () => {
    const { service } = makeService({ activeRenewalId: 77 });
    await expect(
      service.createProgramRenewalAgreement(50, 1, dto as any),
    ).rejects.toThrow(/already exists/i);
  });

  it("throws when the source agreement is missing", async () => {
    const { service } = makeService({ expired: null });
    await expect(
      service.createProgramRenewalAgreement(50, 1, dto as any),
    ).rejects.toBeInstanceOf(AgreementNotFoundError);
  });

  it("rejects when the expired agreement is missing programId", async () => {
    const { service } = makeService({
      expired: expiredProps({ type: AgreementType.RENEWAL, programId: null }),
    });
    await expect(
      service.createProgramRenewalAgreement(50, 1, dto as any),
    ).rejects.toThrow(/programId/i);
  });
});
