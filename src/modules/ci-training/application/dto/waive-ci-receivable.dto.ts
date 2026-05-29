import { IsString, MinLength } from "class-validator";

export class WaiveCIReceivableDto {
  @IsString()
  @MinLength(3)
  reason: string;
}
