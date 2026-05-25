import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from "class-validator";

export class CreateLevelDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  code: string;

  @IsInt()
  @Min(1)
  streamId: number;

  @IsInt()
  @Min(1)
  programId: number;

  @IsInt()
  @Min(1)
  displayOrder: number;

  @IsInt()
  @Min(0)
  totalMarks: number;

  @IsInt()
  @Min(0)
  passMark: number;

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
