import { IsInt, IsOptional, Min } from "class-validator";
import { Type } from "class-transformer";

export class RenewFranchiseDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure?: number;
}
