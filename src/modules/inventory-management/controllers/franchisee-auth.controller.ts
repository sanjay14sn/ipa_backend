import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from "@nestjs/common";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { InventoryQueryService } from "../application/services/inventory-query.service";

@Controller("inventory")
@UseGuards(FranchiseeJwtGuard)
export class InventoryManagementFranchiseeAuthController {
  constructor(private readonly queries: InventoryQueryService) {}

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
