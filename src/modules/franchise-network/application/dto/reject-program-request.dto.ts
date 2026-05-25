import { IsNotEmpty, IsString } from "class-validator";

export class RejectProgramRequestDto {
  @IsString()
  @IsNotEmpty()
  reason: string;
}
