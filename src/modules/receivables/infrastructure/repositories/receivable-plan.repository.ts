import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import type { IncludeOptions } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { ReceivablePlanAggregate } from "../../domain/entities/receivable-plan.aggregate";
import { ReceivablePlanMapper } from "../mappers/receivable-plan.mapper";
import { ReceivableItem } from "../persistence/receivable-item.model";
import { ReceivablePlan } from "../persistence/receivable-plan.model";
import { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import { AgreementType } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";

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

  async findByAgreementId(agreementId: number, options?: { transaction?: Transaction }) {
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

  /**
   * Returns the franchise-onboarding plan (the one tied to the NEW_FRANCHISE
   * agreement). Used by `getOperationalStandingForFranchise` — only the
   * onboarding plan should gate the franchisee's portal access. Per-program
   * installment plans (NEW_PROGRAM) live alongside it but must NOT restrict
   * operational access; otherwise approving a new program agreement would
   * lock the franchisee out of every existing program.
   */
  async findByFranchiseId(franchiseId: string) {
    const plan = await ReceivablePlan.findOne({
      where: {
        franchiseId,
        standing: { [Op.ne]: "completed" },
      },
      order: [["createdAt", "DESC"]],
      include: [
        this.withItems,
        {
          model: Agreement,
          as: "agreement",
          attributes: ["id", "type"],
          required: true,
          where: { type: AgreementType.NEW_FRANCHISE } as any,
        },
      ],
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
        throw new ErrorException('BAD_REQUEST', 'Receivable plan is missing an initial payable item');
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

  async save(plan: ReceivablePlanAggregate, options: { transaction: Transaction }) {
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

    const itemsToUpdate = props.items.filter((item) => item.id);
    if (itemsToUpdate.length > 0) {
      await ReceivableItem.bulkCreate(
        itemsToUpdate.map((item) => ({
          id: item.id!,
          status: item.status,
          dueAt: item.dueAt,
          paidAt: item.paidAt,
          paymentId: item.paymentId,
        })) as any,
        {
          updateOnDuplicate: ['status', 'dueAt', 'paidAt', 'paymentId'],
          transaction: t,
        } as any,
      );
    }

    return this.findByAgreementId(props.agreementId, { transaction: t });
  }
}
