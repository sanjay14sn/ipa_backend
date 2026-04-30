import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { PublicFranchiseApplicationDto } from '../application/dto/public-franchise-application.dto';
import { FranchiseOnboardingService } from '../application/services/franchise-onboarding.service';

@Controller('franchisee')
export class FranchiseOnboardingPublicController {
  constructor(private readonly onboarding: FranchiseOnboardingService) {}

  @Post('apply')
  @HttpCode(HttpStatus.CREATED)
  submitPublicApplication(@Body() dto: PublicFranchiseApplicationDto) {
    return this.onboarding.submitPublicApplication(dto);
  }
}
