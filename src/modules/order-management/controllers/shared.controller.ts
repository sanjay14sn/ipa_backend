import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { AdminOrFranchiseeJwtGuard } from "@infra/auth/admin-or-franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type {
  AdminJwtPayload,
  FranchiseeJwtPayload,
} from "@infra/auth/auth.types";
import { PreviewInvoiceDto } from "../application/dto/preview-invoice.dto";
import { OrderPricingService } from "../application/services/order-pricing.service";

@Controller("order")
@UseGuards(AdminOrFranchiseeJwtGuard)
export class OrderManagementSharedController {
  constructor(private readonly pricing: OrderPricingService) {}

  /** Unified preview: `lines` is always empty; use `studentGroups`, `startingKitGroups`, `instructorGroups`. */
  @Post("preview-invoice")
  preview(
    @CurrentUser() user: AdminJwtPayload | FranchiseeJwtPayload,
    @Body() dto: PreviewInvoiceDto,
  ) {
    const franchiseId =
      user.role === "franchisee"
        ? (user as FranchiseeJwtPayload).franchiseId
        : dto.franchiseId;
    return this.pricing.previewUnified(dto, franchiseId);
  }
}
