import { Inject, Injectable } from "@nestjs/common";
import { Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Notification } from "../persistence/notification.model";
import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { buildListOptions } from "@shared/pagination/filter.builder";
import {
  ListQueryDto,
  PaginatedResult,
} from "@shared/pagination/pagination.dto";

@Injectable()
export class NotificationRepository extends BaseRepository<
  Notification,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(Notification, sequelize);
  }

  async countUnread(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ): Promise<number> {
    const n = await Notification.count({
      where: { recipientId, recipientType, isRead: false } as any,
    } as any);
    return n as unknown as number;
  }

  async markAllReadForRecipient(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ): Promise<void> {
    await Notification.update({ isRead: true, readAt: new Date() } as any, {
      where: { recipientId, recipientType } as any,
    });
  }

  async listForRecipient(
    recipientId: number,
    recipientType: NotificationRecipientType,
    query: ListQueryDto,
  ): Promise<PaginatedResult<Notification>> {
    const staticWhere: Record<string, unknown> = { recipientId, recipientType };
    if (query.unreadOnly) staticWhere.isRead = false;
    const options = buildListOptions<Notification>(query, {
      staticWhere,
      searchFields: ["title", "body"],
      defaultSortField: "id",
    });
    return this.findPaginated(query, options);
  }
}
