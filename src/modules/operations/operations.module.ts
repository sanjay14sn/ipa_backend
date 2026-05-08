import { Module } from '@nestjs/common';
import { AcademicCatalogModule } from '../academic-catalog/academic-catalog.module';
import { StudentsModule } from '../students/students.module';
import { OperationsReadFacade } from './application/services/operations-read.facade';

// Student and certification HTTP controllers are now owned by their respective modules:
// - src/modules/students/controllers/
// - src/modules/certification/controllers/
// This module retains only the OperationsReadFacade for contracting's schedule-B view.

@Module({
  imports: [
    AcademicCatalogModule,
    StudentsModule,
  ],
  providers: [OperationsReadFacade],
  exports: [OperationsReadFacade],
})
export class OperationsModule {}
