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
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { NotificationService } from "../application/services/notification.service";
import { NotificationStreamService } from "../application/services/notification-stream.service";
import { Request } from "express";

@Controller("admin/notification")
@UseGuards(AdminJwtGuard)
export class CommunicationsAdminAuthController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly streams: NotificationStreamService,
  ) {}

  // Long-lived SSE connection: EventSource auto-reconnects must never be
  // rate-limited into a 429 (the FE caps retries and hard-disconnects), and
  // the stream should not consume the per-IP budget of normal API calls.
  @SkipThrottle()
  @Sse("stream")
  stream(@CurrentUser() user: AdminJwtPayload, @Req() req: Request) {
    return this.streams.streamForUser(
      user.sub,
      NotificationRecipientType.admin,
      req,
    );
  }

  @Get()
  list(@CurrentUser() user: AdminJwtPayload, @Query() query: ListQueryDto) {
    return this.notifications.listForRecipient(
      user.sub,
      NotificationRecipientType.admin,
      query,
    );
  }

  @Get("unread-count")
  unreadCount(@CurrentUser() user: AdminJwtPayload) {
    return this.notifications.unreadCount(
      user.sub,
      NotificationRecipientType.admin,
    );
  }

  @Patch(":id/read")
  read(
    @CurrentUser() user: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.markRead(id, user.sub);
  }

  @Patch("read-all")
  readAll(@CurrentUser() user: AdminJwtPayload) {
    return this.notifications.markAllRead(
      user.sub,
      NotificationRecipientType.admin,
    );
  }

  @Delete(":id")
  remove(
    @CurrentUser() user: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.deleteForRecipient(id, user.sub);
  }
}
