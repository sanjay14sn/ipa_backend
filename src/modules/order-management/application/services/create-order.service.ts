import { Inject, Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { TransactionService } from "@infra/database/transaction.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ErrorException } from "@shared/errors/error-exception";
import { InventoryCategory } from "@shared/enums/inventory-category.enum";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import {
  OrderManagementOrderPaidEvent,
  OrderPaidEvent,
  OrderPlacedEvent,
} from "@shared/events/domain-events.classes";
import {
  AgreementStatus,
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
  PaymentRecordStatus,
} from "@shared/enums/domain.enums";
import { CreateOrderDto } from "../dto/create-order.dto";
import { AdminCreateOrderDto } from "../dto/admin-create-order.dto";
import { OrderPricingService } from "./order-pricing.service";
import { OrderAggregate } from "../../domain/entities/order.aggregate";
import { clubOrderLinesForUnifiedPersistence } from "@order-management/domain/policies/club-order-lines.policy";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { OrderLineRepository } from "../../infrastructure/repositories/order-line.repository";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";
import { StudentLevelProgressionRepository } from "@students/infrastructure/repositories/student-level-progression.repository";
import { InventoryLevelTemplateRepository } from "@inventory-management/infrastructure/repositories/inventory-level-template.repository";
import { ProgramKitRepository } from "@inventory-management/infrastructure/repositories/program-kit.repository";
import { FranchiseProgramKitRepository } from "@inventory-management/infrastructure/repositories/franchise-program-kit.repository";
import { FranchiseKitService } from "@inventory-management/application/services/franchise-kit.service";
import { AgreementsService } from "@contracting/application/services/agreements.service";
import { CreateFranchiseKitOrderDto } from "../dto/create-franchise-kit-order.dto";
import { InventoryCITrainingLevelTemplateRepository } from "@inventory-management/infrastructure/repositories/inventory-ci-training-level-template.repository";
import { FranchiseePaymentRepository } from "@billing/infrastructure/repositories/franchisee-payment.repository";
import { COURSE_INSTRUCTOR_READER, type CourseInstructorReader } from "@course-instructor/index-contracts";
import { CITrainingRepository } from "@ci-training/infrastructure/repositories/ci-training.repository";
import { StreamRepository } from "@academic-catalog/infrastructure/repositories/stream.repository";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { FranchiseNetworkService } from "@franchise-network/application/services/franchise-network.service";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import { studentIdsFromInvoicePreview } from "../utils/invoice-preview-participants";
import { buildOrderPlacedLines } from "../utils/order-placed-lines";

/** Pick the most-common programId (MODE) from a list, deterministic tiebreak on lowest id. */
/**
 * Half a paisa. The captured amount comes back as DECIMAL(10,2) from the
 * database while the order total is recomputed in JS floats, so a payment that
 * is exactly correct can still land a hair short after the round-trip.
 */
const PAISE_EPSILON = 0.005;

/**
 * True when the captured amount does not cover the order total.
 *
 * Compared with a tolerance rather than `<` because an unrounded float total
 * (…5600000000002) against a correct DECIMAL payment produced a spurious
 * BAD_REQUEST — and that code is in DETERMINISTIC_REJECTION_CODES, so orphan
 * recovery refunded the customer instead of creating their order.
 */
function isUnderpaid(capturedAmount: unknown, orderTotal: number): boolean {
  return Number(capturedAmount ?? 0) < orderTotal - PAISE_EPSILON;
}

/** The payment-row fields the ORDER_PAID receipt carries (structural — the repo returns a model). */
type ClaimedPaymentFields = {
  id: number;
  amount: unknown;
  currency?: string | null;
  method?: string | null;
  bank?: string | null;
  wallet?: string | null;
  vpa?: string | null;
  razorpayPaymentId?: string | null;
  paidAt?: Date | string | null;
};

function pickDominantProgramId(
  programIds: ReadonlyArray<number | null | undefined>,
): number | null {
  const counts = new Map<number, number>();
  for (const id of programIds) {
    if (id == null) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  let bestId: number | null = null;
  let bestCount = -1;
  for (const [id, count] of counts) {
    if (
      count > bestCount ||
      (count === bestCount && bestId != null && id < bestId)
    ) {
      bestCount = count;
      bestId = id;
    }
  }
  return bestId;
}

@Injectable()
export class CreateOrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly pricing: OrderPricingService,
    private readonly outbox: OutboxPublisherService,
    private readonly students: StudentRepository,
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly levelTemplates: InventoryLevelTemplateRepository,
    private readonly programKits: ProgramKitRepository,
    private readonly franchiseProgramKits: FranchiseProgramKitRepository,
    private readonly payments: FranchiseePaymentRepository,
    @Inject(COURSE_INSTRUCTOR_READER)
    private readonly ciInstructors: CourseInstructorReader,
    private readonly ciTrainings: CITrainingRepository,
    private readonly ciLevelTemplates: InventoryCITrainingLevelTemplateRepository,
    private readonly streams: StreamRepository,
    private readonly levels: LevelRepository,
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly franchiseKit: FranchiseKitService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly agreements: AgreementsService,
    private readonly transactions: TransactionService,
  ) {}

  private async getSelectedProgramKits(
    franchiseId: string,
    programIds: number[],
    agreementIdByProgramId: Map<number, number | null>,
  ) {
    const selectedByProgramId = new Map<
      number,
      Array<{ inventoryItemId: number; quantity: number; category: string | null }>
    >();

    if (programIds.length === 0) return selectedByProgramId;

    // *WithItem so each kit carries `inventoryItem.category` — needed to keep
    // t-shirts out of the general order lines (they ship via the dropdown).
    const programKits =
      await this.programKits.findActiveProgramKitsWithItem(programIds);
    if (programKits.length === 0) return selectedByProgramId;

    // Group active program kits by program so each program resolves against
    // its own agreement (a single order can span multiple programs).
    const kitsByProgramId = new Map<number, typeof programKits>();
    for (const kit of programKits) {
      const bucket = kitsByProgramId.get(kit.programId) ?? [];
      bucket.push(kit);
      kitsByProgramId.set(kit.programId, bucket);
    }

    await Promise.all(
      [...kitsByProgramId.entries()].map(async ([programId, kits]) => {
        const agreementId = agreementIdByProgramId.get(programId) ?? null;
        const selections =
          await this.franchiseProgramKits.findEffectiveSelections(
            franchiseId,
            kits.map((kit) => kit.id),
            agreementId,
          );
        const quantityByProgramKitId = new Map(
          selections.map((row) => [row.programKitId, row.quantity]),
        );

        const bucket: Array<{
          inventoryItemId: number;
          quantity: number;
          category: string | null;
        }> = [];
        for (const kit of kits) {
          if (!quantityByProgramKitId.has(kit.id)) continue;
          const quantity = Math.max(
            1,
            Number(
              quantityByProgramKitId.get(kit.id) ?? kit.defaultQuantity ?? 1,
            ),
          );
          bucket.push({
            inventoryItemId: kit.inventoryItemId,
            quantity,
            category: (kit as any).inventoryItem?.category ?? null,
          });
        }
        if (bucket.length) selectedByProgramId.set(programId, bucket);
      }),
    );

    return selectedByProgramId;
  }

  async execute(
    dto: CreateOrderDto,
    franchiseId: string,
    franchiseeId: number,
  ) {
    const uniqueIds = [...new Set(dto.studentIds)];
    const students = await this.students.findByIds(uniqueIds);
    if (students.length !== uniqueIds.length) {
      throw new ErrorException("STUDENT_NOT_FOUND");
    }
    if (students.some((student) => student.franchiseId !== franchiseId)) {
      throw new ErrorException("FORBIDDEN", "Student not in franchise");
    }

    const templates = await this.levelTemplates.findByLevelIds([
      ...new Set(students.map((student) => student.levelId)),
    ]);
    if (templates.length === 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "No inventory templates configured for the selected students",
      );
    }

    const templatesByLevelId = new Map<number, any[]>();
    for (const template of templates) {
      const bucket = templatesByLevelId.get(template.levelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.levelId, bucket);
    }
    const missingTemplateStudentIds = students
      .filter(
        (student) =>
          (templatesByLevelId.get(student.levelId) ?? []).length === 0,
      )
      .map((student) => student.id);
    if (missingTemplateStudentIds.length > 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        `No inventory templates configured for student(s): ${missingTemplateStudentIds.join(", ")}`,
      );
    }

    const preview = await this.pricing.previewForStudents(
      uniqueIds,
      franchiseId,
    );
    const previewByStudentId = new Map(
      preview.students.map((row) => [row.studentId, row]),
    );
    const firstLevelProgramIds = [
      ...new Set(
        preview.students
          .filter((row) => row.isFirstLevel)
          .map((row) => row.programId),
      ),
    ];
    const agreementIdByProgramId = new Map<number, number | null>();
    for (const row of preview.students) {
      if (!agreementIdByProgramId.has(row.programId)) {
        agreementIdByProgramId.set(
          row.programId,
          Number.isInteger(row.agreementId) ? row.agreementId : null,
        );
      }
    }
    const selectedKitsByProgramId = await this.getSelectedProgramKits(
      franchiseId,
      firstLevelProgramIds,
      agreementIdByProgramId,
    );
    const selectedKitItemIdsByProgramId = new Map<number, Set<number>>();
    for (const [programId, rows] of selectedKitsByProgramId.entries()) {
      selectedKitItemIdsByProgramId.set(
        programId,
        new Set(rows.map((row) => row.inventoryItemId)),
      );
    }

    // Duplicate-order guard
    const activeOrders = await this.orders.findFiltered({
      franchiseId,
      orderType: OrderType.STUDENT_LEVEL_REQUEST,
      status: OrderLifecycleStatus.ACTIVE,
    });

    if (activeOrders.length > 0) {
      const activeOrderIds = activeOrders.map((o) => o.id);
      const allInventoryItemIds = [
        ...new Set([
          ...templates.map((t) => t.inventoryItemId),
          ...[...selectedKitsByProgramId.values()]
            .flat()
            .map((k) => k.inventoryItemId),
        ]),
      ];
      const existingLinesLegacy = await this.orderLines.findConflictingLines(
        activeOrderIds,
        uniqueIds,
        allInventoryItemIds,
      );
      const existingLinesInvoice =
        await this.orderLines.findConflictingLinesViaInvoiceStudentGroups(
          activeOrderIds,
          uniqueIds,
          allInventoryItemIds,
        );

      const conflictingStudentIds = new Set<number>();
      for (const line of existingLinesLegacy) {
        if (line.studentId == null) continue;
        const student = students.find((s) => s.id === line.studentId);
        if (!student) continue;
        const previewStudent = previewByStudentId.get(line.studentId);
        const selectedKitItemIds = previewStudent?.isFirstLevel
          ? (selectedKitItemIdsByProgramId.get(previewStudent.programId) ??
            new Set<number>())
          : new Set<number>();
        const levelTemplates = templatesByLevelId.get(student.levelId) ?? [];
        if (
          levelTemplates.some(
            (t) => t.inventoryItemId === line.inventoryItemId,
          ) ||
          selectedKitItemIds.has(line.inventoryItemId)
        ) {
          conflictingStudentIds.add(line.studentId);
        }
      }
      for (const line of existingLinesInvoice) {
        const orderRow = (line as any).order as
          | { invoicePreview?: Record<string, unknown> }
          | undefined;
        const previewStudentIds = studentIdsFromInvoicePreview(
          orderRow?.invoicePreview,
        ).filter((id) => uniqueIds.includes(id));
        for (const lineStudentId of previewStudentIds) {
          const student = students.find((s) => s.id === lineStudentId);
          if (!student) continue;
          const previewStudent = previewByStudentId.get(lineStudentId);
          const selectedKitItemIds = previewStudent?.isFirstLevel
            ? (selectedKitItemIdsByProgramId.get(previewStudent.programId) ??
              new Set<number>())
            : new Set<number>();
          const levelTemplates = templatesByLevelId.get(student.levelId) ?? [];
          if (
            levelTemplates.some(
              (t) => t.inventoryItemId === line.inventoryItemId,
            ) ||
            selectedKitItemIds.has(line.inventoryItemId)
          ) {
            conflictingStudentIds.add(lineStudentId);
          }
        }
      }

      if (conflictingStudentIds.size > 0) {
        throw new ErrorException(
          "CONFLICT",
          `Material order already exists for student(s): ${[...conflictingStudentIds].join(", ")}`,
        );
      }
    }

    // Verify captured payment record when caller supplies one
    if (dto.paymentRecordId != null) {
      const payment = await this.payments.findOne({
        id: dto.paymentRecordId,
        franchiseeId,
      } as any);
      if (!payment) {
        throw new ErrorException("NOT_FOUND", "Payment record not found");
      }
      if (payment.status !== PaymentRecordStatus.Completed) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Payment is not in a completed state",
        );
      }
      const orderAmount = Number(preview.totalAmount ?? 0);
      if (isUnderpaid(payment.amount, orderAmount)) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Payment amount does not match the order total",
        );
      }
    }

    const paymentStatus =
      dto.paymentRecordId != null
        ? OrderPaymentStatus.PAID
        : Number(preview.totalAmount) <= 0
          ? OrderPaymentStatus.FREE
          : OrderPaymentStatus.PENDING;

    const priceMap = new Map<number, number>(
      preview.students.map((s) => [s.studentId, s.totalPrice]),
    );

    // Order-level GST totals: sum of per-student royalty + material + kit GST.
    const roundPaise = (n: number) => Math.round(n * 100) / 100;
    const orderGstAmount = roundPaise(
      preview.students.reduce(
        (sum, s) =>
          sum +
          Number(s.royaltyGst ?? 0) +
          Number(s.materialCostGst ?? 0) +
          Number(s.kitCostGst ?? 0),
        0,
      ),
    );
    const orderTotalAmount = Number(preview.totalAmount ?? 0);
    const orderSubtotalAmount = roundPaise(orderTotalAmount - orderGstAmount);
    const orderIsGstInclusive = orderGstAmount === 0;

    // Set of kit inventory item ids per program — used to tag KIT vs MATERIAL.
    const kitInventoryIdsByProgramId = new Map<number, Set<number>>();
    for (const [programId, rows] of selectedKitsByProgramId.entries()) {
      kitInventoryIdsByProgramId.set(
        programId,
        new Set(rows.map((row) => row.inventoryItemId)),
      );
    }

    const programId = pickDominantProgramId(
      preview.students.map((row) => row.programId),
    );
    const created = await this.orders.createAggregate(
      OrderAggregate.create({
        referenceId: `ORD-${Date.now()}`,
        franchiseId,
        franchiseeId,
        programId,
        orderType: OrderType.STUDENT_LEVEL_REQUEST,
        paymentStatus,
        status: OrderLifecycleStatus.ACTIVE,
        allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
        totalAmount: orderTotalAmount,
        subtotalAmount: orderSubtotalAmount,
        gstAmount: orderGstAmount,
        isGstInclusive: orderIsGstInclusive,
        notes: dto.notes?.trim() || null,
        createdBy: franchiseeId,
        lines: students.flatMap((student) => {
          const previewStudent = previewByStudentId.get(student.id);
          const quantityByInventoryItemId = new Map<number, number>();

          for (const template of templatesByLevelId.get(student.levelId) ??
            []) {
            const current =
              quantityByInventoryItemId.get(template.inventoryItemId) ?? 0;
            quantityByInventoryItemId.set(
              template.inventoryItemId,
              current + Math.max(1, Number(template.defaultQuantity ?? 1)),
            );
          }

          if (previewStudent?.isFirstLevel) {
            for (const kit of selectedKitsByProgramId.get(
              previewStudent.programId,
            ) ?? []) {
              const current =
                quantityByInventoryItemId.get(kit.inventoryItemId) ?? 0;
              quantityByInventoryItemId.set(
                kit.inventoryItemId,
                current + Math.max(1, Number(kit.quantity ?? 1)),
              );
            }
          }

          const kitInventoryIds = previewStudent
            ? (kitInventoryIdsByProgramId.get(previewStudent.programId) ??
              new Set<number>())
            : new Set<number>();
          const inventoryLines = [...quantityByInventoryItemId.entries()].map(
            ([inventoryItemId, quantity]) => ({ inventoryItemId, quantity }),
          );
          let priced = false;
          return inventoryLines.map((line) => {
            const studentPrice = Number(priceMap.get(student.id) ?? 0);
            const unitPrice = priced ? 0 : studentPrice;
            const totalPrice = priced ? 0 : studentPrice;
            priced = true;
            const lineCategory: "KIT" | "MATERIAL" = kitInventoryIds.has(
              line.inventoryItemId,
            )
              ? "KIT"
              : "MATERIAL";
            return {
              inventoryItemId: line.inventoryItemId,
              quantity: line.quantity,
              unitPrice,
              totalPrice,
              unitNetPrice: unitPrice,
              unitGstAmount: 0,
              lineGstAmount: 0,
              lineCategory,
              studentId: student.id,
              instructorId: null,
              reservedQty: 0,
              backorderedQty: 0,
              fulfilledQty: 0,
            };
          });
        }),
      }),
    );

    if (
      (paymentStatus === OrderPaymentStatus.FREE ||
        paymentStatus === OrderPaymentStatus.PAID) &&
      created
    ) {
      const props = created.toProps();

      if (dto.paymentRecordId != null) {
        await this._applyPaymentRecord(dto.paymentRecordId, franchiseeId, props.id!);
      }
      await this._publishOrderPaid(props);

      if (students.length > 0) {
        const studentIds = students.map((s) => s.id);
        const levelIds = [...new Set(students.map((s) => s.levelId))];
        await this.progressions.setMaterialsOrdered(studentIds, levelIds);
      }
    }

    return created;
  }

  async executeForInstructors(
    dto: { instructorIds: number[]; notes?: string },
    franchiseId: string,
    franchiseeId: number,
  ) {
    const { lines, trainingIds: eligibleTrainingIds, programIds } =
      await this._buildCILines(dto.instructorIds, franchiseId);

    const programId = pickDominantProgramId(programIds);
    const created = await this.orders.createAggregate(
      OrderAggregate.create({
        referenceId: `ORD-${Date.now()}`,
        franchiseId,
        franchiseeId,
        programId,
        orderType: OrderType.CI_TRAINING,
        paymentStatus: OrderPaymentStatus.FREE,
        status: OrderLifecycleStatus.ACTIVE,
        allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
        totalAmount: 0,
        subtotalAmount: 0,
        gstAmount: 0,
        isGstInclusive: true,
        notes: dto.notes?.trim() || null,
        createdBy: franchiseeId,
        lines,
      }),
    );

    if (created) {
      const props = created.toProps();
      await this._publishOrderPlaced(props);
      await this._publishOrderPaid(props);
      await this.ciTrainings.markMaterialsOrdered(eligibleTrainingIds);
    }

    return created;
  }

  async executeUnified(
    dto: CreateOrderDto,
    franchiseId: string,
    franchiseeId: number,
    opts?: { forcePaid?: boolean; createdBy?: number },
  ) {
    const hasStudents = (dto.studentIds?.length ?? 0) > 0;
    const hasCIs = (dto.instructorIds?.length ?? 0) > 0;
    const hasKits = (dto.startingKitItems?.length ?? 0) > 0;
    const hasCustom = (dto.customItems?.length ?? 0) > 0;
    const hasFranchiseKit = (dto.franchiseKitItems?.length ?? 0) > 0;

    if (!hasStudents && !hasCIs && !hasKits && !hasCustom && !hasFranchiseKit) {
      throw new ErrorException("BAD_REQUEST", "Nothing to order");
    }

    // Franchise-kit items can only be re-ordered once the admin has dispatched
    // the first (free) kit — same gate as the standalone re-order flow.
    if (hasFranchiseKit) {
      await this._assertFranchiseKitDispatched(franchiseId);
    }

    const preview = await this.pricing.previewUnified(
      {
        studentIds: dto.studentIds,
        instructorIds: dto.instructorIds,
        startingKitItems: dto.startingKitItems,
        customItems: dto.customItems,
        franchiseKitItems: dto.franchiseKitItems,
        franchiseKitProgramId: dto.franchiseKitProgramId,
      },
      franchiseId,
    );
    const totalAmount = Number(preview.totalAmount ?? 0);

    const priceMap = new Map<number, number>(
      (preview.studentGroups ?? []).map((g) => [
        g.studentId,
        Number(g.totalPrice ?? 0),
      ]),
    );

    if (hasStudents) {
      for (const id of dto.studentIds!) {
        if (!priceMap.has(id)) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Unified preview has no pricing for student ${id}`,
          );
        }
      }
    }

    const firstLevelStudentIds = new Set<number>(
      (preview.studentGroups ?? [])
        .filter((g: { isFirstLevel?: boolean }) => g.isFirstLevel === true)
        .map((g: { studentId: number }) => Number(g.studentId))
        .filter((id) => Number.isInteger(id)),
    );

    let studentLines: any[] = [];
    let studentMeta: { studentIds: number[]; levelIds: number[] } | null = null;
    let studentProgramIds: number[] = [];
    if (hasStudents) {
      const result = await this._buildStudentLines(
        dto.studentIds!,
        franchiseId,
        priceMap,
        firstLevelStudentIds,
      );
      studentLines = result.lines;
      studentMeta = {
        studentIds: result.studentIds,
        levelIds: result.levelIds,
      };
      studentProgramIds = result.programIds;
    }

    let ciLines: any[] = [];
    let eligibleTrainingIds: number[] = [];
    let ciProgramIds: number[] = [];
    if (hasCIs) {
      const result = await this._buildCILines(dto.instructorIds!, franchiseId);
      ciLines = result.lines;
      eligibleTrainingIds = result.trainingIds;
      ciProgramIds = result.programIds;
    }

    let kitLines: any[] = [];
    let kitProgramIds: number[] = [];
    if (hasKits) {
      const result = await this._buildStartingKitLines(
        dto.startingKitItems!,
        franchiseId,
      );
      kitLines = result.lines;
      kitProgramIds = result.programIds;
    }

    // Custom (re-order) lines are already validated + priced by previewUnified
    // off inventory unitPrice with no GST; build persisted lines straight from
    // the preview groups so we never trust client-supplied prices.
    const customLines = (preview.customGroups ?? []).flatMap(
      (group: {
        studentId: number;
        items: Array<{
          inventoryItemId: number;
          quantity: number;
          unitPrice: number;
          totalPrice: number;
        }>;
      }) =>
        group.items.map((item) => ({
          inventoryItemId: item.inventoryItemId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
          unitNetPrice: item.unitPrice,
          unitGstAmount: 0,
          lineGstAmount: 0,
          lineCategory: null,
          studentId: group.studentId,
          instructorId: null,
          reservedQty: 0,
          backorderedQty: 0,
          fulfilledQty: 0,
        })),
    );

    // Franchise-kit re-order lines: franchise-level (no student), KIT category,
    // already validated + priced by previewUnified off the configured kit
    // (GST-exempt). Built straight from the preview so client prices aren't trusted.
    const franchiseKitLines = (preview.franchiseKitGroups ?? []).map(
      (line: {
        inventoryItemId: number;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
      }) => ({
        inventoryItemId: line.inventoryItemId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        totalPrice: line.totalPrice,
        unitNetPrice: line.unitPrice,
        unitGstAmount: 0,
        lineGstAmount: 0,
        lineCategory: "KIT",
        studentId: null,
        instructorId: null,
        reservedQty: 0,
        backorderedQty: 0,
        fulfilledQty: 0,
      }),
    );

    // Student program dominates; fall back to CI, starting-kit, then the
    // franchise-kit program (kit-only orders carry no student/CI program).
    const programId =
      pickDominantProgramId(studentProgramIds) ??
      pickDominantProgramId(ciProgramIds) ??
      pickDominantProgramId(kitProgramIds) ??
      dto.franchiseKitProgramId;

    const allLines = [
      ...studentLines,
      ...ciLines,
      ...kitLines,
      ...customLines,
      ...franchiseKitLines,
    ];
    const persistedLines = clubOrderLinesForUnifiedPersistence(allLines);

    let claimedPayment: ClaimedPaymentFields | null = null;
    if (dto.paymentRecordId != null) {
      const payment = await this.payments.findOne({
        id: dto.paymentRecordId,
        franchiseeId,
      } as any);
      if (!payment)
        throw new ErrorException("NOT_FOUND", "Payment record not found");
      if (payment.status !== PaymentRecordStatus.Completed) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Payment is not in a completed state",
        );
      }
      // The webhook-driven orphan recovery (F1) may have already built this
      // order from the same stored cart. The payment claim is the idempotency
      // key: if it is already linked, that order IS this request's result —
      // return it rather than building a duplicate and losing the claim race.
      // Checked before the amount guard: the linked order already exists, so
      // price drift since initiate-time must not turn a retry into a 400.
      if (payment.orderId != null) {
        const existing = await this.orders.findAggregateById(payment.orderId);
        if (existing) return existing;
      }
      if (isUnderpaid(payment.amount, totalAmount)) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Payment amount does not match the order total",
        );
      }
      claimedPayment = payment as unknown as ClaimedPaymentFields;
    }

    const paymentStatus =
      dto.paymentRecordId != null
        ? OrderPaymentStatus.PAID
        : totalAmount <= 0
          ? OrderPaymentStatus.FREE
          : opts?.forcePaid
            ? OrderPaymentStatus.PAID
            : OrderPaymentStatus.PENDING;

    const orderType = hasStudents
      ? OrderType.STUDENT_LEVEL_REQUEST
      : hasCIs && !hasKits && !hasCustom && !hasFranchiseKit
        ? OrderType.CI_TRAINING
        : hasFranchiseKit && !hasCIs && !hasKits && !hasCustom
          ? OrderType.FRANCHISE_KIT
          : hasCustom && !hasKits
            ? OrderType.STUDENT_CUSTOM_ORDER
            : OrderType.STUDENT_LEVEL_REQUEST;

    const invoicePreviewSnapshot = JSON.parse(
      JSON.stringify(preview),
    ) as Record<string, unknown>;

    // Order creation, the payment claim and the ORDER_PAID publish are one
    // atomic unit. Committing the order first and claiming afterwards left a
    // window where a crash produced a committed PAID order with no linked
    // payment and no ORDER_PAID — it would never allocate, and the orphan
    // reconciler would then build a SECOND order for the same payment because
    // the first is invisible to it. Rolling back also removes the need for the
    // compensating deletes that previously ran here, which were themselves two
    // non-transactional statements.
    let lostClaim = false;
    const created = await this.transactions.run(async (t) => {
      const order = await this.orders.createAggregate(
        OrderAggregate.create({
          referenceId: `ORD-${Date.now()}`,
          franchiseId,
          franchiseeId,
          programId,
          orderType,
          paymentStatus,
          status: OrderLifecycleStatus.ACTIVE,
          allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
          fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
          totalAmount,
          subtotalAmount: Number((preview as any).subtotalAmount ?? totalAmount),
          gstAmount: Number((preview as any).gstAmount ?? 0),
          isGstInclusive:
            (preview as any).isGstInclusive ??
            Number((preview as any).gstAmount ?? 0) === 0,
          notes: dto.notes?.trim() || null,
          invoicePreview: invoicePreviewSnapshot,
          createdBy: opts?.createdBy ?? franchiseeId,
          lines: persistedLines,
        }),
        { transaction: t },
      );

      if (order) {
        await this._publishOrderPlaced(order.toProps(), t);
      }

      if (
        (paymentStatus === OrderPaymentStatus.FREE ||
          paymentStatus === OrderPaymentStatus.PAID) &&
        order
      ) {
        const props = order.toProps();

        if (dto.paymentRecordId != null) {
          try {
            await this._applyPaymentRecord(
              dto.paymentRecordId,
              franchiseeId,
              props.id!,
              t,
            );
          } catch (e) {
            if (e instanceof ErrorException && e.code === "CONFLICT") {
              // Lost the claim race. Roll the whole thing back and resolve the
              // winner outside the transaction — its side effects already ran.
              lostClaim = true;
            }
            throw e;
          }
          if (claimedPayment) {
            await this._publishOrderPaymentReceived(props, claimedPayment, t);
          }
        }
        await this._publishOrderPaid(props, t);

        if (studentMeta) {
          await this.progressions.setMaterialsOrdered(
            studentMeta.studentIds,
            studentMeta.levelIds,
          );
        }
        if (eligibleTrainingIds.length > 0) {
          await this.ciTrainings.markMaterialsOrdered(eligibleTrainingIds);
        }
      }

      return order;
    }).catch(async (e) => {
      if (!lostClaim) throw e;
      // The concurrent claimer's order is the authoritative result for this
      // payment — return it rather than failing the caller.
      const winner = await this.payments.findOne({
        id: dto.paymentRecordId!,
        franchiseeId,
      } as any);
      if (winner?.orderId != null) {
        const existing = await this.orders.findAggregateById(winner.orderId);
        if (existing) return existing;
      }
      throw e;
    });

    return created;
  }

  /**
   * Admin create-on-behalf: the same unified pipeline as the franchisee create,
   * with the payment step skipped — the order lands PAID with no FranchiseePayment
   * row (mirroring POST /admin/order/:id/pay semantics) and publishes ORDER_PAID
   * in the same transaction, so allocation proceeds immediately. A genuinely ₹0
   * cart still lands FREE, exactly as it would for the franchisee.
   */
  async executeUnifiedForAdmin(dto: AdminCreateOrderDto, adminId: number) {
    const franchise = await this.franchiseReads.findById(dto.franchiseId);
    if (!franchise) {
      throw new ErrorException("NOT_FOUND", "Franchise not found");
    }

    // Mirror FranchiseOperationalAccessGuard: orders are only placeable for a
    // franchise whose main agreement is Active/Suspended. Pricing does not fail
    // naturally otherwise (kit selection falls back to seeded defaults).
    const main = await this.agreements.getMainAgreementForFranchise(
      dto.franchiseId,
    );
    if (
      !main ||
      (main.status !== AgreementStatus.Active &&
        main.status !== AgreementStatus.Suspended)
    ) {
      throw new ErrorException(
        "FORBIDDEN",
        "Franchise agreement is not in an operational state",
      );
    }

    return this.executeUnified(dto, dto.franchiseId, franchise.franchiseeId, {
      forcePaid: true,
      createdBy: adminId,
    });
  }

  private async _buildStudentLines(
    studentIds: number[],
    franchiseId: string,
    priceMap: Map<number, number>,
    firstLevelStudentIds: Set<number>,
  ) {
    const uniqueIds = [...new Set(studentIds)];
    const students = await this.students.findByIds(uniqueIds);
    if (students.length !== uniqueIds.length) {
      throw new ErrorException("STUDENT_NOT_FOUND");
    }
    if (students.some((s) => s.franchiseId !== franchiseId)) {
      throw new ErrorException("FORBIDDEN", "Student not in franchise");
    }

    const uniqueLevelIds = [...new Set(students.map((s) => s.levelId))];
    const templates = await this.levelTemplates.findByLevelIds(uniqueLevelIds);
    if (templates.length === 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "No inventory templates configured for the selected students",
      );
    }

    const templatesByLevelId = new Map<number, any[]>();
    for (const template of templates) {
      const bucket = templatesByLevelId.get(template.levelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.levelId, bucket);
    }

    const missingTemplateStudentIds = students
      .filter((s) => (templatesByLevelId.get(s.levelId) ?? []).length === 0)
      .map((s) => s.id);
    if (missingTemplateStudentIds.length > 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        `No inventory templates configured for student(s): ${missingTemplateStudentIds.join(", ")}`,
      );
    }

    // Resolve level -> programId for kit lookup
    const levelObjects = await this.levels.findByIds(uniqueLevelIds);
    const programIdByLevelId = new Map<number, number>();
    for (const lv of levelObjects) {
      programIdByLevelId.set(lv.id, lv.programId);
    }
    const uniqueProgramIds = [
      ...new Set(levelObjects.map((lv) => lv.programId)),
    ];

    const agreementIdByProgramId = new Map<number, number | null>();
    await Promise.all(
      uniqueProgramIds.map(async (programId) => {
        const terms =
          await this.franchiseNetwork.getInvoiceTermsForFranchiseProgram(
            franchiseId,
            programId,
          );
        agreementIdByProgramId.set(programId, terms?.id ?? null);
      }),
    );

    const selectedKitsByProgramId = await this.getSelectedProgramKits(
      franchiseId,
      uniqueProgramIds,
      agreementIdByProgramId,
    );
    const selectedKitItemIdsByProgramId = new Map<number, Set<number>>();
    for (const [programId, rows] of selectedKitsByProgramId.entries()) {
      selectedKitItemIdsByProgramId.set(
        programId,
        new Set(rows.map((r) => r.inventoryItemId)),
      );
    }

    // Duplicate-order guard (student level)
    const activeOrders = await this.orders.findFiltered({
      franchiseId,
      orderType: OrderType.STUDENT_LEVEL_REQUEST,
      status: OrderLifecycleStatus.ACTIVE,
    });
    if (activeOrders.length > 0) {
      const activeOrderIds = activeOrders.map((o) => o.id);
      const firstLevelProgramIds = [
        ...new Set(
          students
            .filter((s) => firstLevelStudentIds.has(s.id))
            .map((s) => programIdByLevelId.get(s.levelId))
            .filter(
              (pid): pid is number =>
                typeof pid === "number" && Number.isInteger(pid),
            ),
        ),
      ];
      const kitInventoryIdsForGuard = [
        ...new Set(
          firstLevelProgramIds.flatMap((pid) =>
            (selectedKitsByProgramId.get(pid) ?? []).map(
              (k: { inventoryItemId: number }) => k.inventoryItemId,
            ),
          ),
        ),
      ];
      const allInventoryItemIds = [
        ...new Set([
          ...templates.map((t) => t.inventoryItemId),
          ...kitInventoryIdsForGuard,
        ]),
      ];
      const existingLinesLegacy = await this.orderLines.findConflictingLines(
        activeOrderIds,
        uniqueIds,
        allInventoryItemIds,
      );
      const existingLinesInvoice =
        await this.orderLines.findConflictingLinesViaInvoiceStudentGroups(
          activeOrderIds,
          uniqueIds,
          allInventoryItemIds,
        );
      const conflictingStudentIds = new Set<number>();
      for (const line of existingLinesLegacy) {
        if (line.studentId == null) continue;
        const student = students.find((s) => s.id === line.studentId);
        if (!student) continue;
        const levelTemplateList = templatesByLevelId.get(student.levelId) ?? [];
        const studentProgramId = programIdByLevelId.get(student.levelId);
        const kitItemIds =
          firstLevelStudentIds.has(student.id) && studentProgramId != null
            ? (selectedKitItemIdsByProgramId.get(studentProgramId) ??
              new Set<number>())
            : new Set<number>();
        if (
          levelTemplateList.some(
            (t) => t.inventoryItemId === line.inventoryItemId,
          ) ||
          kitItemIds.has(line.inventoryItemId)
        ) {
          conflictingStudentIds.add(line.studentId);
        }
      }
      for (const line of existingLinesInvoice) {
        const orderRow = (line as any).order as
          | { invoicePreview?: Record<string, unknown> }
          | undefined;
        const previewStudentIds = studentIdsFromInvoicePreview(
          orderRow?.invoicePreview,
        ).filter((id) => uniqueIds.includes(id));
        for (const lineStudentId of previewStudentIds) {
          const student = students.find((s) => s.id === lineStudentId);
          if (!student) continue;
          const levelTemplateList =
            templatesByLevelId.get(student.levelId) ?? [];
          const studentProgramId = programIdByLevelId.get(student.levelId);
          const kitItemIds =
            firstLevelStudentIds.has(lineStudentId) && studentProgramId != null
              ? (selectedKitItemIdsByProgramId.get(studentProgramId) ??
                new Set<number>())
              : new Set<number>();
          if (
            levelTemplateList.some(
              (t) => t.inventoryItemId === line.inventoryItemId,
            ) ||
            kitItemIds.has(line.inventoryItemId)
          ) {
            conflictingStudentIds.add(lineStudentId);
          }
        }
      }
      if (conflictingStudentIds.size > 0) {
        throw new ErrorException(
          "CONFLICT",
          `Material order already exists for student(s): ${[...conflictingStudentIds].join(", ")}`,
        );
      }
    }

    const lines = students.flatMap((student) => {
      const quantityByInventoryItemId = new Map<number, number>();
      for (const template of templatesByLevelId.get(student.levelId) ?? []) {
        const current =
          quantityByInventoryItemId.get(template.inventoryItemId) ?? 0;
        quantityByInventoryItemId.set(
          template.inventoryItemId,
          current + Math.max(1, Number(template.defaultQuantity ?? 1)),
        );
      }
      const studentProgramId = programIdByLevelId.get(student.levelId);
      if (studentProgramId != null && firstLevelStudentIds.has(student.id)) {
        for (const kit of selectedKitsByProgramId.get(studentProgramId) ?? []) {
          const current =
            quantityByInventoryItemId.get(kit.inventoryItemId) ?? 0;
          quantityByInventoryItemId.set(
            kit.inventoryItemId,
            current + Math.max(1, Number(kit.quantity ?? 1)),
          );
        }
      }
      const inventoryLines = [...quantityByInventoryItemId.entries()].map(
        ([inventoryItemId, quantity]) => ({ inventoryItemId, quantity }),
      );
      let priced = false;
      return inventoryLines.map((line) => {
        const studentPrice = Number(priceMap.get(student.id) ?? 0);
        const unitPrice = priced ? 0 : studentPrice;
        const totalPrice = priced ? 0 : studentPrice;
        priced = true;
        return {
          inventoryItemId: line.inventoryItemId,
          quantity: line.quantity,
          unitPrice,
          totalPrice,
          studentId: student.id,
          instructorId: null as null,
          reservedQty: 0,
          backorderedQty: 0,
          fulfilledQty: 0,
        };
      });
    });

    return {
      lines,
      studentIds: students.map((s) => s.id),
      levelIds: [...new Set(students.map((s) => s.levelId))],
      programIds: students
        .map((s) => {
          const programId = programIdByLevelId.get(s.levelId);
          return typeof programId === "number" ? programId : null;
        })
        .filter((id): id is number => id != null),
    };
  }

  private async _buildCILines(instructorIds: number[], franchiseId: string) {
    const uniqueIds = [...new Set(instructorIds)];
    const instructors = await this.ciInstructors.findByIds(uniqueIds);
    if (instructors.length !== uniqueIds.length) {
      throw new ErrorException(
        "NOT_FOUND",
        "One or more instructors not found",
      );
    }
    if (instructors.some((ci) => ci.franchiseId !== franchiseId)) {
      throw new ErrorException("FORBIDDEN", "Instructor not in franchise");
    }

    const activeTrainings =
      await this.ciTrainings.findActiveByInstructorIds(uniqueIds);
    if (activeTrainings.length === 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "None of the selected instructors have an active training level",
      );
    }

    const eligibleTrainings = activeTrainings.filter(
      (t) => !t.materialsOrdered,
    );
    if (eligibleTrainings.length === 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Materials have already been ordered for all selected instructors at their current training level",
      );
    }

    const activeLevelIds = [
      ...new Set(eligibleTrainings.map((t) => t.trainingLevelId)),
    ];
    const templates =
      await this.ciLevelTemplates.findByTrainingLevelIds(activeLevelIds);
    if (templates.length === 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "No inventory templates configured for the selected instructors",
      );
    }

    const templatesByLevelId = new Map<number, any[]>();
    for (const template of templates) {
      const bucket = templatesByLevelId.get(template.ciTrainingLevelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.ciTrainingLevelId, bucket);
    }

    const activeByInstructor = new Map<number, any>();
    for (const training of eligibleTrainings) {
      activeByInstructor.set(training.instructorId, training);
    }

    const lines = uniqueIds.flatMap((id) => {
      const activeTraining = activeByInstructor.get(id);
      if (!activeTraining) return [];
      return (templatesByLevelId.get(activeTraining.trainingLevelId) ?? []).map(
        (template) => ({
          inventoryItemId: template.inventoryItemId,
          quantity: template.defaultQuantity,
          unitPrice: 0,
          totalPrice: 0,
          studentId: null as null,
          instructorId: id,
          reservedQty: 0,
          backorderedQty: 0,
          fulfilledQty: 0,
        }),
      );
    });

    return {
      lines,
      trainingIds: eligibleTrainings.map((t) => t.id),
      programIds: instructors.map((ci) => ci.programId),
    };
  }

  private async _buildStartingKitLines(
    items: Array<{
      streamId: number;
      tshirtItemId: number | null;
      quantity: number;
    }>,
    franchiseId: string,
  ) {
    const uniqueStreamIds = [...new Set(items.map((i) => i.streamId))];
    const streams = await this.streams.findByIds(uniqueStreamIds);
    if (streams.length !== uniqueStreamIds.length) {
      throw new ErrorException("NOT_FOUND", "One or more streams not found");
    }
    const qtyByStreamId = new Map<number, number>();
    for (const item of items) {
      qtyByStreamId.set(
        item.streamId,
        (qtyByStreamId.get(item.streamId) ?? 0) + item.quantity,
      );
    }

    const firstLevels = await Promise.all(
      streams.map((s) =>
        this.levels
          .findByStreamProgramDisplayOrder(s.id, s.programId!, 1)
          .then((lv) => {
            if (!lv)
              throw new ErrorException(
                "BAD_REQUEST",
                `Stream ${s.id} has no first level configured`,
              );
            return lv;
          }),
      ),
    );

    const programIds = [...new Set(firstLevels.map((lv) => lv.programId))];
    const agreementIdByProgramId = new Map<number, number | null>();
    await Promise.all(
      programIds.map(async (programId) => {
        const terms =
          await this.franchiseNetwork.getInvoiceTermsForFranchiseProgram(
            franchiseId,
            programId,
          );
        agreementIdByProgramId.set(programId, terms?.id ?? null);
      }),
    );

    const firstLevelIds = firstLevels.map((lv) => lv.id);
    const templates = await this.levelTemplates.findByLevelIds(firstLevelIds);
    const templatesByLevelId = new Map<number, any[]>();
    for (const t of templates) {
      const bucket = templatesByLevelId.get(t.levelId) ?? [];
      bucket.push(t);
      templatesByLevelId.set(t.levelId, bucket);
    }

    const kitsByProgramId = await this.getSelectedProgramKits(
      franchiseId,
      programIds,
      agreementIdByProgramId,
    );

    const quantityByInventoryItemId = new Map<number, number>();

    for (const stream of streams) {
      const firstLevel = firstLevels.find((lv) => lv.streamId === stream.id)!;
      const qty = qtyByStreamId.get(stream.id) ?? 1;

      const levelItems = templatesByLevelId.get(firstLevel.id) ?? [];
      const kitItems = kitsByProgramId.get(firstLevel.programId) ?? [];

      const allItems = [
        ...levelItems.map((t) => ({
          inventoryItemId: t.inventoryItemId,
          baseQty: Math.max(1, Number(t.defaultQuantity ?? 1)),
        })),
        // T-shirts are fulfilled via the per-row dropdown selection below, not
        // as general kit lines — exclude them here to avoid double-counting.
        // (They remain in `kitsByProgramId` for the selection validation.)
        ...kitItems
          .filter((k) => k.category !== InventoryCategory.TShirts)
          .map((k) => ({
            inventoryItemId: k.inventoryItemId,
            baseQty: Math.max(1, Number(k.quantity ?? 1)),
          })),
      ];

      for (const item of allItems) {
        const lineQty = item.baseQty * qty;
        quantityByInventoryItemId.set(
          item.inventoryItemId,
          (quantityByInventoryItemId.get(item.inventoryItemId) ?? 0) + lineQty,
        );
      }
    }

    // Per-row t-shirt selection becomes an extra order line so the t-shirt is
    // fulfilled at checkout. Defense-in-depth: the t-shirt must be an
    // agreement-configured program-kit item for that stream's program (the
    // dropdown is filtered the same way, but the client payload is not trusted).
    const programIdByStreamId = new Map<number, number>(
      firstLevels.map((lv) => [lv.streamId, lv.programId]),
    );
    for (const row of items) {
      if (row.tshirtItemId == null) continue;
      const programId = programIdByStreamId.get(row.streamId);
      const configured =
        programId != null &&
        (kitsByProgramId.get(programId) ?? []).some(
          (k) => k.inventoryItemId === row.tshirtItemId,
        );
      if (!configured) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Selected t-shirt is not configured for this agreement",
        );
      }
      quantityByInventoryItemId.set(
        row.tshirtItemId,
        (quantityByInventoryItemId.get(row.tshirtItemId) ?? 0) + row.quantity,
      );
    }

    const lines = [...quantityByInventoryItemId.entries()].map(
      ([inventoryItemId, quantity]) => ({
        inventoryItemId,
        quantity,
        unitPrice: 0,
        totalPrice: 0,
        studentId: null,
        instructorId: null,
        reservedQty: 0,
        backorderedQty: 0,
        fulfilledQty: 0,
      }),
    );
    return { lines, programIds };
  }

  /**
   * Defense-in-depth for custom orders: every submitted inventory item must be
   * one the student is actually offered — a level-template item for their level
   * or an agreement-configured program-kit item for their program. Mirrors the
   * allowed set returned by OrderQueryService.listAvailableItemsForStudents.
   */
  private async _assertCustomItemsAllowed(
    students: Array<{ id: number; levelId: number; programId: number }>,
    customItems: Array<{ studentId: number; inventoryItemId: number }>,
    franchiseId: string,
  ) {
    const studentById = new Map(students.map((s) => [s.id, s]));
    const levelIds = [...new Set(students.map((s) => s.levelId))];
    const programIds = [...new Set(students.map((s) => s.programId))];

    const [levelTemplateRows, programKitRows] = await Promise.all([
      this.levelTemplates.findByLevelIds(levelIds),
      this.programKits.findByProgramIdsActive(programIds),
    ]);

    const levelItemIdsByLevelId = new Map<number, Set<number>>();
    for (const t of levelTemplateRows) {
      const set = levelItemIdsByLevelId.get(t.levelId) ?? new Set<number>();
      set.add(t.inventoryItemId);
      levelItemIdsByLevelId.set(t.levelId, set);
    }

    const kitRowsByProgramId = new Map<number, typeof programKitRows>();
    for (const kit of programKitRows) {
      const bucket = kitRowsByProgramId.get(kit.programId) ?? [];
      bucket.push(kit);
      kitRowsByProgramId.set(kit.programId, bucket);
    }
    const kitItemIdsByProgramId = new Map<number, Set<number>>();
    await Promise.all(
      [...kitRowsByProgramId.entries()].map(async ([programId, kits]) => {
        const terms =
          await this.franchiseNetwork.getInvoiceTermsForFranchiseProgram(
            franchiseId,
            programId,
          );
        const selections =
          await this.franchiseProgramKits.findEffectiveSelections(
            franchiseId,
            kits.map((k) => k.id),
            terms?.id ?? null,
          );
        const selectedKitIds = new Set(selections.map((s) => s.programKitId));
        kitItemIdsByProgramId.set(
          programId,
          new Set(
            kits
              .filter((k) => selectedKitIds.has(k.id))
              .map((k) => k.inventoryItemId),
          ),
        );
      }),
    );

    for (const item of customItems) {
      const student = studentById.get(item.studentId);
      if (!student) throw new ErrorException("STUDENT_NOT_FOUND");
      const allowed =
        (levelItemIdsByLevelId.get(student.levelId)?.has(item.inventoryItemId) ??
          false) ||
        (kitItemIdsByProgramId
          .get(student.programId)
          ?.has(item.inventoryItemId) ??
          false);
      if (!allowed) {
        throw new ErrorException(
          "BAD_REQUEST",
          "One or more items are not available for the selected student",
        );
      }
    }
  }

  async executeCustom(
    dto: {
      studentIds: number[];
      customItems: Array<{
        studentId: number;
        inventoryItemId: number;
        quantity: number;
      }>;
      notes?: string;
    },
    franchiseId: string,
    franchiseeId: number,
  ) {
    const uniqueStudentIds = [...new Set(dto.studentIds)];
    const students = await this.students.findByIds(uniqueStudentIds);

    if (students.length !== uniqueStudentIds.length) {
      throw new ErrorException("STUDENT_NOT_FOUND");
    }
    if (students.some((s) => s.franchiseId !== franchiseId)) {
      throw new ErrorException("FORBIDDEN", "Student not in franchise");
    }

    await this._assertCustomItemsAllowed(students, dto.customItems, franchiseId);

    const preview = await this.pricing.previewCustomOrder(
      { studentIds: uniqueStudentIds, customItems: dto.customItems },
      franchiseId,
    );

    const paymentStatus =
      Number(preview.totalAmount) <= 0
        ? OrderPaymentStatus.FREE
        : OrderPaymentStatus.PENDING;

    const programId = pickDominantProgramId(students.map((s) => s.programId));

    const customTotal = Number(preview.totalAmount ?? 0);
    const created = await this.orders.createAggregate(
      OrderAggregate.create({
        referenceId: `ORD-${Date.now()}`,
        franchiseId,
        franchiseeId,
        programId,
        orderType: OrderType.STUDENT_CUSTOM_ORDER,
        paymentStatus,
        status: OrderLifecycleStatus.ACTIVE,
        allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
        totalAmount: customTotal,
        // Custom orders price inventory items directly off `unitPrice` with no
        // GST split. Treat them as inclusive so the UI hides the GST row.
        subtotalAmount: customTotal,
        gstAmount: 0,
        isGstInclusive: true,
        notes: dto.notes?.trim() || null,
        createdBy: franchiseeId,
        lines: preview.lines.map((line) => ({
          inventoryItemId: line.inventoryItemId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          totalPrice: line.totalPrice,
          unitNetPrice: line.unitPrice,
          unitGstAmount: 0,
          lineGstAmount: 0,
          lineCategory: null,
          studentId: line.studentId,
          instructorId: null,
          reservedQty: 0,
          backorderedQty: 0,
          fulfilledQty: 0,
        })),
      }),
    );

    if (created) {
      await this._publishOrderPlaced(created.toProps());
    }
    if (paymentStatus === OrderPaymentStatus.FREE && created) {
      const props = created.toProps();
      await this._publishOrderPaid(props);
    }

    return created;
  }

  /**
   * Admin one-time free franchise kit dispatch for a Valid NEW_FRANCHISE
   * agreement. Idempotent: the agreement's `franchiseKitOrderId` is claimed
   * with a conditional update, so a concurrent double-click loses the race
   * and gets a CONFLICT.
   */
  async executeFranchiseKitDispatch(agreementId: number, adminId: number) {
    const entity = await this.agreements.getAgreementEntityById(agreementId);
    if (!entity) {
      throw new ErrorException("NOT_FOUND", "Agreement not found");
    }
    entity.assertCanDispatchFranchiseKit();
    const agreement = entity.toProps();

    const kitLines = await this.franchiseKit.getFranchiseKitLines(
      agreement.franchiseId,
      agreement.programId,
    );
    if (kitLines.length === 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "No franchise kit configured for this franchise",
      );
    }

    const created = await this.orders.createAggregate(
      OrderAggregate.create({
        referenceId: `ORD-${Date.now()}`,
        franchiseId: agreement.franchiseId,
        franchiseeId: agreement.franchiseeId,
        programId: agreement.programId,
        orderType: OrderType.FRANCHISE_KIT,
        paymentStatus: OrderPaymentStatus.FREE,
        status: OrderLifecycleStatus.ACTIVE,
        allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
        totalAmount: 0,
        subtotalAmount: 0,
        gstAmount: 0,
        isGstInclusive: true,
        notes: null,
        createdBy: adminId,
        lines: kitLines.map((line) => ({
          inventoryItemId: line.inventoryItemId,
          quantity: line.quantity,
          unitPrice: 0,
          totalPrice: 0,
          unitNetPrice: 0,
          unitGstAmount: 0,
          lineGstAmount: 0,
          lineCategory: "KIT",
          studentId: null,
          instructorId: null,
          reservedQty: 0,
          backorderedQty: 0,
          fulfilledQty: 0,
        })),
      }),
    );
    const props = created!.toProps();

    const claimed = await this.agreements.claimFranchiseKitDispatch(
      agreementId,
      props.id!,
    );
    if (!claimed) {
      // Lost the race — discard the never-published order.
      await this.orderLines.destroy({ orderId: props.id! } as any);
      await this.orders.destroy({ id: props.id! } as any);
      throw new ErrorException(
        "CONFLICT",
        "Franchise kit has already been dispatched for this agreement",
      );
    }

    await this._publishOrderPaid(props);
    return created;
  }

  /**
   * The first franchise kit is dispatched by the admin (free, one-time). Until
   * that happens the franchisee may not order franchise-kit items themselves.
   * Read the gate off the franchise's NEW_FRANCHISE agreement `materialsDispatched`
   * tag (flipped by the admin dispatch, or preset at admin existing-franchise
   * setup). Enforced on the franchise-kit preview, which both the standalone
   * preview endpoint and `executeFranchiseKitReorder` pass through before payment.
   */
  private async _assertFranchiseKitDispatched(franchiseId: string) {
    const agreement =
      await this.agreements.getMainAgreementForFranchise(franchiseId);
    if (!agreement?.materialsDispatched) {
      throw new ErrorException(
        "FORBIDDEN",
        "Your franchise kit hasn't been dispatched yet. The admin dispatches the first franchise kit; you'll be able to order kit items here once that's done.",
      );
    }
  }

  /**
   * Server-side pricing for a franchisee's paid franchise-kit re-order.
   * Item choice is restricted to the franchise's configured kit; prices come
   * from the per-franchise override or the inventory catalog price.
   */
  async previewFranchiseKitOrder(
    items: Array<{ inventoryItemId: number; quantity: number }>,
    franchiseId: string,
    programId: number,
  ) {
    await this._assertFranchiseKitDispatched(franchiseId);
    if (!items?.length) {
      throw new ErrorException("BAD_REQUEST", "items required");
    }
    const uniqueIds = new Set(items.map((item) => item.inventoryItemId));
    if (uniqueIds.size !== items.length) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Duplicate inventoryItemId entries are not allowed",
      );
    }

    const kitLines = await this.franchiseKit.getFranchiseKitLines(franchiseId, programId);
    const priceByInventoryItemId = new Map(
      kitLines.map((line) => [line.inventoryItemId, line.effectiveUnitPrice]),
    );

    const invalid = items.filter(
      (item) => !priceByInventoryItemId.has(item.inventoryItemId),
    );
    if (invalid.length > 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Items not in this franchise's kit: ${invalid.map((i) => i.inventoryItemId).join(", ")}`,
      );
    }

    const roundPaise = (n: number) => Math.round(n * 100) / 100;
    const lines = items.map((item) => {
      const unitPrice = priceByInventoryItemId.get(item.inventoryItemId)!;
      return {
        inventoryItemId: item.inventoryItemId,
        quantity: item.quantity,
        unitPrice,
        totalPrice: roundPaise(unitPrice * item.quantity),
      };
    });
    const totalAmount = roundPaise(
      lines.reduce((sum, line) => sum + line.totalPrice, 0),
    );

    return {
      franchiseId,
      lines,
      totalAmount,
      subtotalAmount: totalAmount,
      gstAmount: 0,
      isGstInclusive: true,
    };
  }

  /** Franchisee paid re-order of individual franchise-kit items (pay-first flow). */
  async executeFranchiseKitReorder(
    dto: CreateFranchiseKitOrderDto,
    franchiseId: string,
    franchiseeId: number,
    programId: number,
  ) {
    const preview = await this.previewFranchiseKitOrder(dto.items, franchiseId, programId);
    const totalAmount = Number(preview.totalAmount ?? 0);

    let claimedPayment: ClaimedPaymentFields | null = null;
    if (dto.paymentRecordId != null) {
      const payment = await this.payments.findOne({
        id: dto.paymentRecordId,
        franchiseeId,
      } as any);
      if (!payment) {
        throw new ErrorException("NOT_FOUND", "Payment record not found");
      }
      if (payment.status !== PaymentRecordStatus.Completed) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Payment is not in a completed state",
        );
      }
      if (isUnderpaid(payment.amount, totalAmount)) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Payment amount does not match the order total",
        );
      }
      claimedPayment = payment as unknown as ClaimedPaymentFields;
    }

    const paymentStatus =
      dto.paymentRecordId != null
        ? OrderPaymentStatus.PAID
        : totalAmount <= 0
          ? OrderPaymentStatus.FREE
          : OrderPaymentStatus.PENDING;

    const invoicePreviewSnapshot = JSON.parse(
      JSON.stringify(preview),
    ) as Record<string, unknown>;

    const created = await this.orders.createAggregate(
      OrderAggregate.create({
        referenceId: `ORD-${Date.now()}`,
        franchiseId,
        franchiseeId,
        programId,
        orderType: OrderType.FRANCHISE_KIT,
        paymentStatus,
        status: OrderLifecycleStatus.ACTIVE,
        allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
        totalAmount,
        subtotalAmount: totalAmount,
        gstAmount: 0,
        isGstInclusive: true,
        notes: dto.notes?.trim() || null,
        invoicePreview: invoicePreviewSnapshot,
        createdBy: franchiseeId,
        lines: preview.lines.map((line) => ({
          inventoryItemId: line.inventoryItemId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          totalPrice: line.totalPrice,
          unitNetPrice: line.unitPrice,
          unitGstAmount: 0,
          lineGstAmount: 0,
          lineCategory: "KIT",
          studentId: null,
          instructorId: null,
          reservedQty: 0,
          backorderedQty: 0,
          fulfilledQty: 0,
        })),
      }),
    );

    if (created) {
      await this._publishOrderPlaced(created.toProps());
    }
    if (
      (paymentStatus === OrderPaymentStatus.FREE ||
        paymentStatus === OrderPaymentStatus.PAID) &&
      created
    ) {
      const props = created.toProps();
      if (dto.paymentRecordId != null) {
        await this._applyPaymentRecord(
          dto.paymentRecordId,
          franchiseeId,
          props.id!,
        );
        if (claimedPayment) {
          await this._publishOrderPaymentReceived(props, claimedPayment);
        }
      }
      await this._publishOrderPaid(props);
    }

    return created;
  }

  /**
   * Communications-facing companion to `_publishOrderPaid`: one ORDER_PLACED
   * per real order, from every user-facing creation path. Dispatch orders
   * (`DSP-…`) are internal fulfilment artifacts and stay silent. The payload
   * is enriched here — franchise name, display lines — because the
   * notification catalog builders are pure and cannot look anything up.
   */
  private async _publishOrderPlaced(
    props: {
      id?: number | null;
      referenceId?: string | null;
      orderType: OrderType;
      franchiseId: string;
      franchiseeId: number;
      paymentStatus: OrderPaymentStatus;
      totalAmount: number;
      subtotalAmount?: number | null;
      gstAmount?: number | null;
      isGstInclusive?: boolean | null;
      invoicePreview?: unknown;
    },
    transaction?: Transaction,
  ) {
    const franchise = await this.franchiseReads.findById(props.franchiseId);
    await this.outbox.publish({
      eventName: DomainEvent.ORDER_PLACED,
      aggregateName: "order",
      aggregateId: props.id!,
      payload: new OrderPlacedEvent(
        props.id!,
        props.referenceId ?? `#${props.id}`,
        props.orderType,
        props.franchiseId,
        (franchise as { name?: string } | null)?.name ?? "",
        props.franchiseeId,
        new Date().toISOString(),
        props.paymentStatus,
        Number(props.subtotalAmount ?? props.totalAmount ?? 0),
        Number(props.gstAmount ?? 0),
        Number(props.totalAmount ?? 0),
        props.isGstInclusive ?? true,
        buildOrderPlacedLines(props.invoicePreview),
      ) as any,
      transaction,
    });
  }

  /**
   * Receipt fact for communications: a real gateway payment was claimed by
   * this order. Emitted ONLY where a payment row is in hand — admin
   * create-on-behalf and admin mark-paid have no payment row, so nothing was
   * received and no receipt is sent.
   */
  private async _publishOrderPaymentReceived(
    props: {
      id?: number | null;
      referenceId?: string | null;
      franchiseId: string;
      franchiseeId: number;
    },
    payment: ClaimedPaymentFields,
    transaction?: Transaction,
  ) {
    const franchise = await this.franchiseReads.findById(props.franchiseId);
    await this.outbox.publish({
      eventName: DomainEvent.ORDER_PAID,
      aggregateName: "order",
      aggregateId: props.id!,
      payload: new OrderPaidEvent(
        props.id!,
        props.referenceId ?? `#${props.id}`,
        props.franchiseId,
        (franchise as { name?: string } | null)?.name ?? "",
        props.franchiseeId,
        payment.id,
        Number(payment.amount ?? 0),
        payment.currency ?? "INR",
        payment.method ?? null,
        payment.bank ?? null,
        payment.wallet ?? null,
        payment.vpa ?? null,
        payment.razorpayPaymentId ?? null,
        payment.paidAt
          ? new Date(payment.paidAt).toISOString()
          : new Date().toISOString(),
      ) as any,
      transaction,
    });
  }

  private async _publishOrderPaid(
    props: {
      id?: number | null;
      franchiseId: string;
      franchiseeId: number;
      lines: Array<{ id?: number | null; inventoryItemId: number; quantity: number }>;
    },
    transaction?: Transaction,
  ) {
    const locationId =
      await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
        props.franchiseId,
      );
    // Persist the resolved allocation location (F29) so delivery decrements
    // the same warehouse the allocation reserves at. Joins the caller's
    // transaction when the creation path supplies one.
    await this.orders.setAllocationLocation(props.id!, locationId, transaction);
    await this.outbox.publish({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
      aggregateName: "order",
      aggregateId: props.id!,
      payload: new OrderManagementOrderPaidEvent(
        props.id!,
        props.franchiseId,
        props.franchiseeId,
        props.lines.map((line) => ({
          orderItemId: line.id!,
          inventoryItemId: line.inventoryItemId,
          orderedQty: line.quantity,
          reservedQty: 0,
          backorderedQty: 0,
        })),
        locationId,
      ) as any,
      transaction,
    });
  }

  private async _applyPaymentRecord(
    paymentRecordId: number,
    franchiseeId: number,
    orderId: number,
    transaction?: Transaction,
  ) {
    // status=Completed in the WHERE: a late client retry must never attach an
    // order to a payment that has since been refunded (or is otherwise not in
    // a completed state) — the pre-check upstream is not atomic with this claim.
    const [updatedRows] = await this.payments.update(
      {
        id: paymentRecordId,
        orderId: null,
        franchiseeId,
        status: PaymentRecordStatus.Completed,
      } as any,
      { orderId } as any,
      transaction ? ({ transaction } as any) : undefined,
    );
    if (updatedRows === 0) {
      throw new ErrorException(
        "CONFLICT",
        "Payment record has already been used for another order",
      );
    }
  }
}
