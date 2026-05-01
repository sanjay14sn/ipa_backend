import { IsEmail, IsString } from 'class-validator';

export class LoginCourseInstructorDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}

