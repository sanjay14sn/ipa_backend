import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { CreateInventoryItemDto } from "../application/dto/create-inventory-item.dto";
import { UpdateInventoryItemDto } from "../application/dto/update-inventory-item.dto";
import { CreateStockAdjustmentDto } from "../application/dto/create-stock-adjustment.dto";
import { GetStockMovementsQueryDto } from "../application/dto/get-stock-movements-query.dto";
import { ExportStockMovementsQueryDto } from "../application/dto/export-stock-movements-query.dto";
import { AssignProgramKitDto } from "../application/dto/assign-program-kit.dto";
import { AssignCiTrainingLevelItemDto } from "../application/dto/assign-ci-training-level-item.dto";
import { BulkAssignProgramKitDto } from "../application/dto/bulk-assign-program-kit.dto";
import { BulkAssignLevelItemDto } from "../application/dto/bulk-assign-level-item.dto";
import { BulkAssignTrainingLevelItemDto } from "../application/dto/bulk-assign-training-level-item.dto";
import { UpdateProgramKitDto } from "../application/dto/update-program-kit.dto";
import { SetFranchiseProgramKitSelectionDto } from "../application/dto/set-franchise-program-kit-selection.dto";
import {
  AssignFranchiseKitItemDto,
  BulkAssignFranchiseKitItemsDto,
} from "../application/dto/assign-franchise-kit-item.dto";
import { UpdateFranchiseKitItemDto } from "../application/dto/update-franchise-kit-item.dto";
import { SetFranchiseKitSelectionDto } from "../application/dto/set-franchise-kit-selection.dto";
import { FranchiseKitService } from "../application/services/franchise-kit.service";
import { CreateInventoryItemService } from "../application/services/create-inventory-item.service";
import { UpdateInventoryItemService } from "../application/services/update-inventory-item.service";
import { ApplyStockAdjustmentService } from "../application/services/apply-stock-adjustment.service";
import { InventoryQueryService } from "../application/services/inventory-query.service";
import { InventoryMovementsQueryService } from "../application/services/inventory-movements-query.service";
import { AssignLevelItemDto } from "../application/dto/assign-level-item.dto";

@Controller()
export class InventoryManagementAdminAuthController {
  constructor(
    private readonly createInventoryItem: CreateInventoryItemService,
    private readonly updateInventoryItem: UpdateInventoryItemService,
    private readonly applyStockAdjustment: ApplyStockAdjustmentService,
    private readonly queries: InventoryQueryService,
    private readonly franchiseKit: FranchiseKitService,
    private readonly movementsQuery: InventoryMovementsQueryService,
  ) {}

  /** Super admins may view another region's warehouse via regionLocationId; everyone else is scoped to their own warehouse. */
  private effectiveLocationId(
    admin: AdminJwtPayload,
    regionLocationId?: string,
  ): number {
    if (admin.adminRole === "super" && regionLocationId) {
      const n = Number(regionLocationId);
      if (Number.isFinite(n)) return n;
    }
    return admin.warehouseLocationId ?? 1;
  }

  @Get("inventory")
  @UseGuards(AdminJwtGuard)
  listAll(
    @CurrentUser() admin: AdminJwtPayload,
    @Query("regionLocationId") regionLocationId?: string,
  ) {
    return this.queries.listAll(
      this.effectiveLocationId(admin, regionLocationId),
    );
  }

  @Get("inventory/paginated")
  @UseGuards(AdminJwtGuard)
  listPaginated(
    @CurrentUser() admin: AdminJwtPayload,
    @Query("page") page?: number,
    @Query("limit") limit?: number,
    @Query("search") search?: string,
    @Query("programId") programId?: number,
    @Query("levelId") levelId?: number,
    @Query("status") status?: string,
    @Query("category") category?: string,
    @Query("lowStock") lowStock?: string,
    @Query("sortBy") sortBy?: string,
    @Query("sortOrder") sortOrder?: string,
    @Query("regionLocationId") regionLocationId?: string,
  ) {
    return this.queries.listPaginated(
      {
        page,
        limit,
        search,
        programId,
        levelId,
        status,
        category,
        lowStock: lowStock === "true" || lowStock === "1",
        sortBy,
        sortOrder,
      },
      this.effectiveLocationId(admin, regionLocationId),
    );
  }

  @Get("inventory/level/:levelId/items")
  @UseGuards(AdminJwtGuard)
  listForLevel(@Param("levelId", ParseIntPipe) levelId: number) {
    return this.queries.listForLevel(levelId);
  }

