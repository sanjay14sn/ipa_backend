import { Type } from "class-transformer";
import {
  IsArray,
  IsInt,
  IsOptional,
  Min,
  ValidateNested,
} from "class-validator";

export class AssignFranchiseKitItemDto {
  @IsInt()
  @Min(1)
  inventoryId: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  defaultQuantity?: number;
}

export class BulkAssignFranchiseKitItemsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssignFranchiseKitItemDto)
  items: AssignFranchiseKitItemDto[];
}
