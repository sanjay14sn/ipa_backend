import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { FranchiseOperationalAccessGuard } from '@infra/auth/franchise-operational-access.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { CIService } from '../application/services/ci.service';
import { CreateCiApplicationDto } from '../application/dto/create-ci-application.dto';

@Controller('course-instructor')
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class CourseInstructorFranchiseeAuthController {
  constructor(private readonly ci: CIService) {}

  @Get()
  list(@CurrentUser() user: FranchiseeJwtPayload, @Query() query: ListQueryDto) {
    return this.ci.listForFranchise(user.franchiseId, query);
  }

  @Post()
  apply(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateCiApplicationDto,
  ) {
    return this.ci.createApplication({
      franchiseId: user.franchiseId,
      franchiseeId: user.sub,
      programId: dto.programId,
      name: dto.name,
      dob: dto.dob,
      phone: dto.phone,
      email: dto.email,
      address: dto.address,
      city: dto.city,
      bloodGroup: dto.bloodGroup,
      education: dto.education,
      occupation: dto.occupation,
      reference: dto.reference,
    });
  }

  @Get(':id')
  getOne(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ci.getForFranchise(id, user.franchiseId);
  }

  @Get(':id/onboarding-status')
  onboardingStatus(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ci.getOnboardingStatusForFranchise(id, user.franchiseId);
  }
}
