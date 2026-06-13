import { IsBoolean, IsInt, IsOptional, Min } from "class-validator";

export class UpdateFranchiseKitItemDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  defaultQuantity?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