  @Get("inventory/training-level/:trainingLevelId/items")
  @UseGuards(AdminJwtGuard)
  listForTrainingLevel(
    @Param("trainingLevelId", ParseIntPipe) trainingLevelId: number,
  ) {
    return this.queries.listForTrainingLevel(trainingLevelId);
  }

  @Post("inventory/level/:levelId/items/assign")
  @UseGuards(AdminJwtGuard)
  async assignLevelItem(
    @Param("levelId", ParseIntPipe) levelId: number,
    @Body() body: AssignLevelItemDto,
  ) {
    await this.queries.replaceLevelTemplate(
      levelId,
      body.inventoryId,
      body.defaultQuantity ?? 1,
    );
    return { message: "Item assigned to level" };
  }

  @Post("inventory/level/:levelId/items/bulk-assign")
  @UseGuards(AdminJwtGuard)
  async bulkAssignLevelItems(
    @Param("levelId", ParseIntPipe) levelId: number,
    @Body() dto: BulkAssignLevelItemDto,
  ) {
    return this.queries.bulkAssignLevelItems(levelId, dto.items);
  }

  @Delete("inventory/level/:levelId/items/:inventoryId")
  @UseGuards(AdminJwtGuard)
  async unassignLevelItem(
    @Param("levelId", ParseIntPipe) levelId: number,
    @Param("inventoryId", ParseIntPipe) inventoryId: number,
  ) {
    await this.queries.removeLevelTemplate(levelId, inventoryId);
    return { message: "Item removed from level" };
  }

  @Post("inventory/training-level/:trainingLevelId/items/assign")
  @UseGuards(AdminJwtGuard)
  async assignTrainingLevelItem(
    @Param("trainingLevelId", ParseIntPipe) trainingLevelId: number,
    @Body() dto: AssignCiTrainingLevelItemDto,
  ) {
    await this.queries.replaceTrainingLevelTemplate(
      trainingLevelId,
      dto.inventoryId,
      dto.defaultQuantity ?? 1,
    );
    return { message: "Item assigned to training level" };
  }

  @Post("inventory/training-level/:trainingLevelId/items/bulk-assign")
  @UseGuards(AdminJwtGuard)
  async bulkAssignTrainingLevelItems(
    @Param("trainingLevelId", ParseIntPipe) trainingLevelId: number,
    @Body() dto: BulkAssignTrainingLevelItemDto,
  ) {
    return this.queries.bulkAssignTrainingLevelItems(
      trainingLevelId,
      dto.items,
    );
  }

  @Delete("inventory/training-level/:trainingLevelId/items/:inventoryId")
  @UseGuards(AdminJwtGuard)
  async unassignTrainingLevelItem(
    @Param("trainingLevelId", ParseIntPipe) trainingLevelId: number,
    @Param("inventoryId", ParseIntPipe) inventoryId: number,
  ) {
    await this.queries.removeTrainingLevelTemplate(
      trainingLevelId,
      inventoryId,
    );
    return { message: "Item removed from training level" };
  }

  @Get("inventory/kit-items")
  @UseGuards(AdminJwtGuard)
  listKitItems() {
    return this.queries.listKitItems();
  }

  @Get("inventory/program/:programId/kit-items")
  @UseGuards(AdminJwtGuard)
  listProgramKitItems(@Param("programId", ParseIntPipe) programId: number) {
    return this.queries.listProgramKitItems(programId);
  }

  @Post("inventory/program/:programId/kit-items/assign")
  @UseGuards(AdminJwtGuard)
  assignProgramKitItem(
    @Param("programId", ParseIntPipe) programId: number,
    @Body() dto: AssignProgramKitDto,
  ) {
    return this.queries.assignProgramKitItem(programId, dto);
  }

  @Post("inventory/program/:programId/kit-items/bulk-assign")
  @UseGuards(AdminJwtGuard)
  async bulkAssignProgramKitItems(
    @Param("programId", ParseIntPipe) programId: number,
    @Body() dto: BulkAssignProgramKitDto,
  ) {
    return this.queries.bulkAssignProgramKitItems(programId, dto.items);
  }

  @Patch("inventory/program/:programId/kit-items/:programKitId")
  @UseGuards(AdminJwtGuard)
  updateProgramKitItem(
    @Param("programId", ParseIntPipe) programId: number,
    @Param("programKitId", ParseIntPipe) programKitId: number,
    @Body() dto: UpdateProgramKitDto,
  ) {
    return this.queries.updateProgramKitItem(programId, programKitId, dto);
  }

