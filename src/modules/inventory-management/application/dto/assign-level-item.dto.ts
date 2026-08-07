import { Type } from "class-transformer";
import { IsInt, IsOptional, Min } from "class-validator";

export class AssignLevelItemDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  inventoryId: number;

  /** Defaults to 1 in the handler when omitted. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  defaultQuantity?: number;
}
