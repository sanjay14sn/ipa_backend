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
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { StudentService } from '../../../../contexts/students/application/services/student.service';
import { FranchiseOperationalAccessGuard } from '@infra/auth/franchise-operational-access.guard';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { EnrollStudentDto } from '../../../../contexts/students/application/dto/enroll-student.dto';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';

@Controller('student')
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class StudentFranchiseeController {
  constructor(private readonly students: StudentService) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.students.listByFranchise(user.franchiseId, query);
  }

  @Get(':id')
  one(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.students.findByIdForFranchise(id, user.franchiseId);
  }

  @Post()
  enroll(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: EnrollStudentDto,
  ) {
    return this.students.enroll({
      franchiseId: user.franchiseId,
      programId: dto.programId,
      levelId: dto.levelId,
      franchiseeId: user.sub,
      name: dto.name,
      rollNo: dto.rollNo,
      sex: dto.sex,
      dateOfBirth: dto.dateOfBirth,
    });
  }
}

@Controller('admin/student')
@UseGuards(AdminJwtGuard)
export class StudentAdminController {
  constructor(private readonly students: StudentService) {}

  @Get()
  list(@Query() query: ListQueryDto) {
    return this.students.listForAdmin(query);
  }
}

