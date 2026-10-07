import { Module } from "@nestjs/common";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { FranchiseNetworkReadModule } from "@franchise-network/franchise-network-read.module";
import { PartnerIdentityReadModule } from "@partner-identity/partner-identity-read.module";
import { AcademicCatalogReadModule } from "@academic-catalog/academic-catalog-read.module";
import { ContractingModule } from "../contracting/contracting.module";
import { BulkImportModule } from "../bulk-import/bulk-import.module";
import { StudentRepository } from "./infrastructure/repositories/student.repository";
import { StudentFeeConfigurationRepository } from "./infrastructure/repositories/student-fee-configuration.repository";
import { StudentFeePaymentRepository } from "./infrastructure/repositories/student-fee-payment.repository";
import { StudentLevelProgressionRepository } from "./infrastructure/repositories/student-level-progression.repository";
import { StudentLevelCertificateRepository } from "./infrastructure/repositories/student-level-certificate.repository";
import { StudentEnrollmentService } from "./application/services/student-enrollment.service";
import { StudentDeletionService } from "./application/services/student-deletion.service";
import { StudentPhotoService } from "./application/services/student-photo.service";
import { ProfilePhotoStorageService } from "@infra/uploads/profile-photo-storage.service";
import { StudentIdCardService } from "./application/services/student-id-card.service";
import { StudentLevelProgressionService } from "./application/services/student-level-progression.service";
import { StudentLifecycleService } from "./application/services/student-lifecycle.service";
import { StudentLifecycleSchedulerService } from "./application/services/student-lifecycle-scheduler.service";
import { StudentFeeConfigurationService } from "./application/services/student-fee-configuration.service";
import { StudentBulkImportService } from "./application/services/student-bulk-import.service";
import { StudentsReadFacade } from "./application/facades/students-read.facade";
import { StudentsEventEmitter } from "./events/students.emitter";
import {
  StudentFranchiseeController,
  IdCardFranchiseeController,
} from "./controllers/franchisee-auth.controller";
import {
  StudentAdminController,
  IdCardAdminController,
} from "./controllers/admin-auth.controller";
import { StudentBulkImportAdminController } from "./controllers/student-bulk-import-admin.controller";
import { StudentProgressionController } from "./controllers/student-progression.controller";
import { StudentPublicController } from "./controllers/public.controller";
import { FranchiseRepository } from "../franchise-network/infrastructure/repositories/franchise.repository";
import { CertificateTemplateRepository } from "../certification/infrastructure/repositories/certificate-template.repository";
import { CertificateTemplateLevelRepository } from "../certification/infrastructure/repositories/certificate-template-level.repository";
import { CertificatePdfRendererService } from "../certification/application/services/certificate-pdf-renderer.service";
import { LevelRepository } from "../academic-catalog/infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "../academic-catalog/infrastructure/repositories/stream-transition.repository";
import { StreamRepository } from "../academic-catalog/infrastructure/repositories/stream.repository";

@Module({
  imports: [
    /** Leaf: CONTRACTING_READER, no module edge. */
    ContractingReadModule,
    // Leaf since bulk-import stopped importing sibling modules for useExisting.
    BulkImportModule,
    /** Leaf read module — catalog reads without a module edge. */
    AcademicCatalogReadModule,
    /** Leaf: FranchiseeRepository only — no command dependency. */
    PartnerIdentityReadModule,
    /** Leaf: FRANCHISE_READER, for staff-admin franchise scoping. */
    FranchiseNetworkReadModule,
  ],
  controllers: [
    StudentFranchiseeController,
    IdCardFranchiseeController,
    StudentAdminController,
    IdCardAdminController,
    StudentProgressionController,
    StudentBulkImportAdminController,
    StudentPublicController,
  ],
  providers: [
    StudentRepository,
    StudentFeeConfigurationRepository,
    StudentFeePaymentRepository,
    StudentLevelProgressionRepository,
    StudentLevelCertificateRepository,
    StudentEnrollmentService,
    StudentDeletionService,
    StudentPhotoService,
    ProfilePhotoStorageService,
    StudentIdCardService,
    StudentLevelProgressionService,
    StudentLifecycleService,
    StudentLifecycleSchedulerService,
    StudentFeeConfigurationService,
    StudentBulkImportService,
    StudentsReadFacade,
    StudentsEventEmitter,
    FranchiseRepository,
    CertificateTemplateRepository,
    CertificateTemplateLevelRepository,
    CertificatePdfRendererService,
    LevelRepository,
    StreamTransitionRepository,
    StreamRepository,
  ],
  exports: [
    StudentEnrollmentService,
    StudentsReadFacade,
    StudentRepository,
    StudentLevelProgressionService,
    StudentLevelProgressionRepository,
    StudentLevelCertificateRepository,
    StudentLifecycleService,
  ],
})
export class StudentsModule {}
