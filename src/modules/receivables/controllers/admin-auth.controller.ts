import {
  Body,
  Controller,
  Param,
  Post,
  Patch,
  ParseIntPipe,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ReceivablePlanService } from "../application/services/receivable-plan.service";
import { WaiveReceivableItemDto } from "../application/dto/waive-receivable-item.dto";
import { RescheduleReceivableItemDto } from "../application/dto/reschedule-receivable-item.dto";
import { RecordReceivablePaymentDto } from "../application/dto/record-receivable-payment.dto";

/**
 * Admin item operations — one surface for every plan kind (franchise EMIs AND
 * CI training fees). The onboarding-template routes died with the template
 * table (plans are terms-driven now); the admin summary read had no FE caller.
 */
@Controller("admin/receivables")
@UseGuards(AdminJwtGuard)
export class ReceivablesAdminAuthController {
  constructor(private readonly plans: ReceivablePlanService) {}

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
