import { IsBoolean, IsInt, IsOptional, IsString, Min } from "class-validator";

export class UpdateLevelDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  streamId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  programId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  displayOrder?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalMarks?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  passMark?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  durationInMonths?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  ciTrainingLevelId?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
