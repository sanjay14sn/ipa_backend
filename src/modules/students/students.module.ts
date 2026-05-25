import { Module, forwardRef } from "@nestjs/common";
import { ContractingModule } from "../contracting/contracting.module";
import { StudentRepository } from "./infrastructure/repositories/student.repository";
import { StudentLevelProgressionRepository } from "./infrastructure/repositories/student-level-progression.repository";
import { StudentEnrollmentService } from "./application/services/student-enrollment.service";
import { StudentIdCardService } from "./application/services/student-id-card.service";
import { StudentLevelProgressionService } from "./application/services/student-level-progression.service";
import { StudentLifecycleService } from "./application/services/student-lifecycle.service";
import { StudentLifecycleSchedulerService } from "./application/services/student-lifecycle-scheduler.service";
import { StudentsReadFacade } from "./application/facades/students-read.facade";
import {
  StudentFranchiseeController,
  IdCardFranchiseeController,
} from "./controllers/franchisee-auth.controller";
import {
  StudentAdminController,
  IdCardAdminController,
} from "./controllers/admin-auth.controller";
import { StudentProgressionController } from "./controllers/student-progression.controller";
import { FranchiseRepository } from "../franchise-network/infrastructure/repositories/franchise.repository";
import { CertificateTemplateRepository } from "../certification/infrastructure/repositories/certificate-template.repository";
import { LevelRepository } from "../academic-catalog/infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "../academic-catalog/infrastructure/repositories/stream-transition.repository";
import { ProgramRepository } from "../academic-catalog/infrastructure/repositories/program.repository";

@Module({
  imports: [forwardRef(() => ContractingModule)],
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
    StudentLifecycleService,
    StudentLifecycleSchedulerService,
    StudentsReadFacade,
    FranchiseRepository,
    CertificateTemplateRepository,
    LevelRepository,
    StreamTransitionRepository,
    ProgramRepository,
  ],
  exports: [
    StudentEnrollmentService,
    StudentsReadFacade,
    StudentRepository,
    StudentLevelProgressionService,
    StudentLevelProgressionRepository,
    StudentLifecycleService,
  ],
})
export class StudentsModule {}
