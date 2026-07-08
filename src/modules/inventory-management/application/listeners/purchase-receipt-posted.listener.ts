import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ProcurementPurchaseReceiptPostedEvent } from "@shared/events/domain-events.classes";
import { ApplyProcurementReceiptService } from "../services/apply-procurement-receipt.service";

@Injectable()
export class PurchaseReceiptPostedListener {
  constructor(private readonly applyReceipt: ApplyProcurementReceiptService) {}

  @OnEvent(DomainEvent.PROCUREMENT_PURCHASE_RECEIPT_POSTED, { async: true, suppressErrors: false })
  async handle(event: ProcurementPurchaseReceiptPostedEvent) {
    await this.applyReceipt.execute(event);
  }
}
