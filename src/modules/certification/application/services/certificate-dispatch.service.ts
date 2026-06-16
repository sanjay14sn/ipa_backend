import { Injectable, Logger } from "@nestjs/common";
import { ErrorException } from "@shared/errors/error-exception";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { CertificateDispatchedEvent } from "@shared/events/domain-events.classes";
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from "@shared/enums/domain.enums";
import { TransactionService } from "@infra/database/transaction.service";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { StudentLevelCertificateRepository } from "@students/infrastructure/repositories/student-level-certificate.repository";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";
import { StudentLevelCertificateMapper } from "@students/infrastructure/mappers/student-level-certificate.mapper";
import { OrderRepository } from "@order-management/infrastructure/repositories/order.repository";
import { ShipmentReadRepository } from "@order-management/infrastructure/repositories/shipment-read.repository";
import { DispatchOrderItemRepository } from "@order-management/infrastructure/repositories/dispatch-order-item.repository";
import { OrderAggregate } from "@order-management/domain/entities/order.aggregate";
import { OrderNotFoundError } from "@order-management/order-management.errors";
import { CertificatePdfMergeService } from "./certificate-pdf-merge.service";
import { CertificateIssuanceService } from "./certificate-issuance.service";

const BLOCKED_SHIPMENT = new Set(["SHIPPED", "DELIVERED", "CANCELLED"]);

export interface ConfirmDispatchResult {
  dispatched: number[];
  skipped: number[];
  orderId: number;
}

/**
 * Two-step bulk dispatch flow, now operating on per-cert child rows
 * (`student_level_certificates`) — one row per (progression × template) is the
 * dispatch unit. `ids` everywhere are certificate (child-row) ids.
 *
 *   1. `previewMergedPdf(certIds)` — eligibility-gates, returns the merged PDF.
 *   2. `confirmDispatch(certIds, adminId, targetOrderId?)` — in one transaction:
 *      flips eligible certs to DISPATCHED, mirrors them into
 *      `dispatch_order_items` (delete-then-insert keyed on `certificateId`), and
 *      emits one `CERTIFICATE_DISPATCHED` event per cert after commit.
 *
 * The `dispatch_order_items` row keeps `progressionId` populated (the order /
 * shipment / delivery-challan read paths re-derive level/marks/instructor from
 * it) and adds `certificateId` as the new dispatch + idempotency key.
 */
@Injectable()
export class CertificateDispatchService {
  private readonly log = new Logger(CertificateDispatchService.name);

  constructor(
    private readonly certs: StudentLevelCertificateRepository,
    private readonly students: StudentRepository,
    private readonly orders: OrderRepository,
    private readonly shipments: ShipmentReadRepository,
    private readonly merge: CertificatePdfMergeService,
    private readonly transactions: TransactionService,
    private readonly events: EventPublisher,
    // Reuses the per-progression approval pipeline (fires CERTIFICATE_ISSUED).
    private readonly issuance: CertificateIssuanceService,
    // Mirrors dispatched certs into dispatch_order_items for order/shipment views.
    private readonly dispatchItems: DispatchOrderItemRepository,
  ) {}

  listEligible(query: ListQueryDto) {
    return this.certs.listDispatchEligibleForAdmin(query);
  }

  /** Widened eligibility (PENDING ∪ ISSUED+NOT_DISPATCHED) for the combined modal. */
  listApproveAndDispatchEligible(query: ListQueryDto) {
    return this.certs.listApproveAndDispatchEligibleForAdmin(query);
  }

  /** Read-only classifier used by the combined modal's summary panel. */
  classifyForApproveAndDispatch(ids: number[]) {
    return this.certs.classifyForApproveAndDispatch(ids);
  }

