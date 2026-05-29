import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { ListQueryDto, PaginatedResult } from "@shared/pagination/pagination.dto";

/** Port for notification persistence (Sequelize adapter implements in infrastructure). */
export interface INotificationRepository {
  create(values: {
    recipientId: number;
    recipientType: NotificationRecipientType;
    type: string;
    title: string;
    body: string;
    metadata: Record<string, unknown> | null;
  }): Promise<unknown>;

  findOne(where: {
    id: number;
    recipientId: number;
  }): Promise<unknown>;

  listForRecipient(
    recipientId: number,
    recipientType: NotificationRecipientType,
    query: ListQueryDto,
  ): Promise<PaginatedResult<unknown>>;

  countUnread(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ): Promise<number>;

  update(
    where: { id: number; recipientId: number },
    values: { isRead: boolean; readAt: Date | null },
  ): Promise<unknown>;

  destroy(where: { id: number; recipientId: number }): Promise<unknown>;

  markAllReadForRecipient(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ): Promise<void>;
}
