import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '../../../infrastructure/auth/admin-jwt.guard';
import { ListQueryDto } from '../../../shared-kernel/pagination/pagination.dto';
import { StudentEnrollmentService } from '../application/services/student-enrollment.service';
import { StudentIdCardService } from '../application/services/student-id-card.service';

@Controller('admin/student')
@UseGuards(AdminJwtGuard)
export class StudentAdminController {
  constructor(private readonly enrollment: StudentEnrollmentService) {}

  @Get()
  list(@Query() query: ListQueryDto) {
    return this.enrollment.listForAdmin(query);
  }

  @Get(':id')
  one(@Param('id', ParseIntPipe) id: number) {
    return this.enrollment.findById(id);
  }
}

@Controller('admin/id-card')
@UseGuards(AdminJwtGuard)
export class IdCardAdminController {
  constructor(private readonly idCard: StudentIdCardService) {}

  @Get('summary')
  listSummaries(@Query() query: ListQueryDto) {
    return this.idCard.listIdCardSummaries(query);
  }

  @Post('bulk-dispatch')
  bulkDispatchIdCards(@Body() dto: { studentIds: number[]; orderId?: number }) {
    return this.idCard.bulkDispatchIdCards(dto.studentIds ?? [], dto.orderId);
  }

  @Get()
  list(@Query() query: ListQueryDto & { status?: string }) {
    const { status, ...rest } = query;
    if (!status?.trim()) {
      throw new BadRequestException('status is required (Requested, Issued, or all)');
    }
    const norm = status.trim().toLowerCase();
    if (norm === 'all') {
      return this.idCard.listByIdStatusesForAdmin(['Requested', 'Issued'], rest);
    }
    if (norm !== 'requested' && norm !== 'issued') {
      throw new BadRequestException('status must be Requested, Issued, or all');
    }
    const st = norm === 'requested' ? 'Requested' : 'Issued';
    return this.idCard.listByIdStatus(st, rest);
  }

  @Patch(':studentId/issue')
  issue(@Param('studentId', ParseIntPipe) studentId: number) {
    return this.idCard.issueIdCard(studentId);
  }
}