  @Delete("inventory/program/:programId/kit-items/:programKitId")
  @UseGuards(AdminJwtGuard)
  async removeProgramKitItem(
    @Param("programId", ParseIntPipe) programId: number,
    @Param("programKitId", ParseIntPipe) programKitId: number,
  ) {
    await this.queries.removeProgramKitItem(programId, programKitId);
    return { message: "Program kit item removed" };
  }

  @Get("inventory/franchise/:franchiseId/starting-kits")
  @UseGuards(AdminJwtGuard)
  listAllFranchiseKitItems(@Param("franchiseId") franchiseId: string) {
    return this.queries.listAllFranchiseKitItems(franchiseId);
  }

  @Get("inventory/franchise/:franchiseId/program/:programId/kit-items")
  @UseGuards(AdminJwtGuard)
  listFranchiseProgramKitItems(
    @Param("franchiseId") franchiseId: string,
    @Param("programId", ParseIntPipe) programId: number,
  ) {
    return this.queries.listFranchiseProgramKitItems(franchiseId, programId);
  }

  @Put("inventory/franchise/:franchiseId/program/:programId/kit-items")
  @UseGuards(AdminJwtGuard)
  setFranchiseProgramKitItems(
    @Param("franchiseId") franchiseId: string,
    @Param("programId", ParseIntPipe) programId: number,
    @Body() dto: SetFranchiseProgramKitSelectionDto,
  ) {
    return this.queries.setFranchiseProgramKitItems(
      franchiseId,
      programId,
      dto,
    );
  }

  @Get("inventory/agreement/:agreementId/kit-items")
  @UseGuards(AdminJwtGuard)
  listAgreementKitItems(
    @Param("agreementId", ParseIntPipe) agreementId: number,
  ) {
    return this.queries.listAgreementKitItems(agreementId);
  }

  @Put("inventory/agreement/:agreementId/kit-items")
  @UseGuards(AdminJwtGuard)
  setAgreementKitItems(
    @Param("agreementId", ParseIntPipe) agreementId: number,
    @Body() dto: SetFranchiseProgramKitSelectionDto,
  ) {
    return this.queries.setAgreementKitItems(agreementId, dto);
  }

  @Get("inventory/programs/:programId/franchise-kit/items")
  @UseGuards(AdminJwtGuard)
  listFranchiseKitTemplateItems(
    @Param("programId", ParseIntPipe) programId: number,
  ) {
    return this.franchiseKit.listTemplateItems(programId);
  }

  @Post("inventory/programs/:programId/franchise-kit/items/assign")
  @UseGuards(AdminJwtGuard)
  assignFranchiseKitTemplateItem(
    @Param("programId", ParseIntPipe) programId: number,
    @Body() dto: AssignFranchiseKitItemDto,
  ) {
    return this.franchiseKit.assignTemplateItem(programId, dto);
  }

  @Post("inventory/programs/:programId/franchise-kit/items/bulk-assign")
  @UseGuards(AdminJwtGuard)
  bulkAssignFranchiseKitTemplateItems(
    @Param("programId", ParseIntPipe) programId: number,
    @Body() dto: BulkAssignFranchiseKitItemsDto,
  ) {
    return this.franchiseKit.bulkAssignTemplateItems(programId, dto.items);
  }

  @Patch("inventory/franchise-kit/items/:franchiseKitItemId")
  @UseGuards(AdminJwtGuard)
  updateFranchiseKitTemplateItem(
    @Param("franchiseKitItemId", ParseIntPipe) franchiseKitItemId: number,
    @Body() dto: UpdateFranchiseKitItemDto,
  ) {
    return this.franchiseKit.updateTemplateItem(franchiseKitItemId, dto);
  }

  @Delete("inventory/franchise-kit/items/:franchiseKitItemId")
  @UseGuards(AdminJwtGuard)
  async removeFranchiseKitTemplateItem(
    @Param("franchiseKitItemId", ParseIntPipe) franchiseKitItemId: number,
  ) {
    await this.franchiseKit.removeTemplateItem(franchiseKitItemId);
    return { message: "Franchise kit item removed" };
  }

  @Get("inventory/programs/:programId/franchise/:franchiseId/franchise-kit")
  @UseGuards(AdminJwtGuard)
  listFranchiseKit(
    @Param("franchiseId") franchiseId: string,
    @Param("programId", ParseIntPipe) programId: number,
  ) {
    return this.franchiseKit.listFranchiseKit(franchiseId, programId);
  }

