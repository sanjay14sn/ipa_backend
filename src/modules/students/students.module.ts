import { Module } from '@nestjs/common';
import { StudentRepository } from './infrastructure/repositories/student.repository';
import { StudentEnrollmentService } from './application/services/student-enrollment.service';
import { StudentIdCardService } from './application/services/student-id-card.service';
import { StudentsReadFacade } from './application/facades/students-read.facade';
import {
  StudentFranchiseeController,
  IdCardFranchiseeController,
} from './controllers/franchisee-auth.controller';
import {
  StudentAdminController,
  IdCardAdminController,
} from './controllers/admin-auth.controller';

@Module({
  controllers: [
    StudentFranchiseeController,
    IdCardFranchiseeController,
    StudentAdminController,
    IdCardAdminController,
  ],
  providers: [
    StudentRepository,
    StudentEnrollmentService,
    StudentIdCardService,
    StudentsReadFacade,
  ],
  exports: [StudentEnrollmentService, StudentsReadFacade, StudentRepository],
})
export class StudentsModule {}
