import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from "class-validator";

export class CreateCiTrainingLevelDto {
  @IsInt()
  @Min(1)
  programId: number;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  code: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(1)
  durationInDays: number;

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

  @IsInt()
  @Min(1)
  displayOrder: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
