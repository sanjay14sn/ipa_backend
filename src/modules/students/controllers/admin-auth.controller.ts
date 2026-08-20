import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { PHOTO_UPLOAD_LIMITS } from "../../../shared-kernel/upload/upload-limits";
import type { UploadedPhoto } from "../../../infrastructure/uploads/profile-photo-storage.service";
import { IsDateString } from "class-validator";
import { AdminJwtGuard } from "../../../infrastructure/auth/admin-jwt.guard";
import { SuperAdminGuard } from "../../../infrastructure/auth/super-admin.guard";
import { CurrentUser } from "../../../infrastructure/auth/current-user.decorator";
import type { AdminJwtPayload } from "../../../infrastructure/auth/auth.types";
import { ListQueryDto } from "../../../shared-kernel/pagination/pagination.dto";
import { StudentEnrollmentService } from "../application/services/student-enrollment.service";
import { StudentDeletionService } from "../application/services/student-deletion.service";
import { StudentPhotoService } from "../application/services/student-photo.service";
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
    private readonly photos: StudentPhotoService,
    private readonly deletion: StudentDeletionService,
  ) {}

  @Get()
  list(@Query() query: ListQueryDto, @CurrentUser() user: AdminJwtPayload) {
    return this.enrollment.listForAdmin(query, user);
  }

  /**
   * Full filtered export of the admin roster (page/limit ignored). Takes
   * @Res() to bypass the global ResponseInterceptor so the body is raw CSV,
   * not `{success, data, requestId}`. Declared before ":id" so the static
   * segment wins.
   */
  @Get("export")
  async exportList(
    @Query() query: ListQueryDto,
    @CurrentUser() user: AdminJwtPayload,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.enrollment.exportForAdminCsv(query, user);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="students-export-${stamp}.csv"`,
    );
    // BOM so Excel decodes the body as UTF-8.
    res.send(`\uFEFF${csv}`);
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

  /** Irreversible hard delete — superadmin only, like every aggregate delete. */
  @Delete(":id")
  @UseGuards(SuperAdminGuard)
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.deletion.deleteStudent(id);
  }

  /** No @Body(): the request carries only the file field, so the global
   *  forbidNonWhitelisted pipe has nothing to reject. */
  @Post(":id/photo")
  @UseInterceptors(FileInterceptor("photo", PHOTO_UPLOAD_LIMITS))
  replacePhoto(
    @CurrentUser() user: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @UploadedFile() file?: UploadedPhoto,
  ) {
    return this.photos.replaceForAdmin(id, file ?? {}, user);
  }

  @Delete(":id/photo")
  removePhoto(
    @CurrentUser() user: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.photos.removeForAdmin(id, user);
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
  list(@Query() query: ListQueryDto) {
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
