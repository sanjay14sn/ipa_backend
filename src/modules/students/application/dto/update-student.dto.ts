import { OmitType } from "@nestjs/mapped-types";
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from "class-validator";

export class UpdateStudentDto {
  @IsOptional()
  @IsInt()
  programId?: number;

  @IsOptional()
  @IsInt()
  levelId?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  sex?: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  fatherName?: string;

  @IsOptional()
  @IsString()
  fatherOccupation?: string;

  @IsOptional()
  @IsString()
  fatherQualification?: string;

  @IsOptional()
  @IsString()
  motherName?: string;

  @IsOptional()
  @IsString()
  motherOccupation?: string;

  @IsOptional()
  @IsString()
  motherQualification?: string;

  @IsOptional()
  @IsString()
  residentialAddress?: string;

  @IsOptional()
  @IsString()
  fatherContactNo?: string;

  @IsOptional()
  @IsString()
  motherContactNo?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  standard?: string;

  @IsOptional()
  @IsDateString()
  dateOfJoining?: string;

  @IsOptional()
  @IsIn(["active", "inactive"])
  status?: "active" | "inactive";
}

/**
 * Franchise users may not change core identity fields (name, dateOfBirth)
 * or reassign level/program directly. OmitType produces a 400 if those
 * fields are sent.
 */
export class UpdateStudentFranchiseDto extends OmitType(UpdateStudentDto, [
  "name",
  "dateOfBirth",
  "levelId",
  "programId",
] as const) {}
