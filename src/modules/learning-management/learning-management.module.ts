import { Module } from "@nestjs/common";
import { LearningBookAdminController } from "./application/controllers/learning-book-admin.controller";
import { LearningFranchiseController } from "./application/controllers/learning-franchise.controller";
import { LearningStudentController } from "./application/controllers/learning-student.controller";
import { LearningCiController } from "./application/controllers/learning-ci.controller";
import { BookMasterService } from "./application/services/book-master.service";
import { StudentBatchService } from "./application/services/student-batch.service";
import { AssignmentService } from "./application/services/assignment.service";
import { ClassSessionService } from "./application/services/class-session.service";
import { LearningBookRepository } from "./infrastructure/repositories/learning-book.repository";
import { LearningBatchRepository } from "./infrastructure/repositories/learning-batch.repository";
import { LearningAssignmentRepository } from "./infrastructure/repositories/learning-assignment.repository";
import { CommunicationsModule } from "../communications/communications.module";

@Module({
  imports: [CommunicationsModule],
  controllers: [
    LearningBookAdminController,
    LearningFranchiseController,
    LearningStudentController,
    LearningCiController,
  ],
  providers: [
    BookMasterService,
    StudentBatchService,
    AssignmentService,
    ClassSessionService,
    LearningBookRepository,
    LearningBatchRepository,
    LearningAssignmentRepository,
  ],
  exports: [BookMasterService, AssignmentService, ClassSessionService],
})
export class LearningManagementModule {}
