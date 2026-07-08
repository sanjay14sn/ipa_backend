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
import { OrderQueryService } from "@order-management/application/services/order-query.service";
import { CancelOrderService } from "@order-management/application/services/cancel-order.service";
import { VerifyShipmentDto } from "../application/dto/verify-shipment.dto";
import { ShipShipmentDto } from "../application/dto/ship-shipment.dto";
import { CancelOrderFulfillmentDto } from "../application/dto/cancel-order-fulfillment.dto";
import { ListShipmentsService } from "../application/services/list-shipments.service";
import { VerifyShipmentService } from "../application/services/verify-shipment.service";
import { ShipShipmentService } from "../application/services/ship-shipment.service";
import { DeliverShipmentService } from "../application/services/deliver-shipment.service";
import { CancelShipmentService } from "../application/services/cancel-shipment.service";
import { GenerateDeliveryChallanService } from "../application/services/generate-delivery-challan.service";
import { ShipmentRepository } from "../infrastructure/repositories/shipment.repository";
import { ShipmentNotFoundError } from "../fulfillment.errors";
import { ShipmentRecord } from "../infrastructure/persistence/shipment.model";

@Controller("admin/fulfillment")
@UseGuards(AdminJwtGuard)
export class FulfillmentAdminAuthController {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly listShipments: ListShipmentsService,
    private readonly verifyShipment: VerifyShipmentService,
    private readonly shipShipment: ShipShipmentService,
    private readonly deliverShipment: DeliverShipmentService,
    private readonly cancelShipment: CancelShipmentService,
    private readonly challans: GenerateDeliveryChallanService,
    private readonly orderQueries: OrderQueryService,
    private readonly cancelOrder: CancelOrderService,
  ) {}

  @Get()
  list(
    @CurrentUser() admin: AdminJwtPayload,
    @Query("page") page?: number,
    @Query("limit") limit?: number,
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("franchiseId") franchiseId?: string,
    @Query("regionAdminId") regionAdminId?: string,
  ) {
    return this.listShipments.execute(
      {
        page,
        limit,
        search,
        status,
        franchiseId,
        regionAdminId: regionAdminId ? Number(regionAdminId) : undefined,
      },
      admin,
    );
  }

  @Post("order/:orderId/verify")
  async verify(
    @Param("orderId", ParseIntPipe) orderId: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto?: VerifyShipmentDto,
  ) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    return this.verifyShipment.execute(
      orderId,
      dto?.verifiedBy ?? "Admin",
      dto?.carrier,
      dto?.notes,
    );
  }

  @Post("order/:orderId/ship")
  async ship(
    @Param("orderId", ParseIntPipe) orderId: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto?: ShipShipmentDto,
  ) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.shipShipment.execute(
      shipment.toProps().id!,
      dto?.shippedBy ?? "Admin",
      dto?.trackingNumber,
      dto?.carrier,
    );
  }

  @Post("order/:orderId/deliver")
  async deliver(
    @Param("orderId", ParseIntPipe) orderId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.deliverShipment.execute(shipment.toProps().id!);
  }

  /**
   * F25: the shipping-table cancel now delegates to the refund-capable order
   * cancel instead of the refundless shipment path — with `refund` omitted,
   * CancelOrderService defaults to refunding PAID orders (money-safe). The
   * shipment itself is cancelled by the ORDER_CANCELLED listener chain
   * (CancelShipmentService remains that chain's workhorse).
   */
  @Post("order/:orderId/cancel")
  async cancel(
    @Param("orderId", ParseIntPipe) orderId: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto?: CancelOrderFulfillmentDto,
  ) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.cancelOrder.execute(orderId, admin.sub, admin, {
      refund: dto?.refund,
    });
  }

  /**
   * Regenerates the delivery challan PDF for an existing shipment and updates
   * the `dcPdfPath` on the shipment record. Safe to call multiple times.
   */
  @Post("order/:orderId/regenerate-dc")
  async regenerateDc(
    @Param("orderId", ParseIntPipe) orderId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();

    const props = shipment.toProps();
    const newDcPdfPath = await this.challans.execute(
      orderId,
      props.verifiedBy ?? "Admin",
      props.carrier ?? undefined,
    );

    await ShipmentRecord.update(
      { dcPdfPath: newDcPdfPath },
      { where: { orderId } },
    );

    return { dcPdfPath: newDcPdfPath };
  }
}
