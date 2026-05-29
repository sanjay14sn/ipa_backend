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
 * Franchise users may not change core identity fields (name, dateOfBirth),
 * reassign level/program/stream, change the date of joining, or flip the
 * student's status. Stream is derived from the student's level, so omitting
 * levelId (and programId) also blocks any stream reassignment. The global
 * ValidationPipe runs with `whitelist: true`, so any of these fields a
 * franchisee sends are stripped from the body before reaching the service.
 */
export class UpdateStudentFranchiseDto extends OmitType(UpdateStudentDto, [
  "name",
  "dateOfBirth",
  "levelId",
  "programId",
  "dateOfJoining",
  "status",
] as const) {}
