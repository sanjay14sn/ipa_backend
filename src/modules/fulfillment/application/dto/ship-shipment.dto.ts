import { IsOptional, IsString } from 'class-validator';

export class ShipShipmentDto {
  @IsOptional()
  @IsString()
  shippedBy?: string;

  @IsOptional()
  @IsString()
  trackingNumber?: string;

  @IsOptional()
  @IsString()
  carrier?: string;
}
