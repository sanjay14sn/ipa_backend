import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from "class-validator";

export class StudentCertificateEntryDto {
  @Type(() => Number)
  @IsInt()
  studentId: number;

  /** Marks are on a fixed 0–100 scale. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  marksObtained?: number;

  @IsDateString()
  completionDate: string;
}

export class CertificateRequestGroupDto {
  @Type(() => Number)
  @IsInt()
  programId: number;

  @Type(() => Number)
  @IsInt()
  levelId: number;

  @Type(() => Number)
  @IsInt()
  courseInstructorId: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StudentCertificateEntryDto)
  students: StudentCertificateEntryDto[];
}

export class BulkCertificateRequestDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CertificateRequestGroupDto)
  groups: CertificateRequestGroupDto[];
}
