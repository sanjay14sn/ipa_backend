import { Type } from "class-transformer";
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from "class-validator";

export class PreviousLevelProgressionDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelId: number;

  /** Obtained marks on the fixed 0–100 scale (every level's `totalMarks` is
   *  100) — progression rows never carry total/theory marks. */
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  marks: number;

  @IsDateString()
  completedAt: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  instructorId: number;

  @IsOptional()
  @IsBoolean()
  materialsOrdered?: boolean;

  @IsOptional()
  @IsBoolean()
  previousCertificateDispatched?: boolean;
}

export class EnrollStudentDto {
  @Type(() => Number)
  @IsInt()
  programId: number;

  @Type(() => Number)
  @IsInt()
  levelId: number;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  sex: string;

  @IsString()
  @IsNotEmpty()
  dateOfBirth: string;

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
  @IsBoolean()
  existing?: boolean;

  @IsOptional()
  @IsIn(["Not Requested", "Not Issued", "Requested", "Issued"])
  idIssued?: string;

  @IsOptional()
  @IsDateString()
  idIssueDate?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => PreviousLevelProgressionDto)
  previousLevel?: PreviousLevelProgressionDto;
}
