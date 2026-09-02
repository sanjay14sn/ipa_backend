import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  UseGuards,
} from "@nestjs/common";
import { StudentJwtGuard } from "../../../../infrastructure/auth/student-jwt.guard";
import { CurrentUser } from "../../../../infrastructure/auth/current-user.decorator";
import type { StudentJwtPayload } from "../../../../infrastructure/auth/auth.types";
import { AssignmentService } from "../services/assignment.service";

@Controller("learning/student")
@UseGuards(StudentJwtGuard)
export class LearningStudentController {
  constructor(private readonly assignments: AssignmentService) {}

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
