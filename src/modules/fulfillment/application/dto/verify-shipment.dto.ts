import { IsOptional, IsString } from "class-validator";

export class VerifyShipmentDto {
  @IsOptional()
  @IsString()
  verifiedBy?: string;

  @IsOptional()
  @IsString()
  carrier?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
