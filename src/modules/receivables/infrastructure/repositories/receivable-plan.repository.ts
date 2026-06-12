import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import type { IncludeOptions } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { ReceivablePlanAggregate } from "../../domain/entities/receivable-plan.aggregate";
import { ReceivablePlanMapper } from "../mappers/receivable-plan.mapper";
import { ReceivableItem } from "../persistence/receivable-item.model";
import { ReceivablePlan } from "../persistence/receivable-plan.model";
import { ErrorException } from "@shared/errors/error-exception";
import { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";
import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from "@shared/enums/domain.enums";

@Injectable()
export class ReceivablePlanRepository extends BaseRepository<
  ReceivablePlan,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(ReceivablePlan, sequelize);
  }

  private readonly withItems: IncludeOptions = {
    model: ReceivableItem,
    as: "items",
    separate: true,
    order: [["sortOrder", "ASC"]],
  };

  private hydrate(plan: ReceivablePlan | null): ReceivablePlanAggregate | null {
    if (!plan) return null;
    const items = plan.items ?? [];
    return ReceivablePlanMapper.toDomain(plan, items);
  }

  async findByAgreementId(
    agreementId: number,
    options?: { transaction?: Transaction },
  ) {
    const plan = await ReceivablePlan.findOne({
      where: { agreementId },
      include: [this.withItems],
      transaction: options?.transaction,
    });
    return this.hydrate(plan);
  }

  async findByAgreementIds(agreementIds: number[]) {
    const ids = [...new Set(agreementIds.filter((id) => Number.isFinite(id)))];
    if (ids.length === 0) return [];
    const rows = await ReceivablePlan.findAll({
      where: { agreementId: { [Op.in]: ids } },
      order: [["createdAt", "DESC"]],
      include: [this.withItems],
    });
    return rows.map((row) => this.hydrate(row));
  }

  async findByFranchiseId(franchiseId: string) {
    const plan = await ReceivablePlan.findOne({
      where: {
        franchiseId,
        standing: { [Op.ne]: "completed" },
      },
      order: [["createdAt", "DESC"]],
      include: [this.withItems],
    });
    return this.hydrate(plan);
  }

  async findByFranchiseIds(franchiseIds: string[]) {
    const ids = [...new Set(franchiseIds.filter(Boolean))];
    if (ids.length === 0) return [];
    const rows = await ReceivablePlan.findAll({
      where: {
        franchiseId: { [Op.in]: ids },
        standing: { [Op.ne]: "completed" },
      },
      order: [["createdAt", "DESC"]],
      include: [this.withItems],
    });
    return rows.map((row) => this.hydrate(row));
  }

  async findByFranchiseeAndAgreement(
    agreementId: number,
    franchiseeId: number,
  ) {
    const plan = await ReceivablePlan.findOne({
      where: { agreementId, franchiseeId },
      include: [this.withItems],
    });
    return this.hydrate(plan);
  }

  async findByItemId(itemId: number) {
    const item = await ReceivableItem.findByPk(itemId, {
      include: [
        {
          model: ReceivablePlan,
          as: "plan",
          required: true,
          include: [this.withItems],
        },
      ],
    });
    return item?.plan ? this.hydrate(item.plan as ReceivablePlan) : null;
  }

  async findByItemIdForUpdate(itemId: number, t: Transaction) {
    const item = await ReceivableItem.findByPk(itemId, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
    if (!item) return null;
    const plan = await ReceivablePlan.findByPk((item as any).planId, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
      include: [this.withItems],
    });
    return this.hydrate(plan);
  }

  async listOpenPlans() {
    const rows = await ReceivablePlan.findAll({
      where: { standing: { [Op.ne]: "completed" } },
      order: [["createdAt", "ASC"]],
      include: [this.withItems],
    });
    return rows.map((row) => this.hydrate(row));
  }

  async createPlan(plan: ReceivablePlanAggregate) {
    const transaction = await this.sequelize.startUnmanagedTransaction();
    try {
      const props = plan.toProps();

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
        { transaction },
      );

      // Bulk-create items in one round-trip instead of one INSERT per item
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
        })),
        { transaction, returning: true },
      );

      const initialPayableItemId =
        itemRows.find((item) => item.isInitialPayable)?.id ?? null;
      if (initialPayableItemId == null) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Receivable plan is missing an initial payable item",
        );
      }

      // Use Model.update (static) instead of a raw SQL UPDATE
      await ReceivablePlan.update(
        { initialPayableItemId },
        { where: { id: row.id }, transaction },
      );
      row.initialPayableItemId = initialPayableItemId;

      await transaction.commit();
      return ReceivablePlanMapper.toDomain(row, itemRows);
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async save(
    plan: ReceivablePlanAggregate,
    options: { transaction: Transaction },
  ) {
    const t = options.transaction;
    const props = plan.toProps();

    const row = await ReceivablePlan.findByPk(props.id, { transaction: t });
    if (!row) {
      throw new Error(`Receivable plan ${props.id} not found`);
    }

    row.set({
      standing: props.standing,
      initialPayableItemId: props.initialPayableItemId,
      anchorPaidAt: props.anchorPaidAt,
      holdReason: props.holdReason,
      completedAt: props.completedAt,
    });
    await row.save({ transaction: t });

    // Per-row UPDATE. We can't use `bulkCreate` + `updateOnDuplicate` here
    // because the table has multiple NOT NULL columns
    // (planId, kind, label, amount, isInitialPayable, sortOrder) and
    // Postgres evaluates NOT NULL constraints on the INSERT row BEFORE the
    // ON CONFLICT DO UPDATE branch fires — so the statement errors out on a
    // null violation every time, the surrounding transaction rolls back,
    // and the receivable item is never marked paid (even though Razorpay
    // captured the money in a prior transaction). That's the root cause
    // of the "payment captured but receivable item still due" bug.
    const itemsToUpdate = props.items.filter((item) => item.id);
    for (const item of itemsToUpdate) {
      await ReceivableItem.update(
        {
          status: item.status,
          dueAt: item.dueAt,
          paidAt: item.paidAt,
          paymentId: item.paymentId,
          waivedBy: item.waivedBy ?? null,
          waivedAt: item.waivedAt ?? null,
          waiveReason: item.waiveReason ?? null,
        },
        { where: { id: item.id! }, transaction: t },
      );
    }

    return this.findByAgreementId(props.agreementId, { transaction: t });
  }

  async createManualPayment(
    input: {
      franchiseeId: number;
      franchiseId: string;
      agreementId: number;
      amount: number;
      paidAt: Date;
      method: string;
      reference: string | null;
      adminId: number;
    },
    opts: { transaction: Transaction },
  ) {
    const row = await FranchiseePayment.create(
      {
        franchiseeId: input.franchiseeId,
        payerType: PaymentPayerType.FRANCHISEE,
        franchiseId: input.franchiseId,
        type: PaymentType.FRANCHISE_FEE,
        agreementId: input.agreementId,
        razorpayOrderId: `admin-manual-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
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
        acquirerData: {
          manualEntry: true,
          adminId: input.adminId,
          ...(input.reference ? { reference: input.reference } : {}),
        },
        paidAt: input.paidAt,
      } as any,
      { transaction: opts.transaction },
    );
    return row.getDataValue("id") as number;
  }
}
