import {
  Body,
  Controller,
  Get,
  Param,
  Query,
  Put,
  ParseIntPipe,
  ParseFloatPipe,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { ReceivableTemplateService } from "../application/services/receivable-template.service";
import { ReceivablePlanService } from "../application/services/receivable-plan.service";
import { UpsertOnboardingReceivableTemplateDto } from "../application/dto/upsert-onboarding-receivable-template.dto";

@Controller("admin/receivables")
@UseGuards(AdminJwtGuard)
export class ReceivablesAdminAuthController {
  constructor(
    private readonly templates: ReceivableTemplateService,
    private readonly plans: ReceivablePlanService,
  ) {}

  @Put("onboarding-template/:sourceDraftId")
  upsert(
    @Param("sourceDraftId") sourceDraftId: string,
    @Body() dto: UpsertOnboardingReceivableTemplateDto,
  ) {
    return this.templates.upsertOnboardingTemplate({
      sourceDraftId,
      franchiseId: sourceDraftId,
      franchiseeId: dto.franchiseeId,
      franchiseFeePrincipal: dto.franchiseFeePrincipal,
      downPaymentAmount: dto.downPaymentAmount,
      installmentMonths: dto.installmentMonths,
    });
  }

  @Get("onboarding-template/:sourceDraftId")
  getOne(@Param("sourceDraftId") sourceDraftId: string) {
    return this.templates.getOnboardingTemplate(sourceDraftId);
  }

  @Get("onboarding-template/:sourceDraftId/readiness")
  readiness(
    @Param("sourceDraftId") sourceDraftId: string,
    @Query("franchiseeId", ParseIntPipe) franchiseeId: number,
    @Query("franchiseFeePrincipal", ParseFloatPipe)
    franchiseFeePrincipal: number,
  ) {
    return this.templates.getApprovalReadiness({
      sourceDraftId,
      franchiseeId,
      franchiseFeePrincipal,
    });
  }

  @Get("agreement/:agreementId/summary")
  agreementSummary(@Param("agreementId", ParseIntPipe) agreementId: number) {
    return this.plans.getAgreementPaymentSummaryForAdmin(agreementId);
  }
}
