import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from "class-validator";
import { Type } from "class-transformer";
import { FranchiseType } from "@shared/enums/domain.enums";

export class ApplyForFranchiseDto {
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

  @Type(() => Number)
  @IsInt()
  programId: number;
}
