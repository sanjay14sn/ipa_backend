import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  UseGuards,
} from "@nestjs/common";
import { StudentJwtGuard } from "../../../../infrastructure/auth/student-jwt.guard";
import { CurrentUser } from "../../../../infrastructure/auth/current-user.decorator";
import type { StudentJwtPayload } from "../../../../infrastructure/auth/auth.types";
import { AssignmentService } from "../services/assignment.service";
import { ClassSessionService } from "../services/class-session.service";

@Controller("learning/student")
@UseGuards(StudentJwtGuard)
export class LearningStudentController {
  constructor(
    private readonly assignments: AssignmentService,
    private readonly sessions: ClassSessionService,
  ) {}

  @Get("sessions")
  listSessions(
    @CurrentUser() user: StudentJwtPayload,
    @Query("rollNo") rollNo?: string,
  ) {
    return this.sessions.listForStudent(
      String(user.franchiseId),
      user.sub,
      rollNo,
    );
  }

  @Get("assignments")
  listAssignments(@CurrentUser() user: StudentJwtPayload) {
    return this.assignments.listProgressForFranchise(
      String(user.franchiseId),
      user.sub,
    );
  }

  @Patch("assignments/:id/complete")
  markComplete(
    @CurrentUser() user: StudentJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.assignments.markStudentComplete(
      String(user.franchiseId),
      id,
      user.sub,
      user.sub, // actorId is the student themselves
    );
  }
}
