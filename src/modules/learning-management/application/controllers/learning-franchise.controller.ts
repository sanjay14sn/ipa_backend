import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { FranchiseeJwtGuard } from "../../../../infrastructure/auth/franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "../../../../infrastructure/auth/franchise-operational-access.guard";
import { CurrentUser } from "../../../../infrastructure/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "../../../../infrastructure/auth/auth.types";
import { BookMasterService } from "../services/book-master.service";
import { StudentBatchService } from "../services/student-batch.service";
import { AssignmentService } from "../services/assignment.service";
import { ClassSessionService } from "../services/class-session.service";
import {
  CreateLearningBatchDto,
  UpdateLearningBatchDto,
} from "../dtos/create-learning-batch.dto";
import { CreateLearningAssignmentDto } from "../dtos/create-learning-assignment.dto";
import {
  CreateClassSessionDto,
  UpdateClassSessionDto,
  SaveAttendanceDto,
} from "../dtos/create-class-session.dto";

@Controller("learning/franchise")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class LearningFranchiseController {
  constructor(
    private readonly books: BookMasterService,
    private readonly batches: StudentBatchService,
    private readonly assignments: AssignmentService,
    private readonly sessions: ClassSessionService,
  ) {}

  private franchiseId(user: FranchiseeJwtPayload): string {
    return String(user.franchiseId ?? user.sub);
  }

  @Get("sessions")
  listSessions(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query("day") day?: string,
  ) {
    return this.sessions.list(this.franchiseId(user), day);
  }

  @Get("sessions/:id")
  getSession(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.sessions.getById(this.franchiseId(user), id);
  }

  @Post("sessions")
  createSession(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateClassSessionDto,
  ) {
    return this.sessions.create(this.franchiseId(user), dto, user.sub);
  }

  @Put("sessions/:id")
  updateSession(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateClassSessionDto,
  ) {
    return this.sessions.update(this.franchiseId(user), id, dto, user.sub);
  }

  @Put("sessions/:id/attendance")
  saveAttendance(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: SaveAttendanceDto,
  ) {
    return this.sessions.saveAttendance(this.franchiseId(user), id, dto.roster);
  }

  @Delete("sessions/:id")
  deleteSession(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.sessions.remove(this.franchiseId(user), id);
  }

  @Get("books")
  listBooks(
    @Query("levelId") levelIdRaw?: string,
    @Query("search") search?: string,
  ) {
    const levelId =
      levelIdRaw != null && levelIdRaw !== ""
        ? Number(levelIdRaw)
        : undefined;
    return this.books.listCatalogForFranchise({
      levelId: Number.isFinite(levelId) ? levelId : undefined,
      search,
    });
  }

  @Get("books/:id")
  getBook(@Param("id", ParseIntPipe) id: number) {
    return this.books.getById(id);
  }

  @Get("batches")
  listBatches(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query("activeOnly") activeOnly?: string,
  ) {
    return this.batches.list(
      this.franchiseId(user),
      activeOnly === "true",
    );
  }

  @Get("batches/:id")
  getBatch(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.batches.getById(this.franchiseId(user), id);
  }

  @Post("batches")
  createBatch(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateLearningBatchDto,
  ) {
    return this.batches.create(this.franchiseId(user), dto, user.sub);
  }

  @Put("batches/:id")
  updateBatch(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateLearningBatchDto,
  ) {
    return this.batches.update(this.franchiseId(user), id, dto, user.sub);
  }

  @Patch("batches/:id/deactivate")
  deactivateBatch(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.batches.deactivate(this.franchiseId(user), id, user.sub);
  }

  @Delete("batches/:id")
  deleteBatch(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.batches.remove(this.franchiseId(user), id);
  }

  @Get("assignments")
  listAssignments(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query("status") status?: string,
    @Query("bookId") bookIdRaw?: string,
    @Query("studentId") studentIdRaw?: string,
    @Query("batchId") batchIdRaw?: string,
  ) {
    return this.assignments.listForFranchise(this.franchiseId(user), {
      status,
      bookId: bookIdRaw ? Number(bookIdRaw) : undefined,
      studentId: studentIdRaw ? Number(studentIdRaw) : undefined,
      batchId: batchIdRaw ? Number(batchIdRaw) : undefined,
    });
  }

  @Get("assignments/progress")
  listProgress(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query("studentId") studentIdRaw?: string,
  ) {
    return this.assignments.listProgressForFranchise(
      this.franchiseId(user),
      studentIdRaw ? Number(studentIdRaw) : undefined,
    );
  }

  @Get("assignments/:id")
  getAssignment(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.assignments.getById(this.franchiseId(user), id);
  }

  @Post("assignments")
  createAssignment(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateLearningAssignmentDto,
  ) {
    return this.assignments.create(this.franchiseId(user), dto, user.sub);
  }

  @Patch("assignments/:id/cancel")
  cancelAssignment(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.assignments.cancel(this.franchiseId(user), id, user.sub);
  }

  @Delete("assignments/:id")
  deleteAssignment(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.assignments.remove(this.franchiseId(user), id);
  }

  @Patch("assignments/:id/students/:studentId/complete")
  markComplete(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Param("studentId", ParseIntPipe) studentId: number,
  ) {
    return this.assignments.markStudentComplete(
      this.franchiseId(user),
      id,
      studentId,
      user.sub,
    );
  }
}
