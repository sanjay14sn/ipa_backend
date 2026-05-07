import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class ApproveCiTrainingPackageDto {
  @IsString()
  name: string;

  @IsString()
  code: string;

  @IsOptional()
  @IsString()
  description?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  packageOrder: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee: number;

  @IsArray()
  @ArrayMinSize(1)
  @Type(() => Number)
  @IsInt({ each: true })
  trainingLevelIds: number[];
}

export class ApproveCiApplicationDto {
  @IsDateString()
  validFrom: string;

  @IsDateString()
  validUntil: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ApproveCiTrainingPackageDto)
  trainingPackages: ApproveCiTrainingPackageDto[];
}