  /** Admin read of a franchise's agreement t-shirt options (admin create-on-behalf
   * order flow) — same query the franchisee t-shirt picker uses. */
  @Get("inventory/programs/:programId/franchise/:franchiseId/agreement-tshirts")
  @UseGuards(AdminJwtGuard)
  listFranchiseAgreementTshirts(
    @Param("franchiseId") franchiseId: string,
    @Param("programId", ParseIntPipe) programId: number,
  ) {
    return this.queries.listFranchiseAgreementTshirts(franchiseId, programId);
  }

  @Put("inventory/programs/:programId/franchise/:franchiseId/franchise-kit")
  @UseGuards(AdminJwtGuard)
  setFranchiseKit(
    @Param("franchiseId") franchiseId: string,
    @Param("programId", ParseIntPipe) programId: number,
    @Body() dto: SetFranchiseKitSelectionDto,
  ) {
    return this.franchiseKit.setFranchiseKit(franchiseId, programId, dto);
  }

  @Get("inventory/monitoring")
  @UseGuards(AdminJwtGuard)
  monitoring(
    @CurrentUser() admin: AdminJwtPayload,
    @Query("regionLocationId") regionLocationId?: string,
  ) {
    return this.queries.getMonitoringSummary(
      this.effectiveLocationId(admin, regionLocationId),
    );
  }

  @Post("inventory")
  @UseGuards(AdminJwtGuard)
  create(@Body() dto: CreateInventoryItemDto) {
    return this.createInventoryItem.execute(dto);
  }

  @Patch("inventory/update/:id")
  @UseGuards(AdminJwtGuard)
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateInventoryItemDto,
  ) {
    return this.updateInventoryItem.execute(id, dto);
  }

  @Delete("inventory/:id")
  @UseGuards(AdminJwtGuard)
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.queries.deleteItem(id);
  }

  /**
   * Manually adjust the on-hand quantity for an inventory item. A positive
   * `deltaQty` adds stock and triggers the same FIFO backorder
   * replenishment that runs after a PO receipt. A negative `deltaQty`
   * reduces stock and is rejected if it would push `onHandQty` below
   * zero. Every adjustment is persisted in `stock_adjustments` with the
   * supplied reason.
   */
  /**
   * Movement-summary CSV: one row per catalog item matching the filters,
   * with stock-in / stock-out movement counts for a mandatory date range.
   * Takes @Res() to bypass the global ResponseInterceptor so the body is raw
   * CSV. Declared before `:itemId/movements` so the static segment wins.
   */
  @Get("inventory/movements/export")
  @UseGuards(AdminJwtGuard)
  async exportStockMovements(
    @Query() query: ExportStockMovementsQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.movementsQuery.exportSummaryCsv(
      {
        fromDate: query.fromDate,
        toDate: query.toDate,
        search: query.search,
        programId: query.programId,
        levelId: query.levelId,
        category: query.category,
        status: query.status,
        lowStock: query.lowStock === "true" || query.lowStock === "1",
      },
      this.effectiveLocationId(admin, query.regionLocationId),
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="inventory-movements-${query.fromDate}-to-${query.toDate}.csv"`,
    );
    // BOM so Excel decodes the body as UTF-8.
    res.send(`\uFEFF${csv}`);
  }

  /**
   * Per-item stock movement ledger for a mandatory date range. The range is
   * required by the DTO — the history UI fetches only after the admin picks
   * one, and the API refuses unbounded scans for the same reason.
   */
  @Get("inventory/:itemId/movements")
  @UseGuards(AdminJwtGuard)
  listStockMovements(
    @Param("itemId", ParseIntPipe) itemId: number,
    @Query() query: GetStockMovementsQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.movementsQuery.execute(
      {
        inventoryItemId: itemId,
        fromDate: query.fromDate,
        toDate: query.toDate,
        movementType: query.movementType,
        page: query.page,
        limit: query.limit,
      },
      this.effectiveLocationId(admin, query.regionLocationId),
    );
  }

  @Post("inventory/stock-adjustments")
  @UseGuards(AdminJwtGuard)
  adjustStock(
    @Body() dto: CreateStockAdjustmentDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.applyStockAdjustment.execute({
      inventoryItemId: dto.inventoryItemId,
      locationId: dto.locationId ?? admin.warehouseLocationId ?? 1,
      deltaQty: dto.deltaQty,
      reasonType: dto.reasonType,
      reason: dto.reason ?? null,
      unitCost: dto.unitCost ?? null,
      adjustedBy: admin.sub,
    });
  }
}
