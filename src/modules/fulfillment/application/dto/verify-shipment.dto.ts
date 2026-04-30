import { IsInt } from 'class-validator';

export class VerifyShipmentDto {
  @IsInt()
  verifiedBy: number;
}
