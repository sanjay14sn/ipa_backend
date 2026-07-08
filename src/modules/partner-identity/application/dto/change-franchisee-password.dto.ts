import { IsString, MinLength } from "class-validator";

export class ChangeFranchiseePasswordDto {
  @IsString()
  currentPassword: string;

  @IsString()
  @MinLength(8)
  newPassword: string;
}
