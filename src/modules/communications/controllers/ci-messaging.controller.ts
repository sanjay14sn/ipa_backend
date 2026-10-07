import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { CiMessagingService } from "../application/services/ci-messaging.service";

@Controller("communications/messages/ci")
@UseGuards(CourseInstructorJwtGuard)
export class CiMessagingController {
  constructor(private readonly chats: CiMessagingService) {}

  private instructorId(user: CourseInstructorJwtPayload): number {
    return Number(user.instructorId ?? user.sub);
  }

  @Get()
  listThreads(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.chats.listThreads(
      String(user.franchiseId),
      this.instructorId(user),
    );
  }

  @Get(":studentId")
  listMessages(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Param("studentId", ParseIntPipe) studentId: number,
  ) {
    return this.chats.listMessages(
      String(user.franchiseId),
      this.instructorId(user),
      studentId,
    );
  }

  @Patch(":studentId/read")
  markRead(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Param("studentId", ParseIntPipe) studentId: number,
  ) {
    return this.chats.markRead(
      String(user.franchiseId),
      this.instructorId(user),
      studentId,
    );
  }

  @Post()
  sendMessage(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body()
    body: {
      studentId: number;
      content: string;
      parentName?: string;
      studentName?: string;
      parentRollNo?: string;
    },
  ) {
    return this.chats.sendMessage(
      String(user.franchiseId),
      this.instructorId(user),
      body,
    );
  }
}
