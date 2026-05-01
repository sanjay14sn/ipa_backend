import { Module } from '@nestjs/common';
import { CiTrainingCurriculumModule } from '../ci-training-curriculum/ci-training-curriculum.module';
import { CourseInstructorRepository } from './infrastructure/repositories/course-instructor.repository';
import { CITrainingRepository } from './infrastructure/repositories/ci-training.repository';
import { CITrainingFeeRepository } from './infrastructure/repositories/ci-training-fee.repository';
import { CILevelGraduationRepository } from './infrastructure/repositories/ci-level-graduation.repository';
import { CIService } from './application/services/ci.service';
import { CourseInstructorEventListener } from './events/course-instructor.listener';
import { AcademicCatalogModule } from '@/modules/academic-catalog/academic-catalog.module';

@Module({
  imports: [CiTrainingCurriculumModule, AcademicCatalogModule],
  controllers: [],
  providers: [
    CourseInstructorRepository,
    CITrainingRepository,
    CITrainingFeeRepository,
    CILevelGraduationRepository,
    CIService,
    CourseInstructorEventListener,
  ],
  exports: [CIService],
})
export class CourseInstructorModule {}
