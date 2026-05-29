import { Type } from "class-transformer";
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import { StartingKitItemDto } from "./starting-kit-item.dto";
import { CustomLineDto } from "./custom-line.dto";

export class PreviewInvoiceDto {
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

  @IsOptional()
  @IsString()
  franchiseId?: string;
}
