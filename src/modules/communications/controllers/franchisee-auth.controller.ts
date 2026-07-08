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
import { FranchiseOperationalAccessGuard } from "@infra/auth/franchise-operational-access.guard";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { NotificationService } from "../application/services/notification.service";
import { NotificationStreamService } from "../application/services/notification-stream.service";
import { Request } from "express";

@Controller("notification")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class CommunicationsFranchiseeAuthController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly streams: NotificationStreamService,
  ) {}

  // Long-lived SSE connection: EventSource auto-reconnects must never be
  // rate-limited into a 429 (the FE caps retries and hard-disconnects), and
  // the stream should not consume the per-IP budget of normal API calls.
  @SkipThrottle()
  @Sse("stream")
  stream(@CurrentUser() user: FranchiseeJwtPayload, @Req() req: Request) {
    return this.streams.streamForUser(
      user.sub,
      NotificationRecipientType.franchisee,
      req,
    );
  }

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.notifications.listForRecipient(
      user.sub,
      NotificationRecipientType.franchisee,
      query,
    );
  }

  @Get("unread-count")
  unread(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.notifications.unreadCount(
      user.sub,
      NotificationRecipientType.franchisee,
    );
  }

  @Patch(":id/read")
  read(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.markRead(id, user.sub);
  }

  @Patch("read-all")
  readAll(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.notifications.markAllRead(
      user.sub,
      NotificationRecipientType.franchisee,
    );
  }

  @Delete(":id")
  remove(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.deleteForRecipient(id, user.sub);
  }
}
