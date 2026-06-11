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
import { StudentLevelProgressionRepository } from "@students/infrastructure/repositories/student-level-progression.repository";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";
import { StudentLevelProgressionMapper } from "@students/infrastructure/mappers/student-level-progression.mapper";
import { OrderRepository } from "@order-management/infrastructure/repositories/order.repository";
import { ShipmentReadRepository } from "@order-management/infrastructure/repositories/shipment-read.repository";
import { DispatchOrderItemRepository } from "@order-management/infrastructure/repositories/dispatch-order-item.repository";
import { OrderAggregate } from "@order-management/domain/entities/order.aggregate";
import { OrderNotFoundError } from "@order-management/order-management.errors";
import { CertificatePdfMergeService } from "./certificate-pdf-merge.service";
import { CertificateIssuanceService } from "./certificate-issuance.service";
import { StudentStreamCertificationRepository } from "../../infrastructure/repositories/student-stream-certification.repository";

const BLOCKED_SHIPMENT = new Set(["SHIPPED", "DELIVERED", "CANCELLED"]);

export interface ConfirmDispatchResult {
  dispatched: number[];
  dispatchedStreamCerts: number[];
  skipped: number[];
  skippedStreamCerts: number[];
  orderId: number;
}

/**
 * Two-step bulk dispatch flow:
 *
 *   1. `previewMergedPdf(ids)` — eligibility-gates the input, then returns the
 *      merged PDF bytes for the admin to download/print. Pure read; no state
 *      changes.
 *
 *   2. `confirmDispatch(ids, adminId, targetOrderId?)` — wrapped in a single
 *      transaction: re-fetches eligibility (idempotency guard), creates or
 *      validates the dispatch order header, atomically flips eligible SLP rows
 *      to DISPATCHED and mirrors them into `dispatch_order_items`, then emits
 *      one `CERTIFICATE_DISPATCHED` event per row after commit. Repeated calls
 *      with the same IDs are no-ops.
 *
 * The SLP row carries the certificate dispatch *lifecycle* (status, timestamp,
 * dispatchOrderId) and stays the source of truth for eligibility and the
 * cancel/revert flow. In addition, `confirmDispatch` writes one CERTIFICATE
 * `dispatch_order_items` row per cert (delete-then-insert, keyed on
 * progressionId) so the order / shipment / delivery-challan read paths — which
 * only read `dispatch_order_items` — can see dispatched certificates. The
 * delete-first step is the idempotency guard the old auto-create listener
 * (`order-management/application/listeners/certificate-dispatch.listener.ts`,
 * removed) lacked, so re-dispatch after a cancel cannot duplicate rows.
 */
@Injectable()
export class CertificateDispatchService {
  private readonly log = new Logger(CertificateDispatchService.name);

  constructor(
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly students: StudentRepository,
    private readonly orders: OrderRepository,
    private readonly shipments: ShipmentReadRepository,
    private readonly merge: CertificatePdfMergeService,
    private readonly transactions: TransactionService,
    private readonly events: EventPublisher,
    // Used by the combined Approve-and-Dispatch flow to reuse the existing
    // per-cert approval pipeline (which fires CERTIFICATION_CERTIFICATE_ISSUED
    // and triggers the CertificateIssuedListener mailing).
    private readonly issuance: CertificateIssuanceService,
    // Mirrors dispatched certs into dispatch_order_items so the order/shipment
    // read paths can see them (the SLP row alone isn't read by those views).
    private readonly dispatchItems: DispatchOrderItemRepository,
    private readonly streamCertifications: StudentStreamCertificationRepository,
  ) {}

  listEligible(query: ListQueryDto) {
    return this.progressions.listDispatchEligibleForAdmin(query);
  }

  /** Widened eligibility (PENDING ∪ ISSUED+NOT_DISPATCHED) for the combined modal. */
  listApproveAndDispatchEligible(query: ListQueryDto) {
    return this.progressions.listApproveAndDispatchEligibleForAdmin(query);
  }

  /** Read-only classifier used by the combined modal for its summary panel. */
  classifyForApproveAndDispatch(ids: number[]) {
    return this.progressions.classifyForApproveAndDispatch(ids);
  }

