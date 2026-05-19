import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { ProgramRequestService } from '../application/services/program-request.service';
import { ApproveProgramRequestDto } from '../application/dto/approve-program-request.dto';
import { RejectProgramRequestDto } from '../application/dto/reject-program-request.dto';
import { ListQueryDto } from '@shared/pagination/pagination.dto';

@Controller('admin/program-requests')
@UseGuards(AdminJwtGuard)
export class ProgramRequestAdminController {
  constructor(private readonly programRequests: ProgramRequestService) {}

  @Get()
  list(
    @Query() query: ListQueryDto,
    @CurrentUser() user: AdminJwtPayload,
  ) {
    return this.programRequests.listForAdminPaginated(user, query);
  }

  @Post(':id/approve')
  approve(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ApproveProgramRequestDto,
    @CurrentUser() user: AdminJwtPayload,
  ) {
    return this.programRequests.approveProgramRequest(id, dto, user);
  }

  @Post(':id/reject')
  reject(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectProgramRequestDto,
    @CurrentUser() user: AdminJwtPayload,
  ) {
    return this.programRequests.rejectProgramRequest(id, dto.reason, user);
  }
}
