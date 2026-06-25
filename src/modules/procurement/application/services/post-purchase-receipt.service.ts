import { Inject, Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ProcurementPurchaseReceiptPostedEvent } from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { TransactionService } from "@infra/database/transaction.service";
import { PostPurchaseReceiptDto } from "../dto/post-purchase-receipt.dto";
import {
  PurchaseOrderNotFoundError,
  SupplierNotFoundError,
} from "../../procurement.errors";
import {
  IPurchaseOrderRepository,
  PURCHASE_ORDER_REPOSITORY,
} from "../../domain/interfaces/i-purchase-order.repository";
import {
  ISupplierRepository,
  SUPPLIER_REPOSITORY,
} from "../../domain/interfaces/i-supplier.repository";

@Injectable()
export class PostPurchaseReceiptService {
  constructor(
    @Inject(PURCHASE_ORDER_REPOSITORY)
    private readonly orders: IPurchaseOrderRepository,
    @Inject(SUPPLIER_REPOSITORY)
    private readonly suppliers: ISupplierRepository,
    private readonly transactions: TransactionService,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(
    purchaseOrderId: number,
    receivedBy: number,
    dto: PostPurchaseReceiptDto,
  ) {
    const order = await this.orders.findById(purchaseOrderId);
    if (!order) throw new PurchaseOrderNotFoundError();
    const supplier = await this.suppliers.findById(order.toProps().supplierId);
    if (!supplier) {
      throw new SupplierNotFoundError();
    }

    const { updatedOrder, receipt } = order.postReceipt(receivedBy, dto.lines);
    const receiptTimestamp = new Date();
    const updatedSupplier = supplier.applyReceiptFacts(
      dto.lines.map((line) => ({
        inventoryItemId: line.inventoryItemId,
        unitCost: line.unitCost,
      })),
      receiptTimestamp,
    );

    const savedReceipt = await this.transactions.run(async (transaction) => {
      const createdReceipt = await this.orders.createReceipt(receipt, {
        transaction,
      });
      await this.orders.update(updatedOrder, { transaction });
      await this.suppliers.update(updatedSupplier, { transaction });
      return createdReceipt;
    });

    const event = new ProcurementPurchaseReceiptPostedEvent(
      purchaseOrderId,
      savedReceipt.toProps().id!,
      order.toProps().supplierId,
      receivedBy,
      dto.lines,
      order.toProps().locationId ?? 1,
    );

    await this.outbox.publish({
      eventName: DomainEvent.PROCUREMENT_PURCHASE_RECEIPT_POSTED,
      aggregateName: "purchase-order",
      aggregateId: purchaseOrderId,
      payload: event as any,
    });

    return { receiptId: savedReceipt.toProps().id, purchaseOrderId };
  }
}
