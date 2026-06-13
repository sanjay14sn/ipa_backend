import { Type } from "class-transformer";
import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
  ValidateNested,
} from "class-validator";

export class FranchiseKitSelectionItemDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  franchiseKitItemId: number;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  quantity: number;

  /** Null/omitted = inherit the inventory item's catalog unitPrice. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  unitPriceOverride?: number | null;
}

export class SetFranchiseKitSelectionDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FranchiseKitSelectionItemDto)
  items: FranchiseKitSelectionItemDto[];
}
