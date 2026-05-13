import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { CertificateIssuedEvent } from '@shared/events/domain-events.classes';
import { StudentRepository } from '@students/infrastructure/repositories/student.repository';
import { CreateDispatchOrderService } from '../services/create-dispatch-order.service';

@Injectable()
export class CertificateDispatchListener {
  private readonly log = new Logger(CertificateDispatchListener.name);

  constructor(
    private readonly createDispatch: CreateDispatchOrderService,
    private readonly students: StudentRepository,
  ) {}

  @OnEvent(DomainEvent.CERTIFICATION_CERTIFICATE_ISSUED, { async: true })
  async handle(event: CertificateIssuedEvent): Promise<void> {
    try {
      const row = await this.students.findById(event.studentId);
      if (!row) {
        this.log.warn(`Student ${event.studentId} missing — skip certificate dispatch`);
        return;
      }
      const plain = row.get({ plain: true }) as {
        rollNo: string;
        dateOfBirth: string;
      };
      await this.createDispatch.executeForCertificate(event, {
        rollNo: plain.rollNo,
        dateOfBirth: plain.dateOfBirth,
        progressionId: event.certificateId,
        marksObtained: event.marksObtained ?? null,
      });
    } catch (e) {
      this.log.error(`Certificate dispatch failed for cert ${event.certificateId}: ${e}`);
    }
  }
}
