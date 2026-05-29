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
import { INotificationRepository } from "../../domain/interfaces/notification.repository.interface";

@Injectable()
export class NotificationRepository
  extends BaseRepository<Notification, number>
  implements INotificationRepository
{
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(Notification, sequelize);
  }

  async countUnread(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ): Promise<number> {
    return (this.model as any).count({
      where: { recipientId, recipientType, isRead: false },
    });
  }

  async markAllReadForRecipient(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ): Promise<void> {
    await this.update(
      { recipientId, recipientType, isRead: false } as any,
      { isRead: true, readAt: new Date() } as any,
    );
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
