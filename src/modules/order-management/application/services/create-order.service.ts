import { Injectable } from '@nestjs/common';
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
import { Student } from '../../../../contexts/students/infrastructure/persistence/student.model';
import { InventoryLevelTemplate } from '../../../inventory-management/infrastructure/persistence/inventory-level-template.model';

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

    const preview = await this.pricing.previewForStudents(uniqueIds, franchiseId);
    const paymentStatus =
      Number(preview.totalAmount) <= 0
        ? OrderPaymentStatus.FREE
        : OrderPaymentStatus.PENDING;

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
          (templatesByLevelId.get(student.levelId) ?? []).map((template) => ({
            inventoryItemId: template.inventoryItemId,
            quantity: template.defaultQuantity,
            unitPrice: 0,
            totalPrice: 0,
            studentId: student.id,
            instructorId: null,
            reservedQty: 0,
            backorderedQty: 0,
            fulfilledQty: 0,
          })),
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
}
