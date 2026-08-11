import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Body,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { MarkOrderPaidService } from "../application/services/mark-order-paid.service";
import { CreateOrderService } from "../application/services/create-order.service";
import { CancelOrderService } from "../application/services/cancel-order.service";
import { AdminCancelOrderBodyDto } from "../application/dto/admin-cancel-order.dto";
import {
  AdminAvailableItemsDto,
  AdminCreateOrderDto,
} from "../application/dto/admin-create-order.dto";
import { OrderQueryService } from "../application/services/order-query.service";
import { AttachDispatchItemToOrderService } from "../application/services/attach-dispatch-item-to-order.service";
import { RefreshOrderAllocationService } from "../application/services/refresh-order-allocation.service";
import { RefundOrderPaymentService } from "../application/services/refund-order-payment.service";

@Controller("admin/order")
@UseGuards(AdminJwtGuard)
export class OrderManagementAdminAuthController {
  constructor(
    private readonly markOrderPaid: MarkOrderPaidService,
    private readonly cancelOrder: CancelOrderService,
    private readonly queries: OrderQueryService,
    private readonly attachItem: AttachDispatchItemToOrderService,
    private readonly refreshAllocation: RefreshOrderAllocationService,
    private readonly createOrder: CreateOrderService,
    private readonly refundOrderPayment: RefundOrderPaymentService,
  ) {}

  @Post("agreement/:agreementId/dispatch-franchise-kit")
  dispatchFranchiseKit(
    @Param("agreementId", ParseIntPipe) agreementId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.createOrder.executeFranchiseKitDispatch(agreementId, admin.sub);
  }

  /** Admin create-on-behalf: same unified pipeline as the franchisee's
   * POST /order, payment skipped (order lands PAID, no payment row). */
  @Post()
  async create(
    @Body() dto: AdminCreateOrderDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    await this.queries.assertAdminCanAccessFranchise(dto.franchiseId, admin);
    return this.createOrder.executeUnifiedForAdmin(dto, admin.sub);
  }

  @Post("available-items")
  async availableItems(
    @Body() dto: AdminAvailableItemsDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    await this.queries.assertAdminCanAccessFranchise(dto.franchiseId, admin);
    return this.queries.listAvailableItemsForStudents(
      dto.studentIds,
      dto.franchiseId,
    );
  }

  @Get()
  list(
    @CurrentUser() admin: AdminJwtPayload,
    @Query("page") page?: number,
    @Query("limit") limit?: number,
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("phase") phase?: "orders" | "shipping",
    @Query("franchiseId") franchiseId?: string,
    @Query("regionAdminId") regionAdminId?: string,
  ) {
    return this.queries.listForAdmin(
      {
        page,
        limit,
        search,
        status,
        phase,
        franchiseId,
        regionAdminId: regionAdminId ? Number(regionAdminId) : undefined,
      },
      admin,
    );
  }

  @Get("by-franchise")
  async byFranchise(
    @CurrentUser() admin: AdminJwtPayload,
    @Query("page") page?: number,
    @Query("limit") limit?: number,
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("phase") phase?: "orders" | "shipping",
    @Query("franchiseId") franchiseId?: string,
    @Query("regionAdminId") regionAdminId?: string,
  ) {
    const result = await this.queries.listForAdmin(
      {
        page,
        limit,
        search,
        status,
        phase,
        franchiseId,
        regionAdminId: regionAdminId ? Number(regionAdminId) : undefined,
      },
      admin,
    );
    const data = result.rows.reduce(
      (acc, row) => {
        const key = row.franchise?.name ?? row.franchiseId;
        acc[key] = acc[key] ?? [];
        acc[key].push(row);
        return acc;
      },
      {} as Record<string, typeof result.rows>,
    );

    return {
      data,
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        hasNextPage: result.page < result.totalPages,
        hasPreviousPage: result.page > 1,
      },
    };
  }

  @Get("dispatch-eligible")
  async listDispatchEligible(
    @Query("franchiseId") franchiseId: string,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    await this.queries.assertAdminCanAccessFranchise(franchiseId, admin);
    return this.queries.listDispatchEligible(franchiseId);
  }

  @Patch("dispatch-items/:itemId/attach")
  async attachDispatchItem(
    @Param("itemId", ParseIntPipe) itemId: number,
    @Body("orderId", ParseIntPipe) orderId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    await this.queries.assertAdminCanAccessOrder(orderId, admin);
    return this.attachItem.execute(itemId, orderId);
  }

  @Get(":id")
  detail(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Query("regionAdminId") regionAdminId?: string,
  ) {
    return this.queries.findForAdmin(
      id,
      admin,
      regionAdminId ? Number(regionAdminId) : undefined,
    );
  }

  @Post(":id/pay")
  markPaid(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.markOrderPaid.execute(id, admin);
  }

  @Post(":id/cancel")
  cancel(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: AdminCancelOrderBodyDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.cancelOrder.execute(id, admin.sub, admin, {
      refund: body.refund === true,
    });
  }

  /**
   * Standalone refund for orders cancelled without one (F25): valid only on
   * CANCELLED orders — live orders refund through the cancel flow.
   */
  @Post(":id/refund")
  refund(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.refundOrderPayment.execute(id, admin);
  }

  @Post(":id/refresh-allocation")
  async refreshAllocationForOrder(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    await this.queries.assertAdminCanAccessOrder(id, admin);
    return this.refreshAllocation.execute(id);
  }
}
