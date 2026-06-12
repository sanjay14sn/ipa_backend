import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";
import { ReceivablePlan } from "@receivables/infrastructure/persistence/receivable-plan.model";
import { ReceivableItem } from "@receivables/infrastructure/persistence/receivable-item.model";
import { ReceivableTemplate } from "@receivables/infrastructure/persistence/receivable-template.model";
import {
  ReceivablePlanAggregate,
  ReceivablePlanProps,
} from "@receivables/domain/entities/receivable-plan.aggregate";
import { ReceivablePlanMapper } from "@receivables/infrastructure/mappers/receivable-plan.mapper";
import { AgreementMapper } from "@contracting/infrastructure/mappers/agreement.mapper";
import { AgreementEntity } from "@contracting/domain/entities/agreement.entity";
import {
  RECEIVABLE_CYCLE_DAY,
  RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
} from "@receivables/domain/value-objects/receivable-cycle-policy.value-object";
import { ErrorException } from "@shared/errors/error-exception";
import {
  AgreementStatus,
  FranchiseStatus,
  FranchiseType,
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from "@shared/enums/domain.enums";

interface TxOpts {
  transaction: Transaction;
}

export interface CreateFranchiseeInput {
  name: string;
  dob: string;
  bloodGroup: string | null;
  communicationAddress: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  phone: string;
  email: string;
  education: string | null;
  occupation: string | null;
  reference: string | null;
  passwordHash: string;
}

export interface CreateFranchiseInput {
  id: string;
  name: string;
  type: FranchiseType;
  city: string;
  state: string;
  address: string | null;
  pincode: string | null;
  franchiseeId: number;
  assignedAdminId: number | null;
  approvedByAdminId: number;
  code: string;
  stateCode: string;
  districtCode: string;
  districtRoll: number;
  franchiseRoll: number;
}

export interface CreateFranchiseePaymentInput {
  franchiseeId: number;
  franchiseId: string;
  agreementId: number | null;
  type: PaymentType;
  amount: number;
  paidAt: Date;
  method: string | null;
  reference: string | null;
  gst?: { enteredPrincipal: number; gstAmount: number };
}

@Injectable()
export class AdminFranchiseSetupRepository {
  constructor(@Inject("SEQUELIZE") private readonly sequelize: Sequelize) {}

  /* ---------- franchisee list (lightweight) ---------- */

  async listAllFranchisees(): Promise<
    { id: number; name: string; email: string }[]
  > {
    const rows = await Franchisee.findAll({
      attributes: ["id", "name", "email"],
      order: [["name", "ASC"]],
    });
    return rows.map((r) => ({
      id: r.getDataValue("id") as number,
      name: r.getDataValue("name") as string,
      email: r.getDataValue("email") as string,
    }));
  }

  /* ---------- franchisee ---------- */

  async findFranchiseeById(id: number, opts: TxOpts) {
    return Franchisee.findByPk(id, { transaction: opts.transaction });
  }

  async findFranchiseeByEmail(email: string, opts: TxOpts) {
    return Franchisee.findOne({
      where: { email } as any,
      transaction: opts.transaction,
    });
  }

  async findFranchiseeByPhone(phone: string, opts: TxOpts) {
    return Franchisee.findOne({
      where: { phone } as any,
      transaction: opts.transaction,
    });
  }

  async createFranchisee(input: CreateFranchiseeInput, opts: TxOpts) {
    return Franchisee.create(
      {
        name: input.name,
        dob: input.dob,
        bloodGroup: input.bloodGroup,
        communicationAddress: input.communicationAddress,
        city: input.city,
        state: input.state,
        pincode: input.pincode,
        phone: input.phone,
        email: input.email,
        education: input.education,
        occupation: input.occupation,
        reference: input.reference,
        password: input.passwordHash,
        refreshToken: null,
        credentialsIssuedAt: null,
        mustChangePassword: true,
      } as any,
      { transaction: opts.transaction },
    );
  }

  /* ---------- franchise ---------- */

  async findFranchiseByName(name: string, opts: TxOpts) {
    return Franchise.findOne({
      where: { name } as any,
      transaction: opts.transaction,
    });
  }

  async createFranchise(input: CreateFranchiseInput, opts: TxOpts) {
    try {
      return await Franchise.create(
        {
          id: input.id,
          name: input.name,
          type: input.type,
          // Review state only; operational standing is derived from the Valid
          // franchise agreement this setup flow back-creates.
          status: FranchiseStatus.Approved,
          address: input.address,
          city: input.city,
          state: input.state,
          pincode: input.pincode,
          code: input.code,
          stateCode: input.stateCode,
          districtCode: input.districtCode,
          districtRoll: input.districtRoll,
          franchiseRoll: input.franchiseRoll,
          franchiseeId: input.franchiseeId,
          approvedBy: input.approvedByAdminId,
          approvedAt: new Date(),
          rejectedBy: null,
          rejectedAt: null,
          rejectionReason: null,
          assignedAdminId: input.assignedAdminId,
          assignedAt: input.assignedAdminId ? new Date() : null,
          assignedByAdminId: input.assignedAdminId
            ? input.approvedByAdminId
            : null,
        } as any,
        { transaction: opts.transaction },
      );
    } catch (e: any) {
      if (e?.name === "SequelizeUniqueConstraintError") {
        throw new ErrorException(
          "BAD_REQUEST",
          "Franchise name must be unique",
        );
      }
      throw e;
    }
  }

  /* ---------- agreement ---------- */

  async createAgreement(entity: AgreementEntity, opts: TxOpts) {
    const values = AgreementMapper.toPersistence(entity);
    return Agreement.create(values as any, { transaction: opts.transaction });
  }

  async setAgreementPaymentId(
    agreementId: number,
    paymentId: number,
    opts: TxOpts,
  ) {
    await Agreement.update({ paymentId } as any, {
      where: { id: agreementId } as any,
      transaction: opts.transaction,
    });
  }

  async updateAgreementStatusToValid(agreementId: number, opts: TxOpts) {
    await Agreement.update({ status: AgreementStatus.Valid } as any, {
      where: { id: agreementId } as any,
      transaction: opts.transaction,
    });
  }

  /* ---------- receivable template + plan ---------- */

  /**
   * Create the per-program receivable template + plan + items in the same
   * outer transaction. Mirrors `ReceivablePlanRepository.createPlan`, except
   * it does NOT start an unmanaged transaction — it uses the one passed in.
   */
  async createReceivableTemplateAndPlan(
    input: {
      sourceDraftId: string;
      franchiseId: string;
      franchiseeId: number;
      franchiseFeePrincipal: number;
      downPaymentAmount: number | null;
      installmentMonths: number;
      agreementId: number;
      sourceId: string;
      /** Mirror of `Agreement.gstFranchiseFee` for the GST-aware plan split. */
      gstInclusive: boolean | null;
    },
    opts: TxOpts,
  ): Promise<{
    plan: ReceivablePlanAggregate;
    itemIds: { id: number; sortOrder: number }[];
  }> {
    const t = opts.transaction;

    const template = await ReceivableTemplate.create(
      {
        sourceDraftId: input.sourceDraftId,
        franchiseId: input.franchiseId,
        franchiseeId: input.franchiseeId,
        franchiseFeePrincipal: input.franchiseFeePrincipal,
        downPaymentAmount: input.downPaymentAmount,
        installmentMonths: input.installmentMonths,
        cycleDay: RECEIVABLE_CYCLE_DAY,
        shortMonthThresholdDays: RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
      } as any,
      { transaction: t },
    );

    const aggregate = ReceivablePlanAggregate.createFromTemplate({
      templateId: template.id,
      sourceId: input.sourceId,
      agreementId: input.agreementId,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      franchiseFeePrincipal: Number(input.franchiseFeePrincipal),
      downPaymentAmount: input.downPaymentAmount,
      installmentMonths: input.installmentMonths,
      cycleDay: RECEIVABLE_CYCLE_DAY,
      shortMonthThresholdDays: RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
      gstInclusive: input.gstInclusive,
    });
    const props = aggregate.toProps();

    const row = await ReceivablePlan.create(
      {
        templateId: props.templateId,
        sourceType: props.sourceType,
        sourceId: props.sourceId,
        franchiseId: props.franchiseId,
        franchiseeId: props.franchiseeId,
        agreementId: props.agreementId,
        standing: props.standing,
        initialPayableItemId: null,
        cycleDay: props.cycleDay,
        shortMonthThresholdDays: props.shortMonthThresholdDays,
        anchorPaidAt: props.anchorPaidAt,
        holdReason: props.holdReason,
        completedAt: props.completedAt,
      } as any,
      { transaction: t },
    );

    const itemRows = await ReceivableItem.bulkCreate(
      props.items.map((item) => ({
        planId: row.id,
        kind: item.kind,
        sequenceNumber: item.sequenceNumber,
        label: item.label,
        amount: item.amount,
        principalAmount: item.principalAmount,
        gstAmount: item.gstAmount,
        payableAmount: item.payableAmount,
        isGstInclusive: item.isGstInclusive,
        status: item.status,
        dueAt: item.dueAt,
        paidAt: item.paidAt,
        paymentId: item.paymentId,
        isInitialPayable: item.isInitialPayable,
        sortOrder: item.sortOrder,
      })) as any,
      { transaction: t, returning: true },
    );

    const initialPayableItemId =
      itemRows.find((item) => item.isInitialPayable)?.id ?? null;
    if (initialPayableItemId == null) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Receivable plan is missing an initial payable item",
      );
    }

    await ReceivablePlan.update({ initialPayableItemId } as any, {
      where: { id: row.id } as any,
      transaction: t,
    });
    row.initialPayableItemId = initialPayableItemId;

    const hydrated = ReceivablePlanMapper.toDomain(row, itemRows);
    return {
      plan: hydrated,
      itemIds: itemRows.map((r) => ({ id: r.id, sortOrder: r.sortOrder })),
    };
  }

  async updateReceivableItem(
    itemId: number,
    patch: {
      status?: string;
      paidAt?: Date | null;
      paymentId?: number | null;
      dueAt?: Date | null;
    },
    opts: TxOpts,
  ) {
    await ReceivableItem.update(patch as any, {
      where: { id: itemId } as any,
      transaction: opts.transaction,
    });
  }

  async updateReceivablePlanStanding(
    planId: number,
    patch: {
      standing: string;
      anchorPaidAt: Date | null;
      completedAt: Date | null;
    },
    opts: TxOpts,
  ) {
    await ReceivablePlan.update(patch as any, {
      where: { id: planId } as any,
      transaction: opts.transaction,
    });
  }

  /* ---------- franchisee payment ---------- */

  async createFranchiseePayment(
    input: CreateFranchiseePaymentInput,
    opts: TxOpts,
  ) {
    return FranchiseePayment.create(
      {
        franchiseeId: input.franchiseeId,
        payerType: PaymentPayerType.FRANCHISEE,
        franchiseId: input.franchiseId,
        type: input.type,
        agreementId: input.agreementId,
        razorpayOrderId: `admin-backfill-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 10)}`,
        razorpayPaymentId: null,
        amount: input.amount,
        currency: "INR",
        status: PaymentRecordStatus.Completed,
        method: input.method,
        bank: null,
        wallet: null,
        vpa: null,
        email: null,
        contact: null,
        fee: null,
        tax: null,
        acquirerData:
          input.reference || input.gst
            ? {
                ...(input.reference ? { reference: input.reference } : {}),
                ...(input.gst ? { gstBreakdown: input.gst } : {}),
              }
            : null,
        paidAt: input.paidAt,
      } as any,
      { transaction: opts.transaction },
    );
  }

  async linkPaymentToReceivableItem(
    paymentId: number,
    receivableItemId: number,
    opts: TxOpts,
  ) {
    await FranchiseePayment.update({ receivableItemId } as any, {
      where: { id: paymentId } as any,
      transaction: opts.transaction,
    });
  }

  /* ---------- helpers ---------- */

  async findFranchisesByFranchiseeId(franchiseeId: number, opts: TxOpts) {
    return Franchise.findAll({
      where: { franchiseeId } as any,
      transaction: opts.transaction,
    });
  }
}
