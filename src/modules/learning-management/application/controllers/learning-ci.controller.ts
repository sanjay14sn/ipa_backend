import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { CourseInstructorJwtGuard } from "../../../../infrastructure/auth/course-instructor-jwt.guard";
import { CurrentUser } from "../../../../infrastructure/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "../../../../infrastructure/auth/auth.types";
import { StudentBatchService } from "../services/student-batch.service";
import { ClassSessionService } from "../services/class-session.service";
import {
  CreateClassSessionDto,
  SaveAttendanceDto,
  UpdateClassSessionDto,
} from "../dtos/create-class-session.dto";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";

@Controller("learning/ci")
@UseGuards(CourseInstructorJwtGuard)
export class LearningCiController {
  constructor(
    private readonly batches: StudentBatchService,
    private readonly sessions: ClassSessionService,
  ) {}

  private franchiseId(user: CourseInstructorJwtPayload): string {
    return String(user.franchiseId);
  }

  private instructorId(user: CourseInstructorJwtPayload): number {
    return Number(user.instructorId ?? user.sub);
  }

  private async instructorScope(user: CourseInstructorJwtPayload) {
    const instructorId = this.instructorId(user);
    const [ci, assigned] = await Promise.all([
      CourseInstructor.findByPk(instructorId, { attributes: ["name"] }),
      this.batches.listForInstructor(this.franchiseId(user), instructorId, true),
    ]);
    return {
      instructorName: ci?.name ?? null,
      assignedBatchIds: assigned.map((batch) => Number(batch.id)),
      assignedBatchNames: assigned.map((batch) => String(batch.name ?? "")),
    };
  }

  @Get("sessions")
  async listSessions(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Query("day") day?: string,
  ) {
    const scope = await this.instructorScope(user);
    return this.sessions.listForInstructor(this.franchiseId(user), {
      ...scope,
      day,
    });
  }

  @Post("sessions")
  async createSession(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: CreateClassSessionDto,
  ) {
    const scope = await this.instructorScope(user);
    if (dto.batchId != null && !scope.assignedBatchIds.includes(Number(dto.batchId))) {
      throw new ForbiddenException("This batch is not assigned to you");
    }
    dto.instructorName =
      dto.instructorName?.trim() || scope.instructorName || "Course Instructor";
    return this.sessions.create(
      this.franchiseId(user),
      dto,
      this.instructorId(user),
    );
  }

  @Put("sessions/:id")
  async updateSession(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateClassSessionDto,
  ) {
    const session = await this.sessions.getById(this.franchiseId(user), id);
    this.sessions.assertInstructorAccess(
      session,
      await this.instructorScope(user),
    );
    if (dto.instructorName == null || !dto.instructorName.trim()) {
      dto.instructorName = (await this.instructorScope(user)).instructorName ?? session.instructorName;
    }
    return this.sessions.update(
      this.franchiseId(user),
      id,
      dto,
      this.instructorId(user),
    );
  }

  @Get("sessions/:id")
  async getSession(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    const session = await this.sessions.getById(this.franchiseId(user), id);
    this.sessions.assertInstructorAccess(session, await this.instructorScope(user));
    return session;
  }

  @Put("sessions/:id/attendance")
  async saveAttendance(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: SaveAttendanceDto,
  ) {
    const session = await this.sessions.getById(this.franchiseId(user), id);
    this.sessions.assertInstructorAccess(session, await this.instructorScope(user));
    return this.sessions.saveAttendance(this.franchiseId(user), id, dto.roster);
  }

  @Get("batches")
  listBatches(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.batches.listForInstructor(
      this.franchiseId(user),
      this.instructorId(user),
      true,
    );
  }
}
