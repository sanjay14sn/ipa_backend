import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { ErrorException } from '@shared/errors/error-exception';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { OrderManagementOrderPaidEvent } from '@shared/events/domain-events.classes';
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from '@shared/enums/domain.enums';
import { CreateOrderDto } from '../dto/create-order.dto';
import { OrderPricingService } from './order-pricing.service';
import { OrderAggregate } from '../../domain/entities/order.aggregate';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { OrderRecord } from '../../infrastructure/persistence/order.model';
import { OrderLineRecord } from '../../infrastructure/persistence/order-line.model';
import { Student } from '../../../students/infrastructure/persistence/student.model';
import { InventoryLevelTemplate } from '../../../inventory-management/infrastructure/persistence/inventory-level-template.model';
import { ProgramKit } from '../../../inventory-management/infrastructure/persistence/program-kit.model';
import { FranchiseProgramKit } from '../../../inventory-management/infrastructure/persistence/franchise-program-kit.model';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
import { CITraining } from '@ci-training/infrastructure/persistence/ci-training.model';
import { StudentLevelProgression } from '../../../students/infrastructure/persistence/student-level-progression.model';
import { InventoryCITrainingLevelTemplate } from '../../../inventory-management/infrastructure/persistence/inventory-ci-training-level-template.model';
import { FranchiseePayment } from '../../../billing/infrastructure/persistence/franchisee-payment.model';
import { PaymentRecordStatus } from '@shared/enums/domain.enums';

