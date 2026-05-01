import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsBoolean,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class UpdateCiTrainingPackageDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  packageOrder?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  fee?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(3)
  @Type(() => Number)
  trainingLevelIds?: number[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
