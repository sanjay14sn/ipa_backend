import { IsString, MinLength } from "class-validator";

export class WaiveReceivableItemDto {
  @IsString()
  @MinLength(3)
  reason: string;
}
