import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { OrderManagementOrderCancelledEvent } from "@shared/events/domain-events.classes";
import { ClearStudentMaterialsOnCancelService } from "../services/clear-student-materials-on-cancel.service";

@Injectable()
export class OrderCancelledStudentMaterialsListener {
  constructor(private readonly service: ClearStudentMaterialsOnCancelService) {}

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED, { async: true, suppressErrors: false })
  async handle(event: OrderManagementOrderCancelledEvent): Promise<void> {
    await this.service.execute(event);
  }
}
