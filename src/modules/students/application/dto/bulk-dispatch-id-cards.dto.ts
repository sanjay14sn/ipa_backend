import { Type } from "class-transformer";
import { IsArray, IsInt, IsOptional, Min } from "class-validator";

export class BulkDispatchIdCardsDto {
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Type(() => Number)
  studentIds: number[];

  /** Attach to an existing dispatch order instead of creating one. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  orderId?: number;
}
