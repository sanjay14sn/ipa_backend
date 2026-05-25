import { NotificationEntity } from "../entities/notification.entity";

/** Port for notification persistence (Sequelize adapter implements in infrastructure). */
export interface INotificationRepository {
  findOne(where: {
    id: number;
    recipientId: number;
  }): Promise<NotificationEntity | null>;
  saveUpdate(
    where: { id: number; recipientId: number },
    patch: { isRead: boolean; readAt: Date | null },
  ): Promise<void>;
}
