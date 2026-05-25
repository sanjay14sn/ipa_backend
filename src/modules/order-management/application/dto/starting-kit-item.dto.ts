import { Type } from "class-transformer";
import { IsInt, IsOptional, IsPositive } from "class-validator";

export class StartingKitItemDto {
  @Type(() => Number)
  @IsInt()
  streamId: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @IsPositive()
  tshirtItemId: number | null;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  quantity: number;
}
