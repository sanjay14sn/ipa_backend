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
import { AdminJwtGuard } from "../../../../infrastructure/auth/admin-jwt.guard";
import { SuperAdminGuard } from "../../../../infrastructure/auth/super-admin.guard";
import { CurrentUser } from "../../../../infrastructure/auth/current-user.decorator";
import type { AdminJwtPayload } from "../../../../infrastructure/auth/auth.types";
import { BookMasterService } from "../services/book-master.service";
import { AssignmentService } from "../services/assignment.service";
import {
  CreateLearningBookDto,
  UpdateLearningBookDto,
} from "../dtos/create-learning-book.dto";

@Controller("learning/admin/books")
@UseGuards(AdminJwtGuard, SuperAdminGuard)
export class LearningBookAdminController {
  constructor(
    private readonly books: BookMasterService,
    private readonly assignments: AssignmentService,
  ) {}

  @Get()
  list(@Query("includeInactive") includeInactive?: string) {
    return this.books.list(includeInactive !== "false");
  }

  @Get("progress")
  listProgress(
    @Query("franchiseId") franchiseId?: string,
    @Query("status") status?: string,
  ) {
    return this.assignments.listProgressForAdmin({ franchiseId, status });
  }

  @Get(":id")
  getOne(@Param("id", ParseIntPipe) id: number) {
    return this.books.getById(id);
  }

  @Post()
  create(
    @Body() dto: CreateLearningBookDto,
    @CurrentUser() user: AdminJwtPayload,
  ) {
    return this.books.create(dto, user.sub);
  }

  @Put(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateLearningBookDto,
    @CurrentUser() user: AdminJwtPayload,
  ) {
    return this.books.update(id, dto, user.sub);
  }

  @Patch(":id/deactivate")
  deactivate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AdminJwtPayload,
  ) {
    return this.books.deactivate(id, user.sub);
  }

  @Patch(":id/activate")
  activate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AdminJwtPayload,
  ) {
    return this.books.activate(id, user.sub);
  }

  @Delete(":id")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.books.remove(id);
  }
}
