import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { Notification } from '../persistence/notification.model';
import { NotificationRecipientType } from '@shared/enums/domain.enums';

@Injectable()
export class NotificationRepository extends BaseRepository<Notification, number> {
  constructor(@Inject('SEQUELIZE') sequelize: Sequelize) {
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
    await Notification.update(
      { isRead: true, readAt: new Date() } as any,
      { where: { recipientId, recipientType } as any },
    );
  }
}
