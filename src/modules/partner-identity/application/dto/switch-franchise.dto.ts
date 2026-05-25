import { IsNotEmpty, IsString } from "class-validator";

export class SwitchFranchiseDto {
  @IsString()
  @IsNotEmpty()
  franchiseId: string;
}
