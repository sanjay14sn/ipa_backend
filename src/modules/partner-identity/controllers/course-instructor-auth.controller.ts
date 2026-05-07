import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { IsString, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { CourseInstructorJwtGuard } from '@infra/auth/course-instructor-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import {
  COOKIE_CI_REFRESH,
  CourseInstructorJwtPayload,
} from '@infra/auth/auth.types';
import { CourseInstructorAuthService } from '../application/services/course-instructor-auth.service';

class ChangePasswordDto {
  @IsString()
  currentPassword: string;

  @IsString()
  @MinLength(8)
  newPassword: string;
}

@Controller('ci')
@UseGuards(CourseInstructorJwtGuard)
export class PartnerIdentityCourseInstructorAuthController {
  constructor(private readonly auth: CourseInstructorAuthService) {}

  @Post('logout')
  logout(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = req.cookies?.[COOKIE_CI_REFRESH] as
      | string
      | undefined;
    return this.auth.logout(user, res, refreshToken);
  }

  @Get('me')
  me(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.auth.me(user);
  }

  @Post('change-password')
  changePassword(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.auth.changePassword(
      user.instructorId,
      dto.currentPassword,
      dto.newPassword,
    );
  }
}

