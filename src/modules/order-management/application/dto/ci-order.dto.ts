import { Type } from "class-transformer";
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
} from "class-validator";

export class PreviewCIInvoiceDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  instructorIds: number[];
}

export class CreateCIOrderDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  instructorIds: number[];

  @IsOptional()
  @IsString()
  notes?: string;
}

export class AvailableItemsDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  studentIds: number[];
}
