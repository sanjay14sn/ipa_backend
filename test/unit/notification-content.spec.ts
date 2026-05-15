import { buildNotificationContent } from '../../src/modules/communications/domain/notification-content';
import { NotificationType } from '../../src/modules/communications/domain/notification-types';

describe('notification content catalog', () => {
  it('builds friendly order shipped content', () => {
    const content = buildNotificationContent(NotificationType.ORDER_SHIPPED, {
      orderId: 10,
      dcPdfPath: '/uploads/dc.pdf',
    });

    expect(content).toEqual({
      title: 'Order shipped',
      body: 'Order #10 has been shipped.',
      action: {
        label: 'View order',
        href: '/admin/operations?tab=orders',
      },
    });
  });

  it('falls back safely for unknown metadata values', () => {
    const content = buildNotificationContent(NotificationType.LOW_STOCK, {});
    expect(content.title).toBe('Low stock detected');
    expect(content.body).toBe('An inventory item is below its reorder point.');
  });
});
