import { Type } from "class-transformer";
import { IsArray, IsInt, Min } from "class-validator";

export class SetCiTrainingStudentLevelsDto {
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Type(() => Number)
  levelIds: number[];

  @IsInt()
  @Min(1)
  @Type(() => Number)
  programId: number;
}
