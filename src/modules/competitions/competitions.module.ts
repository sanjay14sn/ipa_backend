import { Module } from "@nestjs/common";
import { CompetitionsController } from "./application/controllers/competitions.controller";
import { PracticePaperPricingController } from "./application/controllers/practice-paper-pricing.controller";
import { CompetitionsService } from "./application/services/competitions.service";
import { PracticePaperPricingPlanService } from "./application/services/practice-paper-pricing-plan.service";
import { PracticePaperPurchaseService } from "./application/services/practice-paper-purchase.service";
import { PracticePaperAccessService } from "./application/services/practice-paper-access.service";
import { PracticePaperAttemptService } from "./application/services/practice-paper-attempt.service";
import { CertificateGeneratorService } from "./application/services/certificate-generator.service";
import { BillingModule } from "../billing/billing.module";
import { MailModule } from "../../infrastructure/mail/mail.module";
import { CompetitionsListener } from "./application/events/competitions.listener";
import { AcademicCatalogModule } from "../academic-catalog/academic-catalog.module";
import { PracticePaperPricingPlanRepository } from "./infrastructure/repositories/practice-paper-pricing-plan.repository";
import { StudentPracticePaperPurchaseRepository } from "./infrastructure/repositories/student-practice-paper-purchase.repository";
import { StudentPracticePaperUnlockRepository } from "./infrastructure/repositories/student-practice-paper-unlock.repository";
import { StudentPracticePaperBalanceRepository } from "./infrastructure/repositories/student-practice-paper-balance.repository";
import { StudentPracticePaperAttemptRepository } from "./infrastructure/repositories/student-practice-paper-attempt.repository";
import { StudentPracticePaperAttemptSectionRepository } from "./infrastructure/repositories/student-practice-paper-attempt-section.repository";

@Module({
  imports: [BillingModule, MailModule, AcademicCatalogModule],
  controllers: [CompetitionsController, PracticePaperPricingController],
  providers: [
    CompetitionsService,
    CertificateGeneratorService,
    PracticePaperPricingPlanService,
    PracticePaperPurchaseService,
    PracticePaperAccessService,
    PracticePaperAttemptService,
    PracticePaperPricingPlanRepository,
    StudentPracticePaperPurchaseRepository,
    StudentPracticePaperUnlockRepository,
    StudentPracticePaperBalanceRepository,
    StudentPracticePaperAttemptRepository,
    StudentPracticePaperAttemptSectionRepository,
    CompetitionsListener,
  ],
  exports: [CompetitionsService],
})
export class CompetitionsModule {}
