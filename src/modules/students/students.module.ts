import { Module } from '@nestjs/common';
import { StudentRepository } from './infrastructure/repositories/student.repository';
import { StudentLevelProgressionRepository } from './infrastructure/repositories/student-level-progression.repository';
import { StudentEnrollmentService } from './application/services/student-enrollment.service';
import { StudentIdCardService } from './application/services/student-id-card.service';
import { StudentLevelProgressionService } from './application/services/student-level-progression.service';
import { StudentsReadFacade } from './application/facades/students-read.facade';
import {
  StudentFranchiseeController,
  IdCardFranchiseeController,
} from './controllers/franchisee-auth.controller';
import {
  StudentAdminController,
  IdCardAdminController,
} from './controllers/admin-auth.controller';
import { StudentProgressionController } from './controllers/student-progression.controller';

@Module({
  controllers: [
    StudentFranchiseeController,
    IdCardFranchiseeController,
    StudentAdminController,
    IdCardAdminController,
    StudentProgressionController,
  ],
  providers: [
    StudentRepository,
    StudentLevelProgressionRepository,
    StudentEnrollmentService,
    StudentIdCardService,
    StudentLevelProgressionService,
    StudentsReadFacade,
  ],
  exports: [
    StudentEnrollmentService,
    StudentsReadFacade,
    StudentRepository,
    StudentLevelProgressionService,
    StudentLevelProgressionRepository,
  ],
})
export class StudentsModule {}
