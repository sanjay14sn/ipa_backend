import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
  IsBoolean,
} from 'class-validator';

export class SetupExistingCIReceivableDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelFrom: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelTo: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee: number;

  @IsOptional()
  @IsString()
  label?: string;

  @IsBoolean()
  paid: boolean;
}

export class SetupExistingCICIDto {
  @IsString() @IsNotEmpty() name: string;
  @IsDateString() dob: string;
  @IsString() @IsNotEmpty() phone: string;
  @IsEmail() email: string;
  @IsString() @IsNotEmpty() address: string;
  @IsString() @IsNotEmpty() city: string;
  @IsOptional() @IsString() state?: string;
  @IsString() @IsNotEmpty() bloodGroup: string;
  @IsString() @IsNotEmpty() education: string;
  @IsString() @IsNotEmpty() occupation: string;
  @IsString() @IsNotEmpty() reference: string;
}

export class SetupExistingCIValidityDto {
  @IsDateString() validFrom: string;
  @IsDateString() validUntil: string;
}

export class SetupExistingCIDto {
  @IsString() @IsNotEmpty() franchiseId: string;
  @IsInt() @Min(1) programId: number;

  @ValidateNested() @Type(() => SetupExistingCICIDto)
  ci: SetupExistingCICIDto;

  @ValidateNested() @Type(() => SetupExistingCIValidityDto)
  validity: SetupExistingCIValidityDto;

  @IsDateString() agreementSignedAt: string;

  @IsOptional() @IsInt() @Min(1)
  completedThrough: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SetupExistingCIReceivableDto)
  receivables?: SetupExistingCIReceivableDto[];
}

export interface SetupExistingCIResult {
  courseInstructorId: number;
  instructorCode: string;
  agreementId: number;
}
