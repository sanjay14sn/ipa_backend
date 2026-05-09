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
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
import { CITraining } from '@ci-training/infrastructure/persistence/ci-training.model';
import { InventoryCITrainingLevelTemplate } from '../../../inventory-management/infrastructure/persistence/inventory-ci-training-level-template.model';

@Injectable()
export class CreateOrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly pricing: OrderPricingService,
    private readonly outbox: OutboxPublisherService,
  ) {}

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
        levelId: [...new Set(students.map((student) => student.levelId))],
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
      const allInventoryItemIds = templates.map(t => t.inventoryItemId);
      const existingLines = (await OrderLineRecord.findAll({
        where: {
          orderId: { [Op.in]: activeOrderIds },
          studentId: { [Op.in]: uniqueIds },
          inventoryItemId: { [Op.in]: allInventoryItemIds },
        } as any,
      } as any)) as OrderLineRecord[];

      const conflictingStudentIds = new Set<number>();
      for (const line of existingLines) {
        if (line.studentId == null) continue;
        const student = students.find(s => s.id === line.studentId);
        if (!student) continue;
        const levelTemplates = templatesByLevelId.get(student.levelId) ?? [];
        if (levelTemplates.some(t => t.inventoryItemId === line.inventoryItemId)) {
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

    const preview = await this.pricing.previewForStudents(uniqueIds, franchiseId);
    const paymentStatus =
      Number(preview.totalAmount) <= 0
        ? OrderPaymentStatus.FREE
        : OrderPaymentStatus.PENDING;

    // Build a map of studentId -> per-student total price
    const priceMap = new Map<number, number>(
      preview.students.map((s) => [s.studentId, s.totalPrice]),
    );
    // Track which students have already had their first line priced
    const priced = new Set<number>();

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
        lines: students.flatMap((student) =>
          (templatesByLevelId.get(student.levelId) ?? []).map((template) => {
            let unitPrice = 0;
            let totalPrice = 0;
            if (!priced.has(student.id)) {
              unitPrice = priceMap.get(student.id) ?? 0;
              totalPrice = unitPrice;
              priced.add(student.id);
            }
            return {
              inventoryItemId: template.inventoryItemId,
              quantity: template.defaultQuantity,
              unitPrice,
              totalPrice,
              studentId: student.id,
              instructorId: null,
              reservedQty: 0,
              backorderedQty: 0,
              fulfilledQty: 0,
            };
          }),
        ),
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
