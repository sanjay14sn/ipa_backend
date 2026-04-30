import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { FranchiseNetworkService } from '../../franchise-network/application/services/franchise-network.service';
import { SetFranchiseTermsDto } from '../../franchise-network/application/dto/set-franchise-terms.dto';
import { ApproveFranchiseDto } from '../application/dto/approve-franchise.dto';
import { RejectFranchiseDto } from '../application/dto/reject-franchise.dto';
import { FranchiseOnboardingService } from '../application/services/franchise-onboarding.service';

@Controller('admin/franchise')
@UseGuards(AdminJwtGuard)
export class FranchiseOnboardingAdminAuthController {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly onboarding: FranchiseOnboardingService,
  ) {}

  @Get('applications')
  listApplications(@Query() query: ListQueryDto) {
    return this.franchiseNetwork.listApplicationsForAdmin(query);
  }

  @Get('all')
  listAll(@Query() query: ListQueryDto) {
    return this.franchiseNetwork.listAllForAdmin(query);
  }

  @Get('by-franchisee')
  listFranchiseTable(@Query() query: ListQueryDto) {
    return this.franchiseNetwork.listFranchiseesWithFranchises(query);
  }

  @Get(':id')
  getApplication(@Param('id') id: string) {
    return this.franchiseNetwork.getApplicationDetailForAdmin(id);
  }

  @Post(':id/set-terms')
  setTerms(
    @Param('id') id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: SetFranchiseTermsDto,
  ) {
    return this.franchiseNetwork.setPayrollTerms(id, dto, admin.sub);
  }

  @Post(':id/approve')
  approve(
    @Param('id') id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: ApproveFranchiseDto,
  ) {
    return this.franchiseNetwork.approveFranchise(id, admin.sub, dto.programId);
  }

  @Post(':id/reject')
  reject(
    @Param('id') id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: RejectFranchiseDto,
  ) {
    return this.onboarding.rejectFranchise(id, admin.sub, dto.reason);
  }

  @Post(':id/suspend')
  suspend(@Param('id') id: string, @CurrentUser() admin: AdminJwtPayload) {
    return this.franchiseNetwork.suspendFranchise(id, admin.sub);
  }
}
