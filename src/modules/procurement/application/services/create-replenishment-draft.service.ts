import { Inject, Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementStockBelowReorderPointDetectedEvent,
  ProcurementReplenishmentDraftCreatedEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { PurchaseOrderStatus } from "@shared/enums/domain.enums";
import { PurchaseOrderAggregate } from "../../domain/entities/purchase-order.aggregate";
import {
  IInventoryReplenishmentReadFacade,
  INVENTORY_REPLENISHMENT_READ_FACADE,
} from "../../domain/interfaces/i-inventory-replenishment-read-facade";
import {
  IPurchaseOrderRepository,
  PURCHASE_ORDER_REPOSITORY,
} from "../../domain/interfaces/i-purchase-order.repository";
import { ProcurementReadRepository } from "../../infrastructure/repositories/procurement-read.repository";

@Injectable()
export class CreateReplenishmentDraftService {
  constructor(
    @Inject(PURCHASE_ORDER_REPOSITORY)
    private readonly orders: IPurchaseOrderRepository,
    @Inject(INVENTORY_REPLENISHMENT_READ_FACADE)
    private readonly inventory: IInventoryReplenishmentReadFacade,
    private readonly reads: ProcurementReadRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(event: InventoryManagementStockBelowReorderPointDetectedEvent) {
    const inputs = await this.inventory.getReplenishmentInputs(
      event.inventoryItemId,
    );
    if (!inputs) {
      return null;
    }

    const preferredTerm = await this.reads.findPreferredSupplierTerm(
      event.inventoryItemId,
    );
    const supplierId = preferredTerm?.supplierId;
    if (!supplierId || supplierId <= 0) {
      return null;
    }
    const supplierName = preferredTerm?.supplierName ?? "Unassigned Supplier";
    const existingDraft = await this.orders.findOpenDraftBySupplierAndSignal(
      supplierId,
      event.inventoryItemId,
    );
    if (existingDraft) {
      return new ProcurementReplenishmentDraftCreatedEvent(
        existingDraft.toProps().id!,
        supplierId,
        supplierName,
      );
    }

    const orderedQty = this.roundToOrderQuantity(
      Math.max(inputs.suggestedOrderQty, preferredTerm?.moq ?? 0, 1),
      preferredTerm?.casePack ?? 0,
    );
    const unitCost = preferredTerm?.currentUnitCost ?? 0;
    const leadTimeDays = preferredTerm?.leadTimeDays ?? 0;
    const draft = await this.orders.create(
      PurchaseOrderAggregate.create({
        supplierId,
        referenceNo: `AUTO-${event.inventoryItemId}-${Date.now()}`,
        status: PurchaseOrderStatus.DRAFT,
        totalCost: orderedQty * unitCost,
        expectedDeliveryAt: this.calculateExpectedDeliveryDate(leadTimeDays),
        notes: `Auto-created from low-stock signal for ${inputs.itemName} (${inputs.sku})`,
        createdBy: null,
        locationId: 1,
        lines: [
          {
            inventoryItemId: event.inventoryItemId,
            orderedQty,
            receivedQty: 0,
            unitCost,
          },
        ],
      }),
    );

    const payload = new ProcurementReplenishmentDraftCreatedEvent(
      draft.toProps().id!,
      supplierId,
      supplierName,
    );

    await this.outbox.publish({
      eventName: DomainEvent.PROCUREMENT_REPLENISHMENT_DRAFT_CREATED,
      aggregateName: "purchase-order",
      aggregateId: draft.toProps().id!,
      payload: payload as any,
    });

    return payload;
  }

  private roundToOrderQuantity(qty: number, casePack: number) {
    if (casePack <= 1) {
      return Math.max(1, Math.ceil(qty));
    }

    return Math.max(casePack, Math.ceil(qty / casePack) * casePack);
  }

  private calculateExpectedDeliveryDate(leadTimeDays: number) {
    if (leadTimeDays <= 0) {
      return null;
    }

    const date = new Date();
    date.setDate(date.getDate() + leadTimeDays);
    return date.toISOString().slice(0, 10);
  }
}
