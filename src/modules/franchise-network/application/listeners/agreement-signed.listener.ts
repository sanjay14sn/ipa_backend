import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { AgreementSignedEvent } from '@shared/events/domain-events.classes';
import { AgreementType } from '@shared/enums/domain.enums';
import { ProgramRequestService } from '../services/program-request.service';

@Injectable()
export class AgreementSignedListener {
  constructor(
    @Inject(forwardRef(() => ProgramRequestService))
    private readonly programRequests: ProgramRequestService,
  ) {}

  @OnEvent(DomainEvent.AGREEMENT_SIGNED, { async: true })
  async handleAgreementSigned(event: AgreementSignedEvent) {
    if (event.type !== AgreementType.NEW_PROGRAM) return;
    await this.programRequests.markSigned(event.agreementId, event.franchiseeId);
  }
}
