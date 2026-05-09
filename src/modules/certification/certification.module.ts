import { Module } from '@nestjs/common';
import { CITrainingModule } from '../ci-training/ci-training.module';
import { StudentsModule } from '../students/students.module';
import { PartnerIdentityModule } from '../partner-identity/partner-identity.module';
import { AcademicCatalogModule } from '../academic-catalog/academic-catalog.module';
import { CertificateRepository } from './infrastructure/repositories/certificate.repository';
import { CertificateTemplateRepository } from './infrastructure/repositories/certificate-template.repository';
import { CertificateIssuanceService } from './application/services/certificate-issuance.service';
import { CertificateTemplateService } from './application/services/certificate-template.service';
import { CertificationFranchiseeController } from './controllers/franchisee-auth.controller';
import { CertificationAdminController } from './controllers/admin-auth.controller';

@Module({
  imports: [StudentsModule, CITrainingModule, PartnerIdentityModule, AcademicCatalogModule],
  controllers: [CertificationFranchiseeController, CertificationAdminController],
  providers: [
    CertificateRepository,
    CertificateTemplateRepository,
    CertificateIssuanceService,
    CertificateTemplateService,
  ],
  exports: [CertificateIssuanceService],
})
export class CertificationModule {}
