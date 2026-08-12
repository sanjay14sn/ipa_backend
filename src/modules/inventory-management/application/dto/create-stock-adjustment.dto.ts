import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  NotEquals,
} from "class-validator";
import { StockAdjustmentReasonType } from "@shared/enums/domain.enums";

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

  /**
   * Why the adjustment happened. Direction rules (e.g. DAMAGED can only
   * remove stock) are enforced by the domain aggregate.
   */
  @IsEnum(StockAdjustmentReasonType)
  reasonType: StockAdjustmentReasonType;

  /** Optional details; the domain requires them when reasonType is OTHER. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  /**
   * Only honored for positive adjustments. When omitted, the existing
   * weighted-average cost is preserved (pure quantity add).
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitCost?: number;
}
