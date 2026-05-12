import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsInt, IsOptional, IsString } from 'class-validator';

export class PreviewInvoiceDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  studentIds: number[];

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  franchiseId?: string;
}
