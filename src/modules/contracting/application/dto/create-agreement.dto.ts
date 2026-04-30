import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { AgreementType } from '@shared/enums/domain.enums';

export class CreateAgreementDto {
  @IsEnum(AgreementType)
  type: AgreementType;

  @IsString()
  @IsNotEmpty()
  franchiseId: string;

  @Type(() => Number)
  @IsInt()
  franchiseeId: number;

  @Type(() => Number)
  @IsInt()
  programId: number;

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