  /**
   * Approve any PENDING ids in the input (no-op for already-ISSUED rows).
   * Reuses `CertificateIssuanceService.approveCertificate` per cert so the
   * existing `CertificateIssuedListener` mail pipeline runs unchanged.
   * Throws BAD_REQUEST upfront if any id is REJECTED / NONE / already DISPATCHED
   * — partial approval across an ineligible set is a foot-gun.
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
      await this.progressions.classifyForApproveAndDispatch(ids);
    if (ineligible.length) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Ineligible for approve-and-dispatch: ${JSON.stringify(ineligible)}`,
      );
    }
    const approved: number[] = [];
    const failed: number[] = [];
    for (const id of approveIds) {
      try {
        await this.issuance.approveCertificate(id, adminId);
        approved.push(id);
      } catch (e) {
        this.log.warn(`Approval failed for ${id} in combined flow: ${e}`);
        failed.push(id);
      }
    }
    return { approved, alreadyIssued: alreadyIssuedIds, failed };
  }

  async previewMergedPdf(
    ids: number[],
    streamCertIds: number[] = [],
  ): Promise<Uint8Array> {
    if (!ids?.length && !streamCertIds?.length) {
      throw new ErrorException("BAD_REQUEST", "No certificate ids provided");
    }
    let autoStreamIds: number[] = [];
    if (ids?.length) {
      const eligible = await this.progressions.findDispatchEligibleByIds(ids);
      const eligibleIds = new Set(eligible.map((r) => r.id));
      const ineligibleIds = ids.filter((id) => !eligibleIds.has(id));
      if (ineligibleIds.length) {
        throw new ErrorException(
          "BAD_REQUEST",
          `Ineligible for dispatch (must be ISSUED + NOT_DISPATCHED): [${ineligibleIds.join(", ")}]`,
        );
      }
      // Stream completion is coupled to the last level's certificate — a
      // student's issued, un-dispatched stream certs always ship with their
      // level certs, so the preview bundles them automatically.
      const bundled =
        await this.streamCertifications.findDispatchEligibleByStudentIds([
          ...new Set(eligible.map((r) => (r as any).studentId as number)),
        ]);
      autoStreamIds = bundled.map((r) => r.id);
    }
    if (streamCertIds?.length) {
      const eligibleStream =
        await this.streamCertifications.findDispatchEligibleByIds(streamCertIds);
      const eligibleStreamIds = new Set(eligibleStream.map((r) => r.id));
      const ineligibleStream = streamCertIds.filter(
        (id) => !eligibleStreamIds.has(id),
      );
      if (ineligibleStream.length) {
        throw new ErrorException(
          "BAD_REQUEST",
          `Stream certificates ineligible for dispatch: [${ineligibleStream.join(", ")}]`,
        );
      }
    }
    const combinedStreamIds = [
      ...new Set([...(streamCertIds ?? []), ...autoStreamIds]),
    ];
    return this.merge.mergeForDispatch(ids ?? [], combinedStreamIds);
  }

  async confirmDispatch(
    ids: number[],
    adminId: number,
    targetOrderId?: number,
    streamCertIds: number[] = [],
  ): Promise<ConfirmDispatchResult> {
    if (!ids?.length && !streamCertIds?.length) {
      throw new ErrorException("BAD_REQUEST", "No certificate ids provided");
    }

    // Idempotency guard: re-fetch eligibility right before write.
    const eligible = await this.progressions.findDispatchEligibleByIds(ids ?? []);
    const eligibleIds = eligible.map((r) => r.id);
    const skipped = (ids ?? []).filter((id) => !eligibleIds.includes(id));

    // Stream completion is coupled to the last level's certificate, so any
    // issued, un-dispatched stream certs of the selected students are
    // bundled into this dispatch automatically (union with explicit ids).
    const autoBundledStream = eligible.length
      ? await this.streamCertifications.findDispatchEligibleByStudentIds([
          ...new Set(eligible.map((r) => (r as any).studentId as number)),
        ])
      : [];
    const explicitStream = streamCertIds?.length
      ? await this.streamCertifications.findDispatchEligibleByIds(streamCertIds)
      : [];
    const streamById = new Map<number, any>();
    for (const row of [...explicitStream, ...autoBundledStream]) {
      streamById.set((row as any).id, row);
    }
    const eligibleStream = [...streamById.values()];
    const eligibleStreamIds = eligibleStream.map((r) => r.id);
    const skippedStream = (streamCertIds ?? []).filter(
      (id) => !eligibleStreamIds.includes(id),
    );

    if (!eligibleIds.length && !eligibleStreamIds.length) {
      throw new ErrorException(
        "INVALID_STATE",
        "No eligible certificates to dispatch (all are already dispatched or not yet issued)",
      );
    }

    // All certs in a single dispatch must share one franchise + one program,
    // because the dispatch order header carries franchiseId + programId.
    const studentIds = [...new Set([...eligible.map((r) => r.studentId), ...eligibleStream.map((r) => r.studentId)])];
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

    // Use franchiseeId from the SLP createdBy field of the first eligible row.
    // This is the franchise user who originally raised the cert request.
    const franchiseeId = (eligible[0] as any)?.createdBy ?? (eligibleStream[0] as any)?.createdBy ?? adminId;

    // studentId → plain student, reused for the item rows (in-txn) and the
    // per-progression events emitted after commit.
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

      if (eligibleIds.length) {
        const affected = await this.progressions.markManyDispatched(
          eligibleIds,
          orderId,
          now,
          adminId,
          t,
        );
        if (affected !== eligibleIds.length) {
          // Concurrent race — fewer rows changed than expected. Roll back.
          throw new ErrorException(
            "CONFLICT",
            `Dispatch race: ${affected}/${eligibleIds.length} rows updated`,
          );
        }

        // Mirror the dispatched certs into dispatch_order_items so the order read
        // path (order-query.service) and the shipment / delivery-challan views can
        // see them — the SLP row alone isn't read by those queries. Delete first,
        // keyed on progressionId, so re-dispatching after an order cancel can't
        // accumulate duplicate rows (the guard the old auto-create listener lacked).
        await this.dispatchItems.deleteByProgressionIds(eligibleIds, t);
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
              progressionId: (row as any).id,
              marksObtained: (row as any).marks ?? null,
              franchiseId,
            };
          }),
          t,
        );
      }

      if (eligibleStreamIds.length) {
        // No CERTIFICATE_DISPATCHED event for stream certs — no payload-compatible listeners yet.
        const affectedStream = await this.streamCertifications.markManyDispatched(
          eligibleStreamIds, orderId, now, adminId, t,
        );
        if (affectedStream !== eligibleStreamIds.length) {
          throw new ErrorException("CONFLICT", `Dispatch race: ${affectedStream}/${eligibleStreamIds.length} stream cert rows updated`);
        }
        await this.dispatchItems.deleteByStreamCertificationIds(eligibleStreamIds, t);
        await this.dispatchItems.createMany(
          eligibleStream.map((row) => {
            const student = studentLookup.get((row as any).studentId);
            return {
              orderId,
              itemType: "CERTIFICATE" as const,
              studentId: (row as any).studentId,
              studentName: student?.name ?? "",
              rollNo: student?.rollNo ?? "",
              dateOfBirth: student?.dateOfBirth ?? null,
              programId,
              levelId: null,
              progressionId: null,
              streamCertificationId: (row as any).id,
              marksObtained: null,
              franchiseId,
            };
          }),
          t,
        );
      }

      return { orderId };
    });

    if (eligibleIds.length) {
      // Emit one event per progression AFTER commit (per-aggregate granularity).
      // Sanity-load entity to confirm post-state (uses the new mapper).
      const dispatchedRows =
        await this.progressions.findByIdsForDispatch(eligibleIds);
      for (const row of dispatchedRows) {
        const entity = StudentLevelProgressionMapper.toDispatchEntity(row);
        const props = entity.toProps();
        if (props.certificateDispatchStatus !== "DISPATCHED") continue;
        const student = studentLookup.get((row as any).studentId);
        const payload = new CertificateDispatchedEvent(
          props.id,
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
            `certificate-dispatched event failed for progression ${props.id}: ${e}`,
          );
        }
      }
    }

    return {
      dispatched: eligibleIds,
      dispatchedStreamCerts: eligibleStreamIds,
      skipped,
      skippedStreamCerts: skippedStream,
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
    // The SLP markManyDispatched still happens inside the same outer txn, so
    // the consistency boundary is: if SLP update fails, the dispatch order
    // exists but no SLPs point at it — an orphan order, recoverable manually.
    // If/when OrderRepository.createAggregate gains a `{ transaction }` opt,
    // wire it through here.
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
