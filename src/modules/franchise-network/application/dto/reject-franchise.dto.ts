import { IsNotEmpty, IsString } from "class-validator";

export class RejectFranchiseDto {
  @IsString()
  @IsNotEmpty()
  reason: string;
}
