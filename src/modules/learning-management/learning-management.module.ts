import { Module } from "@nestjs/common";
import { LearningBookAdminController } from "./application/controllers/learning-book-admin.controller";
import { LearningFranchiseController } from "./application/controllers/learning-franchise.controller";
import { LearningStudentController } from "./application/controllers/learning-student.controller";
import { BookMasterService } from "./application/services/book-master.service";
import { StudentBatchService } from "./application/services/student-batch.service";
import { AssignmentService } from "./application/services/assignment.service";
import { LearningBookRepository } from "./infrastructure/repositories/learning-book.repository";
import { LearningBatchRepository } from "./infrastructure/repositories/learning-batch.repository";
import { LearningAssignmentRepository } from "./infrastructure/repositories/learning-assignment.repository";

@Module({
  controllers: [LearningBookAdminController, LearningFranchiseController, LearningStudentController],
  providers: [
    BookMasterService,
    StudentBatchService,
    AssignmentService,
    LearningBookRepository,
    LearningBatchRepository,
    LearningAssignmentRepository,
  ],
  exports: [BookMasterService, AssignmentService],
})
export class LearningManagementModule {}
