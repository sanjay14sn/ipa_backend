import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from "@nestjs/common";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { InventoryQueryService } from "../application/services/inventory-query.service";
import { FranchiseKitService } from "../application/services/franchise-kit.service";

@Controller("inventory")
@UseGuards(FranchiseeJwtGuard)
export class InventoryManagementFranchiseeAuthController {
  constructor(
    private readonly queries: InventoryQueryService,
    private readonly franchiseKit: FranchiseKitService,
  ) {}

  @Get("programs/:programId/franchise-kit")
  listMyFranchiseKit(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("programId", ParseIntPipe) programId: number,
  ) {
    return this.franchiseKit.listFranchiseKit(user.franchiseId, programId);
  }

  @Get("programs/:programId/agreement-tshirts")
  listMyAgreementTshirts(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("programId", ParseIntPipe) programId: number,
  ) {
    return this.queries.listFranchiseAgreementTshirts(
      user.franchiseId,
      programId,
    );
  }

  @Get("by-category")
  listByCategory(@Query("name") name?: string) {
    if (typeof name !== "string") {
      throw new BadRequestException('Query parameter "name" is required');
    }
    const trimmed = name.trim();
    if (!trimmed) {
      throw new BadRequestException('Query parameter "name" is required');
    }
    return this.queries.listByCategoryName(trimmed);
  }
}
