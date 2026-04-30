import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { BillingReadFacade } from '../application/services/billing-read.facade';

@Controller('admin/billing')
@UseGuards(AdminJwtGuard)
export class BillingAdminAuthController {
  constructor(private readonly billing: BillingReadFacade) {}

  @Get('payment')
  listPayments(@Query() query: ListQueryDto) {
    return this.billing.listAdminPayments(query);
  }
}
