import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

class CustomOrderItem {
  @Type(() => Number)
  @IsInt()
  studentId: number;

  @Type(() => Number)
  @IsInt()
  inventoryItemId: number;

  @Type(() => Number)
  @IsInt()
  quantity: number;
}

export class CreateCustomOrderDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  studentIds: number[];

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => CustomOrderItem)
  customItems: CustomOrderItem[];

  @IsOptional()
  @IsString()
  notes?: string;
}
