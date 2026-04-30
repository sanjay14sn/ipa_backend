import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginFranchiseeDto {
  @IsEmail()
  email: string;

  @IsString()
  @IsNotEmpty()
  password: string;
}
