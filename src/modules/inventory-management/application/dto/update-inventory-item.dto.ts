import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import {
  InventoryLifecycleStatus,
  InventoryType,
} from '@shared/enums/domain.enums';

export class UpdateInventoryItemDto {
  @IsOptional()
  @IsString()
  itemCode?: string;

  @IsOptional()
  @IsString()
  isoCode?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  categoryId?: number;

  @IsOptional()
  @IsEnum(InventoryLifecycleStatus)
  lifecycleStatus?: InventoryLifecycleStatus;

  @IsOptional()
  @IsEnum(InventoryType)
  inventoryType?: InventoryType;

  @IsOptional()
  @IsString()
  unitOfMeasurement?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  reorderPoint?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  safetyStock?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  reorderCycleDays?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
