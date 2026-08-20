import { Module } from "@nestjs/common";
import { StudentRepository } from "./infrastructure/repositories/student.repository";
import { StudentLevelProgressionRepository } from "./infrastructure/repositories/student-level-progression.repository";
import { StudentsReadFacade } from "./application/facades/students-read.facade";
import { STUDENTS_READER } from "./index-contracts";

/**
 * Read-only surface of students. A LEAF: `imports: []`.
 *
 * StudentsReadFacade was already repository-only. franchise-network's dashboard
 * needs exactly one method from it (`getDashboardCounts`) and was importing the
 * whole StudentsModule behind a lazy require to get it.
 */
@Module({
  imports: [],
  providers: [
    StudentRepository,
    StudentLevelProgressionRepository,
    StudentsReadFacade,
    { provide: STUDENTS_READER, useExisting: StudentsReadFacade },
  ],
  exports: [StudentRepository, StudentsReadFacade, STUDENTS_READER],
})
export class StudentsReadModule {}