@Injectable()
export class CreateOrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly pricing: OrderPricingService,
    private readonly outbox: OutboxPublisherService,
  ) {}

  private async getSelectedProgramKits(
    franchiseId: string,
    programIds: number[],
    agreementIdByProgramId: Map<number, number | null>,
  ) {
    const selectedByProgramId = new Map<
      number,
      Array<{
        inventoryItemId: number;
        quantity: number;
      }>
    >();

    if (programIds.length === 0) return selectedByProgramId;

    const programKits = (await ProgramKit.findAll({
      where: { programId: { [Op.in]: programIds }, isActive: true } as any,
      order: [['programId', 'ASC'], ['id', 'ASC']],
    } as any)) as ProgramKit[];
    if (programKits.length === 0) return selectedByProgramId;

    const programKitIds = programKits.map((kit) => kit.id);
    const selectionRows = (await FranchiseProgramKit.findAll({
      where: {
        franchiseId,
        programKitId: { [Op.in]: programKitIds },
      } as any,
      order: [['id', 'ASC']],
    } as any)) as FranchiseProgramKit[];

    const selectionsByProgramKitId = new Map<number, FranchiseProgramKit[]>();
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
      bucket.push({
        inventoryItemId: kit.inventoryItemId,
        quantity,
      });
      selectedByProgramId.set(kit.programId, bucket);
    }

    return selectedByProgramId;
  }

  async execute(dto: CreateOrderDto, franchiseId: string, franchiseeId: number) {
    const uniqueIds = [...new Set(dto.studentIds)];
    const students = (await Student.findAll({
      where: { id: uniqueIds } as any,
      order: [['id', 'ASC']],
    } as any)) as Student[];
    if (students.length !== uniqueIds.length) {
      throw new ErrorException('STUDENT_NOT_FOUND');
    }
    if (students.some((student) => student.franchiseId !== franchiseId)) {
      throw new ErrorException('FORBIDDEN', 'Student not in franchise');
    }

    const templates = (await InventoryLevelTemplate.findAll({
      where: {
        levelId: {
          [Op.in]: [...new Set(students.map((student) => student.levelId))],
        },
      } as any,
      order: [['levelId', 'ASC'], ['inventoryItemId', 'ASC']],
    } as any)) as InventoryLevelTemplate[];
    if (templates.length === 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'No inventory templates configured for the selected students',
      );
    }

    const templatesByLevelId = new Map<number, InventoryLevelTemplate[]>();
    for (const template of templates) {
      const bucket = templatesByLevelId.get(template.levelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.levelId, bucket);
    }
    const missingTemplateStudentIds = students
      .filter((student) => (templatesByLevelId.get(student.levelId) ?? []).length === 0)
      .map((student) => student.id);
    if (missingTemplateStudentIds.length > 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        `No inventory templates configured for student(s): ${missingTemplateStudentIds.join(', ')}`,
      );
    }

    const preview = await this.pricing.previewForStudents(uniqueIds, franchiseId);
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

    // Duplicate-order guard: prevent a student from having two active material orders for the same level
    const activeOrders = (await OrderRecord.findAll({
      where: {
        franchiseId,
        orderType: OrderType.STUDENT_LEVEL_REQUEST,
        status: OrderLifecycleStatus.ACTIVE,
      } as any,
      attributes: ['id'],
      order: [['id', 'ASC']],
    } as any)) as OrderRecord[];

    if (activeOrders.length > 0) {
      const activeOrderIds = activeOrders.map(o => o.id);
      const allInventoryItemIds = [
        ...new Set([
          ...templates.map((t) => t.inventoryItemId),
          ...[...selectedKitsByProgramId.values()].flat().map((k) => k.inventoryItemId),
        ]),
      ];
      const existingLines = (await OrderLineRecord.findAll({
        where: {
          orderId: { [Op.in]: activeOrderIds },
          studentId: { [Op.in]: uniqueIds },
          ...(allInventoryItemIds.length > 0
            ? { inventoryItemId: { [Op.in]: allInventoryItemIds } }
            : {}),
        } as any,
      } as any)) as OrderLineRecord[];

      const conflictingStudentIds = new Set<number>();
      for (const line of existingLines) {
        if (line.studentId == null) continue;
        const student = students.find(s => s.id === line.studentId);
        if (!student) continue;
        const previewStudent = previewByStudentId.get(line.studentId);
        const selectedKitItemIds =
          previewStudent?.isFirstLevel
            ? selectedKitItemIdsByProgramId.get(previewStudent.programId) ?? new Set<number>()
            : new Set<number>();
        const levelTemplates = templatesByLevelId.get(student.levelId) ?? [];
        if (
          levelTemplates.some(t => t.inventoryItemId === line.inventoryItemId) ||
          selectedKitItemIds.has(line.inventoryItemId)
        ) {
          conflictingStudentIds.add(line.studentId);
        }
      }

      if (conflictingStudentIds.size > 0) {
        throw new ErrorException(
          'CONFLICT',
          `Material order already exists for student(s): ${[...conflictingStudentIds].join(', ')}`,
        );
      }
    }
    // Verify captured payment record when caller supplies one
    if (dto.paymentRecordId != null) {
      const payment = (await FranchiseePayment.findOne({
        where: { id: dto.paymentRecordId, franchiseeId } as any,
      } as any)) as FranchiseePayment | null;
      if (!payment) {
        throw new ErrorException('NOT_FOUND', 'Payment record not found');
      }
      if (payment.status !== PaymentRecordStatus.Completed) {
        throw new ErrorException('BAD_REQUEST', 'Payment is not in a completed state');
      }
      const capturedAmount = Number(payment.amount ?? 0);
      const orderAmount = Number(preview.totalAmount ?? 0);
      if (capturedAmount < orderAmount) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Payment amount does not match the order total',
        );
      }
    }

    const paymentStatus =
      dto.paymentRecordId != null
        ? OrderPaymentStatus.PAID
        : Number(preview.totalAmount) <= 0
        ? OrderPaymentStatus.FREE
        : OrderPaymentStatus.PENDING;

    // Build a map of studentId -> per-student total price
    const priceMap = new Map<number, number>(
      preview.students.map((s) => [s.studentId, s.totalPrice]),
    );

    const created = await this.orders.createAggregate(
      OrderAggregate.create({
        referenceId: `ORD-${Date.now()}`,
        franchiseId,
        franchiseeId,
        orderType: OrderType.STUDENT_LEVEL_REQUEST,
        paymentStatus,
        status: OrderLifecycleStatus.ACTIVE,
        allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
        totalAmount: Number(preview.totalAmount ?? 0),
        notes: dto.notes?.trim() || null,
        createdBy: franchiseeId,
        lines: students.flatMap((student) => {
          const previewStudent = previewByStudentId.get(student.id);
          const quantityByInventoryItemId = new Map<number, number>();

          for (const template of templatesByLevelId.get(student.levelId) ?? []) {
            const current = quantityByInventoryItemId.get(template.inventoryItemId) ?? 0;
            quantityByInventoryItemId.set(
              template.inventoryItemId,
              current + Math.max(1, Number(template.defaultQuantity ?? 1)),
            );
          }

          if (previewStudent?.isFirstLevel) {
            for (const kit of selectedKitsByProgramId.get(previewStudent.programId) ?? []) {
              const current = quantityByInventoryItemId.get(kit.inventoryItemId) ?? 0;
              quantityByInventoryItemId.set(
                kit.inventoryItemId,
                current + Math.max(1, Number(kit.quantity ?? 1)),
              );
            }
          }

          const inventoryLines = [...quantityByInventoryItemId.entries()].map(
            ([inventoryItemId, quantity]) => ({
              inventoryItemId,
              quantity,
            }),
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

      // Link payment record to this order
      if (dto.paymentRecordId != null) {
        const [updatedRows] = await FranchiseePayment.update(
          { orderId: props.id } as any,
          { where: { id: dto.paymentRecordId, orderId: null, franchiseeId } as any },
        );
        if (updatedRows === 0) {
          throw new ErrorException('CONFLICT', 'Payment record has already been used for another order');
        }
      }

      await this.outbox.publish({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
        aggregateName: 'order',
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

      // Set materialsOrdered on each student's progression for their current level
      if (students.length > 0) {
        const studentIds = students.map((s) => s.id);
        const levelIds = [...new Set(students.map((s) => s.levelId))];
        await StudentLevelProgression.update(
          { materialsOrdered: true, materialsOrderedAt: new Date() } as any,
          {
            where: {
              studentId: { [Op.in]: studentIds },
              levelId: { [Op.in]: levelIds },
            } as any,
          },
        );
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
    const instructors = (await CourseInstructor.findAll({
      where: { id: uniqueIds } as any,
      order: [['id', 'ASC']],
    } as any)) as CourseInstructor[];

    if (instructors.length !== uniqueIds.length) {
      throw new ErrorException('NOT_FOUND', 'One or more instructors not found');
    }
    if (instructors.some((ci) => ci.franchiseId !== franchiseId)) {
      throw new ErrorException('FORBIDDEN', 'Instructor not in franchise');
    }

    const activeTrainings = (await CITraining.findAll({
      where: {
        instructorId: uniqueIds,
        isActive: true,
        isCompleted: false,
      } as any,
      order: [['instructorId', 'ASC']],
    } as any)) as CITraining[];

    if (activeTrainings.length === 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'None of the selected instructors have an active training level',
      );
    }

    const eligibleTrainings = activeTrainings.filter((t) => !t.materialsOrdered);
    if (eligibleTrainings.length === 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Materials have already been ordered for all selected instructors at their current training level',
      );
    }

    const activeLevelIds = [...new Set(eligibleTrainings.map((t) => t.trainingLevelId))];
    const templates = (await InventoryCITrainingLevelTemplate.findAll({
      where: { ciTrainingLevelId: activeLevelIds } as any,
      order: [['ciTrainingLevelId', 'ASC'], ['inventoryItemId', 'ASC']],
    } as any)) as InventoryCITrainingLevelTemplate[];

    if (templates.length === 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'No inventory templates configured for the selected instructors',
      );
    }

    const templatesByLevelId = new Map<number, InventoryCITrainingLevelTemplate[]>();
    for (const template of templates) {
      const bucket = templatesByLevelId.get(template.ciTrainingLevelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.ciTrainingLevelId, bucket);
    }

    const activeByInstructor = new Map<number, CITraining>();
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

    const created = await this.orders.createAggregate(
      OrderAggregate.create({
        referenceId: `ORD-${Date.now()}`,
        franchiseId,
        franchiseeId,
        orderType: OrderType.CI_TRAINING,
        paymentStatus: OrderPaymentStatus.FREE,
        status: OrderLifecycleStatus.ACTIVE,
        allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
        totalAmount: 0,
        notes: dto.notes?.trim() || null,
        createdBy: franchiseeId,
        lines,
      }),
    );

    if (created) {
      const props = created.toProps();
      await this.outbox.publish({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
        aggregateName: 'order',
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

      await CITraining.update(
        { materialsOrdered: true } as any,
        { where: { id: eligibleTrainings.map((t) => t.id) } as any },
      );
    }

    return created;
  }

  async executeCustom(
    dto: { studentIds: number[]; customItems: Array<{ studentId: number; inventoryItemId: number; quantity: number }>; notes?: string },
    franchiseId: string,
    franchiseeId: number,
  ) {
    const uniqueStudentIds = [...new Set(dto.studentIds)];
    const students = (await Student.findAll({
      where: { id: uniqueStudentIds } as any,
      order: [['id', 'ASC']],
    } as any)) as Student[];

    if (students.length !== uniqueStudentIds.length) {
      throw new ErrorException('STUDENT_NOT_FOUND');
    }
    if (students.some(s => s.franchiseId !== franchiseId)) {
      throw new ErrorException('FORBIDDEN', 'Student not in franchise');
    }

    const preview = await this.pricing.previewCustomOrder(
      { studentIds: uniqueStudentIds, customItems: dto.customItems },
      franchiseId,
    );

    const paymentStatus =
      Number(preview.totalAmount) <= 0
        ? OrderPaymentStatus.FREE
        : OrderPaymentStatus.PENDING;

    const created = await this.orders.createAggregate(
      OrderAggregate.create({
        referenceId: `ORD-${Date.now()}`,
        franchiseId,
        franchiseeId,
        orderType: OrderType.STUDENT_CUSTOM_ORDER,
        paymentStatus,
        status: OrderLifecycleStatus.ACTIVE,
        allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
        totalAmount: Number(preview.totalAmount ?? 0),
        notes: dto.notes?.trim() || null,
        createdBy: franchiseeId,
        lines: preview.lines.map(line => ({
          inventoryItemId: line.inventoryItemId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          totalPrice: line.totalPrice,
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
        aggregateName: 'order',
        aggregateId: props.id!,
        payload: new OrderManagementOrderPaidEvent(
          props.id!,
          props.franchiseId,
          props.franchiseeId,
          props.lines.map(line => ({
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
