import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import { FranchiseType } from "@shared/enums/domain.enums";

export class PublicFranchiseeApplyDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  /** ISO date string (YYYY-MM-DD) */
  @IsString()
  @IsNotEmpty()
  dob: string;

  @IsOptional()
  @IsString()
  bloodGroup?: string;

  @IsOptional()
  @IsString()
  communicationAddress?: string;

  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsEmail()
  @IsNotEmpty()
  mail: string;

  @IsOptional()
  @IsString()
  education?: string;

  @IsOptional()
  @IsString()
  occupation?: string;

  @IsOptional()
  @IsString()
  reference?: string;
}

export class PublicFranchiseApplyDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEnum(FranchiseType)
  type: FranchiseType;

  @IsString()
  @IsNotEmpty()
  city: string;

  @IsString()
  @IsNotEmpty()
  state: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  pincode?: string;

  @IsArray()
  @ArrayMinSize(1, { message: "Select at least one program" })
  @IsInt({ each: true })
  programIds: number[];
}

export class PublicFranchiseApplicationDto {
  @ValidateNested()
  @Type(() => PublicFranchiseeApplyDto)
  franchisee: PublicFranchiseeApplyDto;

  @ValidateNested()
  @Type(() => PublicFranchiseApplyDto)
  franchise: PublicFranchiseApplyDto;
}
