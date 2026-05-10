import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { VerifyShipmentDto } from '../application/dto/verify-shipment.dto';
import { ShipShipmentDto } from '../application/dto/ship-shipment.dto';
import { ListShipmentsService } from '../application/services/list-shipments.service';
import { VerifyShipmentService } from '../application/services/verify-shipment.service';
import { ShipShipmentService } from '../application/services/ship-shipment.service';
import { DeliverShipmentService } from '../application/services/deliver-shipment.service';
import { CancelShipmentService } from '../application/services/cancel-shipment.service';
import { ShipmentRepository } from '../infrastructure/repositories/shipment.repository';
import { ShipmentNotFoundError } from '../fulfillment.errors';

@Controller('admin/fulfillment')
@UseGuards(AdminJwtGuard)
export class FulfillmentAdminAuthController {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly listShipments: ListShipmentsService,
    private readonly verifyShipment: VerifyShipmentService,
    private readonly shipShipment: ShipShipmentService,
    private readonly deliverShipment: DeliverShipmentService,
    private readonly cancelShipment: CancelShipmentService,
  ) {}

  @Get()
  list(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('franchiseId') franchiseId?: string,
  ) {
    return this.listShipments.execute({ page, limit, search, status, franchiseId });
  }

  @Post('order/:orderId/verify')
  async verify(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() dto?: VerifyShipmentDto,
  ) {
    return this.verifyShipment.execute(
      orderId,
      dto?.verifiedBy ?? 'Admin',
      dto?.carrier,
      dto?.notes,
    );
  }

  @Post('order/:orderId/ship')
  async ship(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() dto?: ShipShipmentDto,
  ) {
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.shipShipment.execute(
      shipment.toProps().id!,
      dto?.shippedBy ?? 'Admin',
      dto?.trackingNumber,
      dto?.carrier,
    );
  }

  @Post('order/:orderId/deliver')
  async deliver(@Param('orderId', ParseIntPipe) orderId: number) {
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.deliverShipment.execute(shipment.toProps().id!);
  }

  @Post('order/:orderId/cancel')
  async cancel(@Param('orderId', ParseIntPipe) orderId: number) {
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.cancelShipment.execute(shipment.toProps().id!);
  }
}
