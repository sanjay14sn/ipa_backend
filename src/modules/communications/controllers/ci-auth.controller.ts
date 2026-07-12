import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  Req,
  Sse,
  UseGuards,
} from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { NotificationService } from "../application/services/notification.service";
import { NotificationStreamService } from "../application/services/notification-stream.service";
import { Request } from "express";

@Controller("ci/notification")
@UseGuards(CourseInstructorJwtGuard)
export class CommunicationsCiAuthController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly streams: NotificationStreamService,
  ) {}

  // Long-lived SSE connection: EventSource auto-reconnects must never be
  // rate-limited into a 429 (the FE caps retries and hard-disconnects), and
  // the stream should not consume the per-IP budget of normal API calls.
  @SkipThrottle()
  @Sse("stream")
  stream(@CurrentUser() user: CourseInstructorJwtPayload, @Req() req: Request) {
    return this.streams.streamForUser(
      user.instructorId,
      NotificationRecipientType.courseInstructor,
      req,
    );
  }

  @Get()
  list(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.notifications.listForRecipient(
      user.instructorId,
      NotificationRecipientType.courseInstructor,
      query,
    );
  }

  @Get("unread-count")
  unread(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.notifications.unreadCount(
      user.instructorId,
      NotificationRecipientType.courseInstructor,
    );
  }

  @Patch(":id/read")
  read(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.markRead(id, user.instructorId);
  }

  @Patch("read-all")
  readAll(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.notifications.markAllRead(
      user.instructorId,
      NotificationRecipientType.courseInstructor,
    );
  }

  @Delete(":id")
  remove(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.deleteForRecipient(id, user.instructorId);
  }
}
