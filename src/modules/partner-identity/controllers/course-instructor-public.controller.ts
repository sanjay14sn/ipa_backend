import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { ErrorException } from '@shared/errors/error-exception';
import { COOKIE_CI_REFRESH } from '@infra/auth/auth.types';
import { LoginCourseInstructorDto } from '../application/dto/login-course-instructor.dto';
import { CourseInstructorAuthService } from '../application/services/course-instructor-auth.service';

@Controller('ci')
export class PartnerIdentityCourseInstructorPublicController {
  constructor(private readonly auth: CourseInstructorAuthService) {}

  @Post('login')
  login(
    @Body() dto: LoginCourseInstructorDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(dto, res);
  }

  @Post('refresh')
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body('refreshToken') bodyRefresh?: string,
  ) {
    const token =
      (req.cookies?.[COOKIE_CI_REFRESH] as string | undefined) ?? bodyRefresh;
    if (!token) throw new ErrorException('UNAUTHORIZED', 'Missing refresh');
    return this.auth.refresh(token, res);
  }
}

