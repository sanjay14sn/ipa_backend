import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ErrorException } from "@shared/errors/error-exception";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { OrderManagementOrderPaidEvent } from "@shared/events/domain-events.classes";
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
  PaymentRecordStatus,
} from "@shared/enums/domain.enums";
import { CreateOrderDto } from "../dto/create-order.dto";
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
import { InventoryCITrainingLevelTemplateRepository } from "@inventory-management/infrastructure/repositories/inventory-ci-training-level-template.repository";
import { FranchiseePaymentRepository } from "@billing/infrastructure/repositories/franchisee-payment.repository";
import { CourseInstructorRepository } from "@course-instructor/infrastructure/repositories/course-instructor.repository";
import { CITrainingRepository } from "@ci-training/infrastructure/repositories/ci-training.repository";
import { StreamRepository } from "@academic-catalog/infrastructure/repositories/stream.repository";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { FranchiseNetworkService } from "@franchise-network/application/services/franchise-network.service";
import { studentIdsFromInvoicePreview } from "../utils/invoice-preview-participants";

/** Pick the most-common programId (MODE) from a list, deterministic tiebreak on lowest id. */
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
    private readonly ciInstructors: CourseInstructorRepository,
    private readonly ciTrainings: CITrainingRepository,
    private readonly ciLevelTemplates: InventoryCITrainingLevelTemplateRepository,
    private readonly streams: StreamRepository,
    private readonly levels: LevelRepository,
    private readonly franchiseNetwork: FranchiseNetworkService,
  ) {}

  private async getSelectedProgramKits(
    franchiseId: string,
    programIds: number[],
    agreementIdByProgramId: Map<number, number | null>,
  ) {
    const selectedByProgramId = new Map<
      number,
      Array<{ inventoryItemId: number; quantity: number }>
    >();

    if (programIds.length === 0) return selectedByProgramId;

    const programKits =
      await this.programKits.findByProgramIdsActive(programIds);
    if (programKits.length === 0) return selectedByProgramId;

    const programKitIds = programKits.map((kit) => kit.id);
    const selectionRows =
      await this.franchiseProgramKits.findByFranchiseAndProgramKitIds(
        franchiseId,
        programKitIds,
      );

    const selectionsByProgramKitId = new Map<number, any[]>();
    for (const row of selectionRows) {
      const bucket = selectionsByProgramKitId.get(row.programKitId) ?? [];
      bucket.push(row);
      selectionsByProgramKitId.set(row.programKitId, bucket);
    }

    for (const kit of programKits) {
      const candidates = selectionsByProgramKitId.get(kit.id) ?? [];
      const agreementId = agreementIdByProgramId.get(kit.programId) ?? null;
      const selected =
        candidates.find((row) => row.agreementId === agreementId) ??
        candidates.find((row) => row.agreementId == null);
      if (!selected) continue;

      const quantity = Math.max(
        1,
        Number(selected.quantity ?? kit.defaultQuantity ?? 1),
      );
      const bucket = selectedByProgramId.get(kit.programId) ?? [];
      bucket.push({ inventoryItemId: kit.inventoryItemId, quantity });
      selectedByProgramId.set(kit.programId, bucket);
    }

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
      const capturedAmount = Number(payment.amount ?? 0);
      const orderAmount = Number(preview.totalAmount ?? 0);
      if (capturedAmount < orderAmount) {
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
        const [updatedRows] = await this.payments.update(
          { id: dto.paymentRecordId, orderId: null, franchiseeId } as any,
          { orderId: props.id } as any,
        );
        if (updatedRows === 0) {
          throw new ErrorException(
            "CONFLICT",
            "Payment record has already been used for another order",
          );
        }
      }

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
        ) as any,
      });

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
    const uniqueIds = [...new Set(dto.instructorIds)];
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
          studentId: null,
          instructorId: id,
          reservedQty: 0,
          backorderedQty: 0,
          fulfilledQty: 0,
        }),
      );
    });

    const programId = pickDominantProgramId(
      instructors.map((ci) => ci.programId),
    );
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
        ) as any,
      });

      await this.ciTrainings.markMaterialsOrdered(
        eligibleTrainings.map((t) => t.id),
      );
    }

    return created;
  }

  async executeUnified(
    dto: CreateOrderDto,
    franchiseId: string,
    franchiseeId: number,
  ) {
    const hasStudents = (dto.studentIds?.length ?? 0) > 0;
    const hasCIs = (dto.instructorIds?.length ?? 0) > 0;
    const hasKits = (dto.startingKitItems?.length ?? 0) > 0;
    const hasCustom = (dto.customItems?.length ?? 0) > 0;

    if (!hasStudents && !hasCIs && !hasKits && !hasCustom) {
      throw new ErrorException("BAD_REQUEST", "Nothing to order");
    }

    const preview = await this.pricing.previewUnified(
      {
        studentIds: dto.studentIds,
        instructorIds: dto.instructorIds,
        startingKitItems: dto.startingKitItems,
        customItems: dto.customItems,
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

    // Student program dominates; fall back to CI then kit when there are no students.
    const programId =
      pickDominantProgramId(studentProgramIds) ??
      pickDominantProgramId(ciProgramIds) ??
      pickDominantProgramId(kitProgramIds);

    const allLines = [...studentLines, ...ciLines, ...kitLines, ...customLines];
    const persistedLines = clubOrderLinesForUnifiedPersistence(allLines);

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
      if (Number(payment.amount ?? 0) < totalAmount) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Payment amount does not match the order total",
        );
      }
    }

    const paymentStatus =
      dto.paymentRecordId != null
        ? OrderPaymentStatus.PAID
        : totalAmount <= 0
          ? OrderPaymentStatus.FREE
          : OrderPaymentStatus.PENDING;

    const orderType = hasStudents
      ? OrderType.STUDENT_LEVEL_REQUEST
      : hasCIs && !hasKits && !hasCustom
        ? OrderType.CI_TRAINING
        : hasCustom && !hasKits
          ? OrderType.STUDENT_CUSTOM_ORDER
          : OrderType.STUDENT_LEVEL_REQUEST;

    const invoicePreviewSnapshot = JSON.parse(
      JSON.stringify(preview),
    ) as Record<string, unknown>;

    const created = await this.orders.createAggregate(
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
        createdBy: franchiseeId,
        lines: persistedLines,
      }),
    );

    if (
      (paymentStatus === OrderPaymentStatus.FREE ||
        paymentStatus === OrderPaymentStatus.PAID) &&
      created
    ) {
      const props = created.toProps();

      if (dto.paymentRecordId != null) {
        const [updatedRows] = await this.payments.update(
          { id: dto.paymentRecordId, orderId: null, franchiseeId } as any,
          { orderId: props.id } as any,
        );
        if (updatedRows === 0) {
          throw new ErrorException(
            "CONFLICT",
            "Payment record has already been used for another order",
          );
        }
      }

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
        ) as any,
      });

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

    return created;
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
        ...kitItems.map((k) => ({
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

    // Per-row t-shirt selection becomes an extra order line so the t-shirt is fulfilled at checkout.
    for (const row of items) {
      if (row.tshirtItemId == null) continue;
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

    if (paymentStatus === OrderPaymentStatus.FREE && created) {
      const props = created.toProps();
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
        ) as any,
      });
    }

    return created;
  }
}
