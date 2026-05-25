import { Injectable } from "@nestjs/common";
import {
  CertificateIssuedEvent,
  IdCardIssuedEvent,
} from "@shared/events/domain-events.classes";
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { OrderAggregate } from "../../domain/entities/order.aggregate";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { DispatchOrderItemRepository } from "../../infrastructure/repositories/dispatch-order-item.repository";
import { ShipmentReadRepository } from "../../infrastructure/repositories/shipment-read.repository";
import { OrderNotFoundError } from "../../order-management.errors";

const BLOCKED_SHIPMENT = new Set(["SHIPPED", "DELIVERED", "CANCELLED"]);

@Injectable()
export class CreateDispatchOrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly dispatchItems: DispatchOrderItemRepository,
    private readonly shipments: ShipmentReadRepository,
  ) {}

  async executeForCertificate(
    event: CertificateIssuedEvent,
    extra: {
      rollNo: string;
      dateOfBirth: string;
      progressionId: number;
      marksObtained: number | null;
    },
  ): Promise<void> {
    let orderId: number;
    if (event.targetOrderId != null) {
      await this.assertTargetOrder(event.targetOrderId, event.franchiseId);
      orderId = event.targetOrderId;
    } else {
      orderId = await this.createDispatchOrderRow(
        event.franchiseId,
        event.franchiseeId,
        OrderType.CERTIFICATE_DISPATCH,
        event.programId,
      );
    }

    await this.dispatchItems.create({
      orderId,
      itemType: "CERTIFICATE",
      studentId: event.studentId,
      studentName: event.studentName,
      rollNo: extra.rollNo,
      dateOfBirth: extra.dateOfBirth,
      programId: event.programId,
      levelId: event.levelId,
      progressionId: extra.progressionId,
      marksObtained: extra.marksObtained,
      franchiseId: event.franchiseId,
    });
  }

  async executeForIdCard(event: IdCardIssuedEvent): Promise<void> {
    let orderId: number;
    if (event.targetOrderId != null) {
      await this.assertTargetOrder(event.targetOrderId, event.franchiseId);
      orderId = event.targetOrderId;
    } else {
      orderId = await this.createDispatchOrderRow(
        event.franchiseId,
        event.franchiseeId,
        OrderType.ID_CARD_DISPATCH,
        event.programId,
      );
    }

    await this.dispatchItems.create({
      orderId,
      itemType: "ID_CARD",
      studentId: event.studentId,
      studentName: event.studentName,
      rollNo: event.rollNo,
      dateOfBirth: event.dateOfBirth,
      programId: event.programId,
      levelId: null,
      progressionId: null,
      marksObtained: null,
      franchiseId: event.franchiseId,
    });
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
        "Target order franchise does not match item",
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
    orderType: OrderType,
    programId: number | null,
  ): Promise<number> {
    const aggregate = OrderAggregate.createDispatch({
      referenceId: `DSP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      franchiseId,
      franchiseeId,
      programId,
      orderType,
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
    if (!id)
      throw new ErrorException("INTERNAL", "Dispatch order create failed");
    return id;
  }
}
