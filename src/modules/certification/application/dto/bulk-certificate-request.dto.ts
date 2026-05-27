import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  ValidateNested,
} from "class-validator";

export class StudentCertificateEntryDto {
  @Type(() => Number)
  @IsInt()
  studentId: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  marksObtained?: number;

  // `totalMarks` is intrinsic to the Level — no longer accepted per student.
}

export class BulkCertificateRequestDto {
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
