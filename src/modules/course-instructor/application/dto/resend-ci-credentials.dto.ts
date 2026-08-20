import { IsString, MaxLength, MinLength } from "class-validator";

/** Reissue body: the admin types the new password (no auto-generation). */
export class ResendCiCredentialsDto {
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}
