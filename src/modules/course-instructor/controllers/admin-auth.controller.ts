import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Patch,
  Query,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { CIService } from "../application/services/ci.service";
import { ApproveCiApplicationDto } from "../application/dto/approve-ci-application.dto";
import { CheckCiEmailAvailabilityDto } from "../application/dto/check-ci-email-availability.dto";

@Controller("admin/course-instructor")
@UseGuards(AdminJwtGuard)
export class CourseInstructorAdminAuthController {
  constructor(private readonly ci: CIService) {}

  @Get()
  list(@Query() query: ListQueryDto, @CurrentUser() admin: AdminJwtPayload) {
    return this.ci.listAllForAdmin(query, admin);
  }

  @Get("summary")
  listSummary(@Query() query: ListQueryDto) {
    return this.ci.listSummariesForAdmin(query);
  }

  /** Eager-uniqueness probe for the admin CI setup dialog. Before `:id`. */
  @Get("check-availability")
  checkAvailability(@Query() query: CheckCiEmailAvailabilityDto) {
    return this.ci.checkEmailAvailability(query.value, query.excludeId);
  }

  @Get(":id")
  getOne(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.getForAdmin(id, admin);
  }

  @Get(":id/agreement")
  getAgreement(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.getAgreementForAdmin(id, admin);
  }

  @Patch(":id/approve")
  approve(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: ApproveCiApplicationDto,
  ) {
    return this.ci.adminApprove(id, admin.sub, dto.tenure, admin, dto.trainingPlan);
  }

  @Patch(":id/reject")
  reject(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.adminReject(id, admin.sub, admin);
  }

  @Post(":id/resend-credentials-email")
  resendCredentialsEmail(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.adminResendCredentialsEmail(id, admin);
  }
}
