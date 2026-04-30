import { IsInt, IsOptional, IsString } from 'class-validator';

export class ShipShipmentDto {
  @IsInt()
  shippedBy: number;

  @IsOptional()
  @IsString()
  trackingNumber?: string;

  @IsOptional()
  @IsString()
  carrier?: string;
}
