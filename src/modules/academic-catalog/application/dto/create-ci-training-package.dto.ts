import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateCiTrainingPackageDto {
  @Type(() => Number)
  @IsInt()
  programId: number;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  code: string;

  @IsOptional()
  @IsString()
  description?: string;

  @Type(() => Number)
  @IsInt()
  packageOrder: number;

  @Type(() => Number)
  @IsNumber()
  fee: number;

  @IsArray()
  @ArrayMinSize(3)
  @Type(() => Number)
  trainingLevelIds: number[];
}

