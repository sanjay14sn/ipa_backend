import { IsEmail, IsOptional, IsString, ValidateIf } from "class-validator";

export class LoginCourseInstructorDto {
  @ValidateIf((_, value) => typeof value === "string" && value.trim().length > 0)
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  mobile?: string;

  @IsString()
  password: string;
}
