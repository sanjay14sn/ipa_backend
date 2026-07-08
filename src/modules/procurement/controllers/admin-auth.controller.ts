import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { CreateSupplierDto } from "../application/dto/create-supplier.dto";
import { CreatePurchaseOrderDto } from "../application/dto/create-purchase-order.dto";
import { PostPurchaseReceiptDto } from "../application/dto/post-purchase-receipt.dto";
import { ProcurementListQueryDto } from "../application/dto/procurement-list-query.dto";
import { BulkUpsertSupplierItemTermsDto } from "../application/dto/bulk-upsert-supplier-item-terms.dto";
import { UpsertSupplierItemTermDto } from "../application/dto/upsert-supplier-item-term.dto";
import { CreateSupplierService } from "../application/services/create-supplier.service";
import { CreatePurchaseOrderService } from "../application/services/create-purchase-order.service";
import { ManageSupplierItemTermsService } from "../application/services/manage-supplier-item-terms.service";
import { PostPurchaseReceiptService } from "../application/services/post-purchase-receipt.service";
import { ConfirmPurchaseOrderService } from "../application/services/confirm-purchase-order.service";
import { CancelPurchaseOrderService } from "../application/services/cancel-purchase-order.service";
import { ProcurementQueryService } from "../application/services/procurement-query.service";

@Controller("admin/procurement")
@UseGuards(AdminJwtGuard)
export class ProcurementAdminAuthController {
  constructor(
    private readonly createSupplier: CreateSupplierService,
    private readonly createPurchaseOrder: CreatePurchaseOrderService,
    private readonly manageSupplierItemTerms: ManageSupplierItemTermsService,
    private readonly postPurchaseReceipt: PostPurchaseReceiptService,
    private readonly confirmPurchaseOrder: ConfirmPurchaseOrderService,
    private readonly cancelPurchaseOrder: CancelPurchaseOrderService,
    private readonly queries: ProcurementQueryService,
  ) {}

  @Get("supplier")
  listSuppliers(
    @Query() query: ProcurementListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.queries.listSuppliers(query, admin);
  }

  @Post("suppliers")
  createSupplierRecord(@Body() dto: CreateSupplierDto) {
    return this.createSupplier.execute(dto);
  }

  @Post("supplier")
  createSupplierAlias(@Body() dto: CreateSupplierDto) {
    return this.createSupplier.execute(dto);
  }

  @Get("supplier-term")
  listSupplierTerms(@Query() query: ProcurementListQueryDto) {
    return this.queries.listSupplierTerms(query);
  }

  @Post("supplier-term")
  upsertSupplierTerm(@Body() dto: UpsertSupplierItemTermDto) {
    return this.manageSupplierItemTerms.upsert(dto);
  }

  @Post("supplier-term/bulk")
  bulkUpsertSupplierTerms(@Body() dto: BulkUpsertSupplierItemTermsDto) {
    return this.manageSupplierItemTerms.bulkUpsert(dto);
  }

  @Post("purchase-orders")
  createOrder(
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: CreatePurchaseOrderDto,
  ) {
    return this.createPurchaseOrder.execute(dto, admin);
  }

  @Post("supplier-order")
  createPurchaseOrderAlias(
    @CurrentUser() admin: AdminJwtPayload,
    @Body()
    body: {
      supplierId: number;
      referenceNo?: string;
      lines: { inventoryId: number; orderedQty: number; unitCost: number }[];
    },
  ) {
    return this.createPurchaseOrder.execute(
      {
        supplierId: body.supplierId,
        referenceNo: body.referenceNo,
        lines: body.lines.map((line) => ({
          inventoryItemId: line.inventoryId,
          orderedQty: line.orderedQty,
          unitCost: line.unitCost,
        })),
      } as CreatePurchaseOrderDto,
      admin,
    );
  }

  @Get("supplier-order")
  listPurchaseOrdersAlias(
    @Query() query: ProcurementListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
    @Query("regionLocationId") regionLocationId?: string,
  ) {
    return this.queries.listPurchaseOrders(
      query,
      admin,
      regionLocationId ? Number(regionLocationId) : undefined,
    );
  }

  @Get("purchase-orders")
  listOrders(
    @Query() query: ProcurementListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
    @Query("regionLocationId") regionLocationId?: string,
  ) {
    return this.queries.listPurchaseOrders(
      query,
      admin,
      regionLocationId ? Number(regionLocationId) : undefined,
    );
  }

  @Get("purchase-orders/:id")
  getOrder(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.queries.getPurchaseOrderById(id, admin);
  }

  @Post("purchase-orders/:id/receipts")
  postReceipt(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: PostPurchaseReceiptDto,
  ) {
    return this.postPurchaseReceipt.execute(id, admin.sub, dto);
  }

  @Post("purchase-orders/:id/confirm")
  confirmOrder(@Param("id", ParseIntPipe) id: number) {
    return this.confirmPurchaseOrder.execute(id);
  }

  @Post("purchase-orders/:id/cancel")
  cancelOrder(@Param("id", ParseIntPipe) id: number) {
    return this.cancelPurchaseOrder.execute(id);
  }

  @Post("supplier-order/:id/receive")
  receivePurchaseOrderAlias(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() body?: { lines?: { itemId: number; receivedQty: number }[] },
  ) {
    return this.postPurchaseReceipt.execute(id, admin.sub, {
      lines: (body?.lines ?? []).map((line) => ({
        inventoryItemId: line.itemId,
        receivedQty: line.receivedQty,
        rejectedQty: 0,
        unitCost: 0,
      })),
    });
  }

  @Get("purchase-receipts")
  listPurchaseReceipts(
    @Query() query: ProcurementListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
    @Query("regionLocationId") regionLocationId?: string,
  ) {
    return this.queries.listPurchaseReceipts(
      query,
      admin,
      regionLocationId ? Number(regionLocationId) : undefined,
    );
  }

  @Get("replenishment-drafts")
  listReplenishmentDrafts(
    @Query() query: ProcurementListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
    @Query("regionLocationId") regionLocationId?: string,
  ) {
    return this.queries.listReplenishmentDrafts(
      query,
      admin,
      regionLocationId ? Number(regionLocationId) : undefined,
    );
  }
}
