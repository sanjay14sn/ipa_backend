import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  NotEquals,
} from "class-validator";

export class CreateStockAdjustmentDto {
  @IsInt()
  @IsPositive()
  inventoryItemId: number;

  @IsOptional()
  @IsInt()
  @IsPositive()
  locationId?: number;

  /** Positive to add stock, negative to remove. May not be zero. */
  @IsInt()
  @NotEquals(0)
  deltaQty: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;

  /**
   * Only honored for positive adjustments. When omitted, the existing
   * weighted-average cost is preserved (pure quantity add).
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitCost?: number;
}