  /**
   * Approve any PENDING certs in the input. Approval is per-progression (issuing
   * a level's certs is all-or-nothing), so the selected PENDING cert ids are
   * mapped to their distinct progression ids and each progression is approved —
   * issuing every PENDING cert on it. Throws BAD_REQUEST upfront if any id is
   * REJECTED / NONE / already DISPATCHED.
   */
  async approveSubset(
    ids: number[],
    adminId: number,
  ): Promise<{
    approved: number[];
    alreadyIssued: number[];
    failed: number[];
  }> {
    if (!ids?.length) {
      throw new ErrorException("BAD_REQUEST", "No certificate ids provided");
    }
    const { approveIds, alreadyIssuedIds, ineligible } =
      await this.certs.classifyForApproveAndDispatch(ids);
    if (ineligible.length) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Ineligible for approve-and-dispatch: ${JSON.stringify(ineligible)}`,
      );
    }
    const progressionIds =
      await this.certs.findProgressionIdsByCertIds(approveIds);
    const approved: number[] = [];
    const failed: number[] = [];
    for (const progId of progressionIds) {
      try {
        await this.issuance.approveCertificate(progId, adminId);
        approved.push(progId);
      } catch (e) {
        this.log.warn(`Approval failed for progression ${progId}: ${e}`);
        failed.push(progId);
      }
    }
    return { approved, alreadyIssued: alreadyIssuedIds, failed };
  }

  async previewMergedPdf(ids: number[]): Promise<Uint8Array> {
    if (!ids?.length) {
      throw new ErrorException("BAD_REQUEST", "No certificate ids provided");
    }
    const eligible = await this.certs.findDispatchEligibleByIds(ids);
    const eligibleIds = new Set(eligible.map((r) => r.id));
    const ineligibleIds = ids.filter((id) => !eligibleIds.has(id));
    if (ineligibleIds.length) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Ineligible for dispatch (must be ISSUED + NOT_DISPATCHED): [${ineligibleIds.join(", ")}]`,
      );
    }
    return this.merge.mergeIssuedCertificates(ids);
  }

  async confirmDispatch(
    ids: number[],
    adminId: number,
    targetOrderId?: number,
  ): Promise<ConfirmDispatchResult> {
    if (!ids?.length) {
      throw new ErrorException("BAD_REQUEST", "No certificate ids provided");
    }

    // Idempotency guard: re-fetch eligibility right before write.
    const eligible = await this.certs.findDispatchEligibleByIds(ids);
    const eligibleIds = eligible.map((r) => r.id);
    const skipped = ids.filter((id) => !eligibleIds.includes(id));

    if (!eligibleIds.length) {
      throw new ErrorException(
        "INVALID_STATE",
        "No eligible certificates to dispatch (all are already dispatched or not yet issued)",
      );
    }

    // All certs in one dispatch must share one franchise + one program (the
    // dispatch order header carries franchiseId + programId).
    const studentIds = [...new Set(eligible.map((r) => r.studentId))];
    const studentRows = await Promise.all(
      studentIds.map((sid) => this.students.findById(sid)),
    );
    const studentPlains = studentRows
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => r.get({ plain: true }) as any);

    if (studentPlains.length !== studentIds.length) {
      throw new ErrorException(
        "NOT_FOUND",
        "One or more students missing for selected certificates",
      );
    }

    const franchiseIds = [...new Set(studentPlains.map((s) => s.franchiseId))];
    if (franchiseIds.length !== 1) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Bulk dispatch must be scoped to a single franchise",
      );
    }
    const franchiseId = franchiseIds[0];

    const programIds = [...new Set(studentPlains.map((s) => s.programId))];
    if (programIds.length !== 1) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Bulk dispatch must be scoped to a single program",
      );
    }
    const programId = programIds[0];

    // The franchise user who originally raised the cert request (child.createdBy).
    const franchiseeId = (eligible[0] as any)?.createdBy ?? adminId;

    const studentLookup = new Map<number, any>(
      studentPlains.map((s) => [s.id, s]),
    );

    const now = new Date();
    const result = await this.transactions.run(async (t) => {
      let orderId: number;
      if (targetOrderId != null) {
        await this.assertTargetOrder(targetOrderId, franchiseId);
        orderId = targetOrderId;
      } else {
        orderId = await this.createDispatchOrderRow(
          franchiseId,
          franchiseeId,
          programId,
          t,
        );
      }

      const affected = await this.certs.markManyDispatched(
        eligibleIds,
        orderId,
        now,
        adminId,
        t,
      );
      if (affected !== eligibleIds.length) {
        throw new ErrorException(
          "CONFLICT",
          `Dispatch race: ${affected}/${eligibleIds.length} rows updated`,
        );
      }

      // Mirror dispatched certs into dispatch_order_items so the order/shipment/
      // delivery-challan read paths can see them. Delete-then-insert keyed on
      // certificateId (the new per-cert idempotency key); progressionId is kept
      // populated for the order read path that re-derives level/marks from it.
      await this.dispatchItems.deleteByCertificateIds(eligibleIds, t);
      await this.dispatchItems.createMany(
        eligible.map((row) => {
          const student = studentLookup.get((row as any).studentId);
          return {
            orderId,
            itemType: "CERTIFICATE" as const,
            studentId: (row as any).studentId,
            studentName: student?.name ?? "",
            rollNo: student?.rollNo ?? "",
            dateOfBirth: student?.dateOfBirth ?? null,
            programId,
            levelId: (row as any).levelId ?? null,
            progressionId: (row as any).progressionId ?? null,
            certificateId: (row as any).id,
            marksObtained: (row as any).marks ?? null,
            franchiseId,
          };
        }),
        t,
      );

      return { orderId };
    });

    // Emit one event per certificate AFTER commit. Sanity-load to confirm state.
    const dispatchedRows = await this.certs.findByIdsForDispatch(eligibleIds);
    for (const row of dispatchedRows) {
      const entity = StudentLevelCertificateMapper.toDispatchEntity(row);
      const props = entity.toProps();
      if (props.certificateDispatchStatus !== "DISPATCHED") continue;
      const student = studentLookup.get((row as any).studentId);
      const payload = new CertificateDispatchedEvent(
        props.id,
        props.progressionId,
        props.studentId,
        result.orderId,
        now,
        adminId,
        student?.franchiseId ?? franchiseId,
        student?.programId ?? programId,
        props.levelId,
      );
      try {
        await this.events.publish(
          DomainEvent.CERTIFICATION_CERTIFICATE_DISPATCHED,
          payload,
        );
      } catch (e) {
        this.log.warn(
          `certificate-dispatched event failed for certificate ${props.id}: ${e}`,
        );
      }
    }

    return {
      dispatched: eligibleIds,
      skipped,
      orderId: result.orderId,
    };
  }

  private async assertTargetOrder(
    orderId: number,
    franchiseId: string,
  ): Promise<void> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new OrderNotFoundError();
    if ((order as any).franchiseId !== franchiseId) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Target order franchise does not match selected certificates",
      );
    }
    const shipment = await this.shipments.findByOrderId(orderId);
    if (shipment && BLOCKED_SHIPMENT.has((shipment as any).status)) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Cannot attach to order in shipment state ${(shipment as any).status}`,
      );
    }
  }

  private async createDispatchOrderRow(
    franchiseId: string,
    franchiseeId: number,
    programId: number | null,
    _transaction: unknown,
  ): Promise<number> {
    // NOTE: OrderRepository.createAggregate doesn't accept a transaction option
    // in its current signature; the order row is created in its own write.
    const aggregate = OrderAggregate.createDispatch({
      referenceId: `DSP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      franchiseId,
      franchiseeId,
      programId,
      orderType: OrderType.CERTIFICATE_DISPATCH,
      paymentStatus: OrderPaymentStatus.FREE,
      status: OrderLifecycleStatus.ACTIVE,
      allocationStatus: OrderAllocationStatus.ALLOCATED,
      fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
      totalAmount: 0,
      notes: null,
      createdBy: franchiseeId,
      paidAt: null,
      readyToShipAt: new Date(),
      backorderedAt: null,
      cancelledAt: null,
    });
    const saved = await this.orders.createAggregate(aggregate);
    const id = saved?.toProps().id;
    if (!id) {
      throw new ErrorException("INTERNAL", "Dispatch order create failed");
    }
    return id;
  }
}
