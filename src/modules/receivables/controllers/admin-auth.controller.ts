import {
  Body,
  Controller,
  Get,
  Param,
  Query,
  Put,
  Post,
  Patch,
  ParseIntPipe,
  ParseFloatPipe,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ReceivableTemplateService } from "../application/services/receivable-template.service";
import { ReceivablePlanService } from "../application/services/receivable-plan.service";
import { UpsertOnboardingReceivableTemplateDto } from "../application/dto/upsert-onboarding-receivable-template.dto";
import { WaiveReceivableItemDto } from "../application/dto/waive-receivable-item.dto";
import { RescheduleReceivableItemDto } from "../application/dto/reschedule-receivable-item.dto";
import { RecordReceivablePaymentDto } from "../application/dto/record-receivable-payment.dto";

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

  @Post("item/:itemId/waive")
  waiveItem(
    @Param("itemId", ParseIntPipe) itemId: number,
    @Body() dto: WaiveReceivableItemDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.plans.waiveReceivableItem({
      itemId,
      reason: dto.reason,
      adminId: admin.sub,
    });
  }

  @Patch("item/:itemId/due-date")
  rescheduleItemDueDate(
    @Param("itemId", ParseIntPipe) itemId: number,
    @Body() dto: RescheduleReceivableItemDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.plans.rescheduleReceivableItemDueDate({
      itemId,
      dueAt: new Date(dto.dueAt),
      adminId: admin.sub,
    });
  }

  @Post("item/:itemId/record-payment")
  recordManualPayment(
    @Param("itemId", ParseIntPipe) itemId: number,
    @Body() dto: RecordReceivablePaymentDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.plans.recordManualPayment({
      itemId,
      paidAt: new Date(dto.paidAt),
      mode: dto.mode,
      reference: dto.reference ?? null,
      adminId: admin.sub,
    });
  }

  @Post("item/:itemId/remind")
  sendManualReminder(
    @Param("itemId", ParseIntPipe) itemId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.plans.sendManualReminder({ itemId, adminId: admin.sub });
  }
}
