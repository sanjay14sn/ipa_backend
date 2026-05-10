import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';

class BulkAssignTrainingLevelItemEntryDto {
  @IsInt()
  @Min(1)
  inventoryId: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  defaultQuantity?: number;
}

export class BulkAssignTrainingLevelItemDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BulkAssignTrainingLevelItemEntryDto)
  items: BulkAssignTrainingLevelItemEntryDto[];
}
