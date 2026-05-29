import { Type } from "class-transformer";
import { IsInt, Min } from "class-validator";

/**
 * A single custom inventory line attached to a student. Used by the unified
 * order create + preview path to fold extra (re-order) items into the same
 * order. The item is priced off the inventory item's `unitPrice` with no GST.
 */
export class CustomLineDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  studentId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  inventoryItemId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;
}
