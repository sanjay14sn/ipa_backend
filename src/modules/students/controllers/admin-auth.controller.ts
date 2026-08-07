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
} from "@nestjs/common";
import { IsDateString } from "class-validator";
import { AdminJwtGuard } from "../../../infrastructure/auth/admin-jwt.guard";
import { CurrentUser } from "../../../infrastructure/auth/current-user.decorator";
import type { AdminJwtPayload } from "../../../infrastructure/auth/auth.types";
import { ListQueryDto } from "../../../shared-kernel/pagination/pagination.dto";
import { StudentEnrollmentService } from "../application/services/student-enrollment.service";
import { StudentIdCardService } from "../application/services/student-id-card.service";
import { StudentLifecycleService } from "../application/services/student-lifecycle.service";
import { UpdateStudentDto } from "../application/dto/update-student.dto";
import { BulkDispatchIdCardsDto } from "../application/dto/bulk-dispatch-id-cards.dto";

class LifecycleDateDto {
  @IsDateString()
  extendedUntil!: string;
}

@Controller("admin/student")
@UseGuards(AdminJwtGuard)
export class StudentAdminController {
  constructor(
    private readonly enrollment: StudentEnrollmentService,
    private readonly lifecycle: StudentLifecycleService,
  ) {}

  @Get()
  list(@Query() query: ListQueryDto, @CurrentUser() user: AdminJwtPayload) {
    return this.enrollment.listForAdmin(query, user);
  }

  @Get("lifecycle")
  listLifecycle(@Query() query: ListQueryDto) {
    return this.lifecycle.listForAdmin(query);
  }

  @Post("lifecycle/run-invalidation")
  runLifecycleInvalidation() {
    return this.lifecycle.runDailyInvalidation(new Date());
  }

  @Patch(":id/lifecycle/extend")
  extendLifecycle(
    @CurrentUser() user: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: LifecycleDateDto,
  ) {
    return this.lifecycle.extendStudent(id, dto.extendedUntil, user.sub);
  }

  @Patch(":id/lifecycle/reactivate")
  reactivateLifecycle(
    @CurrentUser() user: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: LifecycleDateDto,
  ) {
    return this.lifecycle.reactivateStudent(id, dto.extendedUntil, user.sub);
  }

  @Get(":id/lifecycle")
  studentLifecycle(@Param("id", ParseIntPipe) id: number) {
    return this.lifecycle.getLifecycleForAdmin(id);
  }

  @Get(":id")
  one(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AdminJwtPayload,
  ) {
    return this.enrollment.findById(id, user);
  }

  @Patch(":id")
  update(
    @CurrentUser() user: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateStudentDto,
  ) {
    return this.enrollment.updateForAdmin(id, dto, user.sub);
  }
}

@Controller("admin/id-card")
@UseGuards(AdminJwtGuard)
export class IdCardAdminController {
  constructor(private readonly idCard: StudentIdCardService) {}

  @Get("summary")
  listSummaries(@Query() query: ListQueryDto) {
    return this.idCard.listIdCardSummaries(query);
  }

  @Post("bulk-dispatch")
  bulkDispatchIdCards(@Body() dto: BulkDispatchIdCardsDto) {
    return this.idCard.bulkDispatchIdCards(dto.studentIds ?? [], dto.orderId);
  }

  @Get()
  list(@Query() query: ListQueryDto & { status?: string }) {
    const { status, ...rest } = query;
    if (!status?.trim()) {
      throw new BadRequestException(
        "status is required (Requested, Issued, or all)",
      );
    }
    const norm = status.trim().toLowerCase();
    if (norm === "all") {
      return this.idCard.listByIdStatusesForAdmin(
        ["Requested", "Issued"],
        rest,
      );
    }
    if (norm !== "requested" && norm !== "issued") {
      throw new BadRequestException("status must be Requested, Issued, or all");
    }
    const st = norm === "requested" ? "Requested" : "Issued";
    return this.idCard.listByIdStatus(st, rest);
  }

  @Patch(":studentId/issue")
  issue(@Param("studentId", ParseIntPipe) studentId: number) {
    return this.idCard.issueIdCard(studentId);
  }
}
