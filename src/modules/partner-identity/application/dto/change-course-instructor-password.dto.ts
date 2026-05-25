import { IsString, MinLength } from "class-validator";

export class ChangeCourseInstructorPasswordDto {
  @IsString()
  currentPassword: string;

  @IsString()
  @MinLength(8)
  newPassword: string;
}
