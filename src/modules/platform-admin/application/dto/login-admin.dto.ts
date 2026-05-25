import { IsNotEmpty, IsString } from "class-validator";

export class LoginAdminDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  password: string;
}
