import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { VerifyShipmentDto } from '../application/dto/verify-shipment.dto';
import { ShipShipmentDto } from '../application/dto/ship-shipment.dto';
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
    private readonly verifyShipment: VerifyShipmentService,
    private readonly shipShipment: ShipShipmentService,
    private readonly deliverShipment: DeliverShipmentService,
    private readonly cancelShipment: CancelShipmentService,
  ) {}

  @Post('order/:orderId/verify')
  async verify(
    @Param('orderId', ParseIntPipe) orderId: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto?: VerifyShipmentDto,
  ) {
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.verifyShipment.execute(
      shipment.toProps().id!,
      dto?.verifiedBy ?? admin.sub,
    );
  }

  @Post('order/:orderId/ship')
  async ship(
    @Param('orderId', ParseIntPipe) orderId: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto?: ShipShipmentDto,
  ) {
    const shipment = await this.shipments.findAggregateByOrderId(orderId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.shipShipment.execute(
      shipment.toProps().id!,
      dto?.shippedBy ?? admin.sub,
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
