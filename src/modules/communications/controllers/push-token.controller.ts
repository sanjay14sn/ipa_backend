import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { StudentJwtGuard } from "@infra/auth/student-jwt.guard";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type {
  CourseInstructorJwtPayload,
  StudentJwtPayload,
} from "@infra/auth/auth.types";
import { PushTokenService } from "../application/services/push-token.service";

export class RegisterPushTokenDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(20)
  @MaxLength(4096)
  token: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  platform?: string;
}

@Controller("communications/push-tokens")
export class PushTokenController {
  constructor(private readonly pushTokens: PushTokenService) {}

  @Post("student")
  @UseGuards(StudentJwtGuard)
  registerStudent(
    @CurrentUser() user: StudentJwtPayload,
    @Body() dto: RegisterPushTokenDto,
  ) {
    return this.pushTokens.register({
      recipientType: "student",
      recipientId: Number(user.sub),
      token: dto.token,
      platform: dto.platform,
    });
  }

  @Post("instructor")
  @UseGuards(CourseInstructorJwtGuard)
  registerInstructor(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: RegisterPushTokenDto,
  ) {
    return this.pushTokens.register({
      recipientType: "course-instructor",
      recipientId: Number(user.instructorId ?? user.sub),
      token: dto.token,
      platform: dto.platform,
    });
  }
}
