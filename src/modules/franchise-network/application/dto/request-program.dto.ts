import { IsInt, IsNotEmpty, IsString, Min } from "class-validator";
import { Type } from "class-transformer";

export class RequestProgramDto {
  @IsString()
  @IsNotEmpty()
  franchiseId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  programId: number;
}
