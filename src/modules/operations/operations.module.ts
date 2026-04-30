import { Module } from '@nestjs/common';
import { AcademicCatalogModule } from '../academic-catalog/academic-catalog.module';
import { StudentsModule } from '../../contexts/students/students.module';
import { CourseInstructorModule } from '../../contexts/course-instructor/course-instructor.module';
import { CertificationModule } from '../../contexts/certification/certification.module';
import { CiTrainingCurriculumModule } from '../../contexts/ci-training-curriculum/ci-training-curriculum.module';
import { OperationsReadFacade } from './application/services/operations-read.facade';
import {
  StudentAdminController,
  StudentFranchiseeController,
} from './api/controllers/student.controller';
import {
  CiAdminController,
  CiFranchiseeController,
} from './api/controllers/course-instructor.controller';
import {
  CertificationAdminController,
  CertificationFranchiseeController,
} from './api/controllers/certification.controller';
import { TrainingCurriculumController } from './api/controllers/training-curriculum.controller';

@Module({
  imports: [
    AcademicCatalogModule,
    StudentsModule,
    CourseInstructorModule,
    CertificationModule,
    CiTrainingCurriculumModule,
  ],
  controllers: [
    StudentFranchiseeController,
    StudentAdminController,
    CiFranchiseeController,
    CiAdminController,
    CertificationAdminController,
    CertificationFranchiseeController,
    TrainingCurriculumController,
  ],
  providers: [OperationsReadFacade],
  exports: [OperationsReadFacade],
})
export class OperationsModule {}

