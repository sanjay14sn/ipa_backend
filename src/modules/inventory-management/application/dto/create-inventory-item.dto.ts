import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from "class-validator";
import {
  InventoryLifecycleStatus,
  InventoryType,
} from "@shared/enums/domain.enums";
import { InventoryCategory } from "@shared/enums/inventory-category.enum";

export class CreateInventoryItemDto {
  @IsOptional()
  @IsString()
  sku?: string;

  @IsOptional()
  @IsString()
  itemCode?: string;

  @IsOptional()
  @IsString()
  isoCode?: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(InventoryCategory)
  category?: InventoryCategory;

  @IsEnum(InventoryLifecycleStatus)
  lifecycleStatus: InventoryLifecycleStatus;

  @IsEnum(InventoryType)
  inventoryType: InventoryType;

  @IsOptional()
  @IsString()
  unitOfMeasurement?: string;

  @IsInt()
  @Min(0)
  reorderPoint: number;

  @IsInt()
  @Min(0)
  safetyStock: number;

  @IsInt()
  @Min(1)
  reorderCycleDays: number;

  @IsBoolean()
  isActive: boolean;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;
}
