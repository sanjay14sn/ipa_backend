import { Module, forwardRef } from '@nestjs/common';
import { AcademicCatalogModule } from '../academic-catalog/academic-catalog.module';
import { StudentsModule } from '../../contexts/students/students.module';
import { CertificationModule } from '../../contexts/certification/certification.module';
import { OperationsReadFacade } from './application/services/operations-read.facade';
import {
  StudentAdminController,
  StudentFranchiseeController,
} from './api/controllers/student.controller';
import {
  CertificationAdminController,
  CertificationFranchiseeController,
} from './api/controllers/certification.controller';

@Module({
  imports: [
    AcademicCatalogModule,
    StudentsModule,
    forwardRef(() => CertificationModule),
  ],
  controllers: [
    StudentFranchiseeController,
    StudentAdminController,
    CertificationAdminController,
    CertificationFranchiseeController,
  ],
  providers: [OperationsReadFacade],
  exports: [OperationsReadFacade],
})
export class OperationsModule {}

