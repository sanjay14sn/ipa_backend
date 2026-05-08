import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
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

  @Get()
  list(@Query() query: ListQueryDto & { status?: string }) {
    const { status, ...rest } = query;
    if (status !== 'Requested' && status !== 'Issued') {
      throw new BadRequestException('status must be Requested or Issued');
    }
    return this.idCard.listByIdStatus(status, rest);
  }

  @Patch(':studentId/issue')
  issue(@Param('studentId', ParseIntPipe) studentId: number) {
    return this.idCard.issueIdCard(studentId);
  }
}
