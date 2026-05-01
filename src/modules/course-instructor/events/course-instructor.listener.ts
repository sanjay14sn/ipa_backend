import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { CIService } from '../application/services/ci.service';
import { DomainEvent } from '../../../shared-kernel/events/domain-events.enum';
import { PaymentType } from '../../../shared-kernel/enums/domain.enums';
import {
  CiMaterialsOrderNeededEvent,
  PaymentVerifiedEvent,
} from '../../../shared-kernel/events/domain-events.classes';

@Injectable()
export class CourseInstructorEventListener {
  constructor(
    private readonly ci: CIService,
    private readonly emitter: EventEmitter2,
  ) {}

  @OnEvent(DomainEvent.PAYMENT_VERIFIED, { async: true })
  async handlePaymentVerified(event: PaymentVerifiedEvent) {
    if (event.paymentType !== PaymentType.CI_TRAINING_FEE) return;
    const ids = event.ciTrainingIds ?? [];
    const { instructorId } = await this.ci.onTrainingPaymentVerified(
      event.paymentId,
      ids,
    );
    if (instructorId == null) return;
    const inst = await this.ci.findById(instructorId);
    if (!inst) return;
    await this.emitter.emitAsync(
      DomainEvent.CI_MATERIALS_ORDER_NEEDED,
      new CiMaterialsOrderNeededEvent(
        instructorId,
        inst.franchiseId,
        event.franchiseeId,
      ),
    );
  }
}
