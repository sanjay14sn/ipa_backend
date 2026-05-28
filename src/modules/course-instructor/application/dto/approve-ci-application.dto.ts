import { IsInt, Min } from "class-validator";
import { Type } from "class-transformer";

export class ApproveCiApplicationDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure: number;
}
