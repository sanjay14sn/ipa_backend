import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction, fn, col, literal } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import {
  ListQueryDto,
  PaginatedResult,
} from "@shared/pagination/pagination.dto";
import { FranchiseePayment } from "../persistence/franchisee-payment.model";
import { PaymentRecordStatus, PaymentType } from "@shared/enums/domain.enums";
import { FranchiseePaymentProps } from "../../domain/entities/franchisee-payment.entity";
import { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { OrderRecord } from "@order-management/infrastructure/persistence/order.model";

export interface FranchisePaymentSummaryRow {
  franchiseId: string | null;
  franchiseName: string;
  franchiseeId: number | null;
  franchiseeName: string | null;
  franchiseeEmail: string | null;
  totalPayments: number;
  totalCompleted: number;
  totalPending: number;
  totalAmount: number;
  /** `totalAmount` split by what was paid for. Buckets are disjoint. */
  franchiseFeeAmount: number;
  ciTrainingAmount: number;
  orderAmount: number;
}

/**
 * The three collection buckets the admin franchise view splits money into.
 * Agreement-side fees (initial / program / renewal) all read as "franchise
 * fee" to an admin; the remaining type (SUBSCRIPTION) is in no bucket and
 * surfaces as the unallocated remainder of `totalAmount`.
 */
const SUMMARY_AMOUNT_BUCKETS = {
  franchiseFeeAmount: [
    PaymentType.FRANCHISE_FEE,
    PaymentType.PROGRAM_FEE,
    PaymentType.RENEWAL_FEE,
  ],
  ciTrainingAmount: [PaymentType.CI_TRAINING_FEE],
  orderAmount: [PaymentType.ORDER_PAYMENT],
} as const;

type CreateInput = Omit<
  FranchiseePaymentProps,
  "id" | "razorpayPaymentId" | "paidAt"
> & {
  razorpayOrderId: string;
  razorpayPaymentId?: string | null;
  paidAt?: Date | null;
};

@Injectable()
export class FranchiseePaymentRepository extends BaseRepository<
  FranchiseePayment,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(FranchiseePayment, s);
  }

  async create(
    data: CreateInput,
    options?: { transaction?: Transaction },
  ): Promise<FranchiseePayment> {
    return super.create(data as any, options as any);
  }

  /** Pending checkout row already linked to a receivable item (reuse on retry). */
  async findPendingByReceivableItemId(
    receivableItemId: number,
  ): Promise<FranchiseePayment | null> {
    return this.findOne({
      receivableItemId,
      status: PaymentRecordStatus.Pending,
    } as any);
  }

  async updateById(
    id: number,
    patch: Partial<FranchiseePaymentProps>,
    options?: { transaction?: Transaction },
  ): Promise<void> {
    await super.update({ id } as any, patch as any, options);
  }

  async findOneByRazorpayOrderId(
    razorpayOrderId: string,
  ): Promise<FranchiseePayment | null> {
    return this.findOne({ razorpayOrderId } as any);
  }

  async findOneByRazorpayOrderIdForUpdate(
    razorpayOrderId: string,
    t: Transaction,
  ): Promise<FranchiseePayment | null> {
    return this.findOne({ razorpayOrderId } as any, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
  }

  async findByIdForUpdate(
    id: number,
    t: Transaction,
  ): Promise<FranchiseePayment | null> {
    return this.findOne({ id } as any, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
  }

  /**
   * Row lookup by the captured gateway payment id (set on completion) — used
   * by the refund webhook/reconciler, which only know Razorpay identifiers.
   */
  async findOneByRazorpayPaymentIdForUpdate(
    razorpayPaymentId: string,
    t: Transaction,
  ): Promise<FranchiseePayment | null> {
    return this.findOne({ razorpayPaymentId } as any, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
  }

  /** Pending rows (all payment types) older than `olderThan` — stale-Pending reconciler sweep (F22). */
  async findStalePendingPayments(
    olderThan: Date,
    limit: number,
  ): Promise<FranchiseePayment[]> {
    return this.findAll({
      where: {
        status: PaymentRecordStatus.Pending,
        createdAt: { [Op.lt]: olderThan },
      } as any,
      order: [["id", "ASC"]],
      limit,
    } as any);
  }

  /** Refunding/RefundFailed rows that haven't moved since `olderThan` — stuck-refund sweep (F2). */
  async findStuckRefunds(
    olderThan: Date,
    limit: number,
  ): Promise<FranchiseePayment[]> {
    return this.findAll({
      where: {
        status: {
          [Op.in]: [
            PaymentRecordStatus.Refunding,
            PaymentRecordStatus.RefundFailed,
          ],
        },
        updatedAt: { [Op.lt]: olderThan },
      } as any,
      order: [["id", "ASC"]],
      limit,
    } as any);
  }

  /** Completed ORDER_PAYMENTs whose order never got created — orphaned money (F1). */
  async findOrphanCompletedOrderPayments(
    olderThan: Date,
    limit: number,
  ): Promise<FranchiseePayment[]> {
    return this.findAll({
      where: {
        type: PaymentType.ORDER_PAYMENT,
        status: PaymentRecordStatus.Completed,
        orderId: null,
        updatedAt: { [Op.lt]: olderThan },
      } as any,
      order: [["id", "ASC"]],
      limit,
    } as any);
  }

  async findCompletedOrderPaymentForUpdate(
    orderId: number,
    franchiseeId: number | null,
    t: Transaction,
  ): Promise<FranchiseePayment | null> {
    const where: Record<string | symbol, unknown> = {
      orderId,
      type: PaymentType.ORDER_PAYMENT,
      status: {
        [Op.in]: [
          PaymentRecordStatus.Completed,
          PaymentRecordStatus.Refunding,
          PaymentRecordStatus.Refunded,
          PaymentRecordStatus.RefundFailed,
        ],
      },
    };
    if (franchiseeId != null) {
      where.franchiseeId = franchiseeId;
    }
    return this.findOne(
      where as any,
      {
        lock: Transaction.LOCK.UPDATE,
        transaction: t,
        order: [["paidAt", "DESC"]],
      } as any,
    );
  }

  async findCompletedFeesForAgreementResolution(
    franchiseId: string,
    types: PaymentType[],
  ): Promise<FranchiseePayment[]> {
    return this.findAll({
      where: {
        franchiseId,
        status: PaymentRecordStatus.Completed,
        type: { [Op.in]: types },
      } as any,
      order: [["paidAt", "DESC"]],
    } as any);
  }

  async findAdminPaymentsPaginated(
    query: ListQueryDto,
    franchiseIds?: string[],
  ): Promise<PaginatedResult<FranchiseePayment>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const where: Record<string | symbol, unknown> = {};
    if (franchiseIds) {
      if (franchiseIds.length === 0) {
        return { rows: [], total: 0, page, limit };
      }
      where.franchiseId = { [Op.in]: franchiseIds };
    }
    if (query.franchiseId?.trim()) {
      if (franchiseIds && !franchiseIds.includes(query.franchiseId.trim())) {
        return { rows: [], total: 0, page, limit };
      }
      where.franchiseId = query.franchiseId.trim();
    }

    const normalizedStatus = query.status?.trim().toLowerCase();
    if (normalizedStatus) {
      const statusMap: Record<string, PaymentRecordStatus> = {
        pending: PaymentRecordStatus.Pending,
        completed: PaymentRecordStatus.Completed,
        failed: PaymentRecordStatus.Failed,
        refunding: PaymentRecordStatus.Refunding,
        refunded: PaymentRecordStatus.Refunded,
        refundfailed: PaymentRecordStatus.RefundFailed,
      };
      if (statusMap[normalizedStatus]) {
        where.status = statusMap[normalizedStatus];
      }
    }

    const normalizedType = query.type?.trim().toLowerCase();
    if (normalizedType) {
      const typeMap: Record<string, PaymentType> = {
        franchise_fee: PaymentType.FRANCHISE_FEE,
        program_fee: PaymentType.PROGRAM_FEE,
        order_payment: PaymentType.ORDER_PAYMENT,
        ci_training_fee: PaymentType.CI_TRAINING_FEE,
        subscription: PaymentType.SUBSCRIPTION,
        renewal_fee: PaymentType.RENEWAL_FEE,
      };
      if (typeMap[normalizedType]) {
        where.type = typeMap[normalizedType];
      }
    }

    const normalizedMethod = query.method?.trim().toLowerCase();
    if (normalizedMethod) {
      where.method = normalizedMethod;
    }

    // Free-text search over payment ids, franchise name and order reference.
    // A single Op.or key, so it ANDs with the dropdown filters above.
    const search = query.search?.trim();
    if (search) {
      const like = `%${search}%`;
      const searchClauses: Record<string, unknown>[] = [
        { razorpayOrderId: { [Op.iLike]: like } },
        { razorpayPaymentId: { [Op.iLike]: like } },
        { "$franchise.name$": { [Op.iLike]: like } },
        { "$order.referenceId$": { [Op.iLike]: like } },
      ];
      // orderId is an INTEGER column — iLike on it is a Postgres type error
      if (/^\d+$/.test(search)) {
        searchClauses.push({ orderId: Number(search) });
      }
      where[Op.or] = searchClauses;
    }

    const allowedSortFields = new Set([
      "createdAt",
      "amount",
      "status",
      "type",
    ]);
    const sortField = allowedSortFields.has(query.sortBy ?? "")
      ? (query.sortBy as string)
      : "createdAt";
    const sortOrder = query.sortOrder === "ASC" ? "ASC" : "DESC";

    const { count, rows } = await FranchiseePayment.findAndCountAll({
      // Op.or is a symbol key, invisible to Object.keys — pass where as-is
      // (an empty object is a no-op filter) so search-only queries work.
      where: where as any,
      include: [
        {
          model: Franchisee,
          as: "franchisee",
          attributes: ["id", "name", "email", "phone"],
          required: false,
        },
        {
          model: Franchise,
          as: "franchise",
          attributes: ["id", "name"],
          required: false,
        },
        {
          model: OrderRecord,
          as: "order",
          attributes: ["id", "referenceId"],
          required: false,
        },
        {
          // association-name include: a runtime CourseInstructor model import
          // here would cross the module boundary (type-only imports are exempt)
          association: "courseInstructor",
          attributes: ["id", "name"],
          required: false,
        },
      ],
      order: [[sortField, sortOrder]],
      limit,
      offset,
      distinct: true,
      // $assoc.attr$ where-paths break under limit/offset without this
      subQuery: false,
    } as any);

    return { rows, total: count, page, limit };
  }

  async findFranchisePaymentSummaries(
    query: ListQueryDto,
    franchiseIds?: string[],
  ): Promise<PaginatedResult<FranchisePaymentSummaryRow>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const where: Record<string | symbol, any> = {};

    if (franchiseIds !== undefined) {
      if (franchiseIds.length === 0) return { rows: [], total: 0, page, limit };
      where.franchiseId = { [Op.in]: franchiseIds };
    }
    if (query.franchiseId?.trim()) {
      const fId = query.franchiseId.trim();
      if (franchiseIds && !franchiseIds.includes(fId))
        return { rows: [], total: 0, page, limit };
      where.franchiseId = fId;
    }

    const statusMap: Record<string, string> = {
      pending: PaymentRecordStatus.Pending,
      completed: PaymentRecordStatus.Completed,
      failed: PaymentRecordStatus.Failed,
      refunding: PaymentRecordStatus.Refunding,
      refunded: PaymentRecordStatus.Refunded,
      refundfailed: PaymentRecordStatus.RefundFailed,
    };
    const ns = query.status?.trim().toLowerCase();
    if (ns && statusMap[ns]) where.status = statusMap[ns];

    const typeMap: Record<string, string> = {
      franchise_fee: PaymentType.FRANCHISE_FEE,
      program_fee: PaymentType.PROGRAM_FEE,
      order_payment: PaymentType.ORDER_PAYMENT,
      ci_training_fee: PaymentType.CI_TRAINING_FEE,
      subscription: PaymentType.SUBSCRIPTION,
      renewal_fee: PaymentType.RENEWAL_FEE,
    };
    const nt = query.type?.trim().toLowerCase();
    if (nt && typeMap[nt]) where.type = typeMap[nt];

    const search = query.search?.trim();
    if (search) {
      const like = `%${search}%`;
      where[Op.or] = [
        { razorpayPaymentId: { [Op.iLike]: like } },
        { razorpayOrderId: { [Op.iLike]: like } },
        { "$franchise.name$": { [Op.iLike]: like } },
        { "$franchisee.name$": { [Op.iLike]: like } },
        { "$franchisee.mail$": { [Op.iLike]: like } },
      ];
    }

    const commonInclude = [
      {
        model: Franchise,
        as: "franchise",
        attributes: ["name"],
        required: false,
      },
      {
        model: Franchisee,
        as: "franchisee",
        attributes: ["name", "mail"],
        required: false,
      },
    ];

    const total = await FranchiseePayment.count({
      distinct: true,
      col: "franchiseId",
      where: where as any,
      include: commonInclude as any,
    });

    if (total === 0) return { rows: [], total: 0, page, limit };

    const groupRows = await FranchiseePayment.findAll({
      attributes: [
        "franchiseId",
        "franchiseeId",
        [fn("COUNT", col("FranchiseePayment.id")), "totalPayments"],
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "FranchiseePayment"."status" = '${PaymentRecordStatus.Completed}' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalCompleted",
        ],
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "FranchiseePayment"."status" = '${PaymentRecordStatus.Pending}' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalPending",
        ],
        [
          fn(
            "COALESCE",
            fn(
              "SUM",
              literal(
                `CASE WHEN "FranchiseePayment"."status" = '${PaymentRecordStatus.Completed}' THEN "FranchiseePayment"."amount" ELSE NULL END`,
              ),
            ),
            literal("0"),
          ),
          "totalAmount",
        ],
        ...Object.entries(SUMMARY_AMOUNT_BUCKETS).map(
          ([alias, types]) =>
            [
              fn(
                "COALESCE",
                fn(
                  "SUM",
                  literal(
                    `CASE WHEN "FranchiseePayment"."status" = '${PaymentRecordStatus.Completed}' AND "FranchiseePayment"."type" IN (${types
                      .map((t) => `'${t}'`)
                      .join(", ")}) THEN "FranchiseePayment"."amount" ELSE NULL END`,
                  ),
                ),
                literal("0"),
              ),
              alias,
            ] as const,
        ),
      ],
      include: commonInclude as any,
      where: where as any,
      group: [
        col("FranchiseePayment.franchiseId"),
        col("FranchiseePayment.franchiseeId"),

        col("franchise.id"),
        col("franchise.name"),

        col("franchisee.id"),
        col("franchisee.name"),
        col("franchisee.mail"),
      ],
      order: [[col("franchise.name"), "ASC"]],
      limit,
      offset,
      subQuery: false,
    } as any);

    const summaries: FranchisePaymentSummaryRow[] = groupRows.map((r: any) => {
      const raw = r.get({ plain: true });
      return {
        franchiseId: raw.franchiseId ?? null,
        franchiseName: raw.franchise?.name ?? "Unassigned Franchise",
        franchiseeId:
          raw.franchiseeId != null ? Number(raw.franchiseeId) : null,
        franchiseeName: raw.franchisee?.name ?? null,
        franchiseeEmail: raw.franchisee?.mail ?? null,
        totalPayments: Number(raw.totalPayments ?? 0),
        totalCompleted: Number(raw.totalCompleted ?? 0),
        totalPending: Number(raw.totalPending ?? 0),
        totalAmount: Number(raw.totalAmount ?? 0),
        franchiseFeeAmount: Number(raw.franchiseFeeAmount ?? 0),
        ciTrainingAmount: Number(raw.ciTrainingAmount ?? 0),
        orderAmount: Number(raw.orderAmount ?? 0),
      };
    });

    return { rows: summaries, total, page, limit };
  }

  async findLatestCompletedFeePaymentId(
    franchiseId: string,
  ): Promise<number | null> {
    const row = await this.findOne(
      {
        franchiseId,
        status: PaymentRecordStatus.Completed,
        type: {
          [Op.in]: [
            PaymentType.FRANCHISE_FEE,
            PaymentType.PROGRAM_FEE,
            PaymentType.RENEWAL_FEE,
          ],
        },
      } as any,
      { order: [["paidAt", "DESC"]] } as any,
    );
    return row?.id ?? null;
  }

  /**
   * All completed payments linked to an agreement, newest first. Used by the
   * agreement detail view to surface every payment received against the
   * agreement (advance / lump-sum / prior-installment records created during
   * existing-franchise setup), not just the single `agreement.paymentId`.
   */
  async findCompletedByAgreementId(
    agreementId: number,
  ): Promise<FranchiseePayment[]> {
    return this.findAll({
      where: {
        agreementId,
        status: PaymentRecordStatus.Completed,
      } as any,
      order: [["paidAt", "DESC"]],
    } as any);
  }

  async findByOrderIds(orderIds: number[]): Promise<FranchiseePayment[]> {
    return FranchiseePayment.findAll({
      where: {
        orderId: { [Op.in]: orderIds },
        status: {
          [Op.in]: [
            PaymentRecordStatus.Completed,
            PaymentRecordStatus.Refunding,
            PaymentRecordStatus.Refunded,
            PaymentRecordStatus.RefundFailed,
          ],
        },
      },
      order: [["paidAt", "DESC"]],
    } as any);
  }
}
