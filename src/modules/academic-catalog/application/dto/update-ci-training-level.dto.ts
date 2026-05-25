import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from "class-validator";

export class UpdateCiTrainingLevelDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  durationInDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  fee?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  theoryTotalMarks?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  theoryPassMark?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  practicalTotalMarks?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  practicalPassMark?: number | null;

  @IsOptional()
  @IsBoolean()
  practicalMarksRequired?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
