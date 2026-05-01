import { Injectable } from '@nestjs/common';
import { AgreementsService } from './agreements.service';

@Injectable()
export class ContractingReadFacade {
  constructor(private readonly agreements: AgreementsService) {}

  isCourseInstructorCurrentlyValid(instructorId: number, asOf?: Date) {
    return this.agreements.isCourseInstructorCurrentlyValid(instructorId, asOf);
  }

  getLatestCiAgreementForInstructor(instructorId: number) {
    return this.agreements.getLatestCiAgreementForInstructor(instructorId);
  }
}

