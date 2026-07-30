import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import type { IncludeOptions } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { ReceivablePlanAggregate } from "../../domain/entities/receivable-plan.aggregate";
import { ReceivableItemProps } from "../../domain/entities/receivable-item.entity";
import { ReceivablePlanMapper } from "../mappers/receivable-plan.mapper";
import { ReceivableItem } from "../persistence/receivable-item.model";
import { ReceivablePlan } from "../persistence/receivable-plan.model";
import { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import { AgreementKind, AgreementStatus } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";

/** Agreement statuses whose plans still participate in daily evaluation. */
const LIVE_AGREEMENT_STATUSES = [
  AgreementStatus.Approved,
  AgreementStatus.Active,
  AgreementStatus.Suspended,
];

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

  /**
   * The franchise's live plan: newest open plan whose agreement is itself
   * live (non-CI). Plans on EXPIRED/VOID/SUPERSEDED agreements never match —
   * a dead agreement's plan can no longer gate the portal (audit C2/C3).
   */
  async findLivePlanForFranchise(franchiseId: string) {
    const plan = await ReceivablePlan.findOne({
      where: {
        standing: { [Op.notIn]: ["completed", "frozen", "closed"] },
      },
      include: [
        this.withItems,
        {
          model: Agreement,
          as: "agreement",
          required: true,
          attributes: [],
          where: {
            franchiseId,
            kind: { [Op.ne]: AgreementKind.CI },
            status: { [Op.in]: LIVE_AGREEMENT_STATUSES },
          } as any,
        },
      ],
      order: [["createdAt", "DESC"]],
    });
    return this.hydrate(plan);
  }

  /** Open plans for compact summaries, scoped by franchises (agreements join). */
  async findByFranchiseIds(franchiseIds: string[]) {
    const ids = [...new Set(franchiseIds.filter(Boolean))];
    if (ids.length === 0) return [];
    const rows = await ReceivablePlan.findAll({
      where: {
        standing: { [Op.notIn]: ["completed", "frozen", "closed"] },
      },
      include: [
        this.withItems,
        {
          model: Agreement,
          as: "agreement",
          required: true,
          attributes: ["franchiseId"],
          where: {
            franchiseId: { [Op.in]: ids },
            kind: { [Op.ne]: AgreementKind.CI },
          } as any,
        },
      ],
      order: [["createdAt", "DESC"]],
    });
    return rows.map((row) => this.hydrate(row));
  }

  /** Ownership-scoped read: the plan whose agreement belongs to this franchisee. */
  async findByFranchiseeAndAgreement(
    agreementId: number,
    franchiseeId: number,
  ) {
    const plan = await ReceivablePlan.findOne({
      where: { agreementId },
      include: [
        this.withItems,
        {
          model: Agreement,
          as: "agreement",
          required: true,
          attributes: [],
          where: { franchiseeId } as any,
        },
      ],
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

  /** Row-lock a plan (and load items) by agreement for lifecycle listeners. */
  async findByAgreementIdForUpdate(agreementId: number, t: Transaction) {
    const row = await ReceivablePlan.findOne({
      where: { agreementId },
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
    if (!row) return null;
    const withItems = await ReceivablePlan.findByPk(row.id, {
      transaction: t,
      include: [this.withItems],
    });
    return this.hydrate(withItems);
  }

  /**
   * Plans the daily cron evaluates: anchored (date-driven) plans that are
   * still open AND whose agreement is live. Sequential plans have no dates;
   * frozen/closed plans are inert by definition.
   */
  async listOpenPlans() {
    const rows = await ReceivablePlan.findAll({
      where: {
        scheduleMode: "anchored",
        standing: { [Op.notIn]: ["completed", "frozen", "closed"] },
      },
      include: [
        this.withItems,
        {
          model: Agreement,
          as: "agreement",
          required: true,
          attributes: [],
          where: { status: { [Op.in]: LIVE_AGREEMENT_STATUSES } } as any,
        },
      ],
      order: [["createdAt", "ASC"]],
    });
    return rows.map((row) => this.hydrate(row));
  }

  /**
   * Insert plan + items. Joins the caller's transaction when given (the
   * agreement-issued listener creates plans atomically with its idempotency
   * record); otherwise runs in its own managed transaction.
   */
  async createPlan(
    plan: ReceivablePlanAggregate,
    options?: { transaction?: Transaction },
  ) {
    const run = async (transaction: Transaction) => {
      const props = plan.toProps();

      const row = await ReceivablePlan.create(
        {
          agreementId: props.agreementId,
          scheduleMode: props.scheduleMode,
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
        props.items.map(
          (item) =>
            ({
              ...ReceivablePlanMapper.itemToPersistence(item),
              planId: row.id,
            }) as any,
        ),
        { transaction, returning: true },
      );

      let initialPayableItemId: number | null = null;
      if (props.scheduleMode === "anchored") {
        initialPayableItemId =
          itemRows.find((item) => item.isInitialPayable)?.id ?? null;
        if (initialPayableItemId == null) {
          throw new ErrorException(
            "BAD_REQUEST",
            "Receivable plan is missing an initial payable item",
          );
        }
        await ReceivablePlan.update(
          { initialPayableItemId },
          { where: { id: row.id }, transaction },
        );
        row.initialPayableItemId = initialPayableItemId;
      }

      return ReceivablePlanMapper.toDomain(row, itemRows);
    };

    if (options?.transaction) {
      return run(options.transaction);
    }
    return this.sequelize.transaction(async (t) => run(t));
  }

  /** Remove all items of a plan (training-plan replacement pre-settlement). */
  async deleteItemsForPlan(
    planId: number,
    options: { transaction: Transaction },
  ) {
    await ReceivableItem.destroy({
      where: { planId },
      transaction: options.transaction,
    });
  }

  /**
   * Remove a plan whose terms no longer call for one (unsigned-agreement edit
   * turned the installment plan off). Items must be deleted first.
   */
  async deletePlan(planId: number, options: { transaction: Transaction }) {
    await ReceivablePlan.destroy({
      where: { id: planId },
      transaction: options.transaction,
    });
  }

  /** Append rows to an existing plan (carry-forward from a superseded plan). */
  async insertItems(
    planId: number,
    items: ReceivableItemProps[],
    options: { transaction: Transaction },
  ) {
    if (!items.length) return [];
    const rows = await ReceivableItem.bulkCreate(
      items.map(
        (item) =>
          ({
            ...ReceivablePlanMapper.itemToPersistence(item),
            planId,
          }) as any,
      ),
      { transaction: options.transaction, returning: true },
    );
    return rows.map((row) => ReceivablePlanMapper.toItemProps(row));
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
    // because the table has multiple NOT NULL columns and Postgres evaluates
    // NOT NULL constraints on the INSERT row BEFORE the ON CONFLICT DO UPDATE
    // branch fires — the statement would error out every time, rolling back
    // the surrounding transaction (the old "payment captured but receivable
    // item still due" bug).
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
          metadata: item.metadata ?? null,
        },
        { where: { id: item.id! }, transaction: t },
      );
    }

    return this.findByAgreementId(props.agreementId, { transaction: t });
  }
}
