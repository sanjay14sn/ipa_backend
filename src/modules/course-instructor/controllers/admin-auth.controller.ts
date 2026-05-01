import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { CIService } from '../application/services/ci.service';
import { ApproveCiApplicationDto } from '../application/dto/approve-ci-application.dto';

@Controller('admin/course-instructor')
@UseGuards(AdminJwtGuard)
export class CourseInstructorAdminAuthController {
  constructor(private readonly ci: CIService) {}

  @Get()
  list(@Query() query: ListQueryDto, @CurrentUser() admin: AdminJwtPayload) {
    return this.ci.listAllForAdmin(query, admin);
  }

  @Get(':id')
  getOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() admin: AdminJwtPayload) {
    return this.ci.getForAdmin(id, admin);
  }

  @Patch(':id/approve')
  approve(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: ApproveCiApplicationDto,
  ) {
    return this.ci.adminApprove(id, admin.sub, {
      validFrom: dto.validFrom,
      validUntil: dto.validUntil,
    }, admin);
  }

  @Patch(':id/reject')
  reject(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.adminReject(id, admin.sub, admin);
  }
}
