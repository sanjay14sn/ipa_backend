import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { AdminCISetupService } from '../../application/services/admin-ci-setup.service';
import { SetupExistingCIDto } from '../../application/dto/setup-existing-ci.dto';

@Controller('admin/ci-setup')
@UseGuards(AdminJwtGuard)
export class AdminCISetupController {
  constructor(private readonly service: AdminCISetupService) {}

  @Post('existing')
  setupExisting(
    @Body() dto: SetupExistingCIDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.service.setupExisting(dto, admin);
  }
}
