import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt } from 'class-validator';
import { CourseInstructorJwtGuard } from '@infra/auth/course-instructor-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { CourseInstructorJwtPayload } from '@infra/auth/auth.types';
import { CITrainingService } from '../application/services/ci-training.service';

class PurchasePackageDto {
  @IsArray()
  @ArrayMinSize(1)
  @Type(() => Number)
  @IsInt({ each: true })
  packageIds: number[];
}

@Controller('ci/training')
@UseGuards(CourseInstructorJwtGuard)
export class CITrainingCiAuthController {
  constructor(private readonly training: CITrainingService) {}

  @Get('packages')
  packages(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.training.listTrainingPackagesForInstructor(user.instructorId);
  }

  @Post('purchase/initiate')
  initiatePurchase(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: PurchasePackageDto,
  ) {
    return this.training.initiatePackagePurchase({
      instructorId: user.instructorId,
      packageIds: dto.packageIds,
    });
  }

  @Get('progress')
  progress(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.training.getTrainingProgress(user.instructorId);
  }

  @Get('upcoming')
  upcoming(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.training.getUpcomingTraining(user.instructorId);
  }
}

