import { Type } from "class-transformer";
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { StartingKitItemDto } from "./starting-kit-item.dto";
import { CustomLineDto } from "./custom-line.dto";
import { FranchiseKitOrderItemDto } from "./create-franchise-kit-order.dto";

export class CreateOrderDto {
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  studentIds?: number[];

  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  instructorIds?: number[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StartingKitItemDto)
  startingKitItems?: StartingKitItemDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomLineDto)
  customItems?: CustomLineDto[];

  /** Franchise-kit re-order items folded into the same unified order (priced off
   * the franchise's configured kit; GST-exempt). Requires `franchiseKitProgramId`. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FranchiseKitOrderItemDto)
  franchiseKitItems?: FranchiseKitOrderItemDto[];

  /** Program scope the franchise-kit items belong to (kits are per-program). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  franchiseKitProgramId?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  paymentRecordId?: number;
}
