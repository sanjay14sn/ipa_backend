import { Type } from "class-transformer";
import {
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  IsDefined,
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

  @IsString()
  @IsNotEmpty()
  dob: string;

  @IsOptional()
  @IsString()
  bloodGroup?: string;

  @IsOptional()
  @IsString()
  communicationAddress?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  pincode?: string;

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
  @ArrayMaxSize(1, { message: "Select exactly one program" })
  @IsInt({ each: true })
  programIds: number[];
}

export class PublicFranchiseApplicationDto {
  // @ValidateNested skips absent properties — @IsDefined makes a missing
  // object a 400 instead of a service-level TypeError (public endpoint).
  @IsDefined()
  @ValidateNested()
  @Type(() => PublicFranchiseeApplyDto)
  franchisee: PublicFranchiseeApplyDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => PublicFranchiseApplyDto)
  franchise: PublicFranchiseApplyDto;
}
