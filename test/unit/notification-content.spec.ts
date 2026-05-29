import { buildNotificationContent } from '../../src/modules/communications/domain/notification-content';
import { NotificationType } from '../../src/modules/communications/domain/notification-types';

const GENERIC_TITLE = 'Notification';
const GENERIC_BODY = 'There is a new update in your account.';

describe('notification content catalog', () => {
  describe('individual templates', () => {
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

  describe('exhaustiveness — every NotificationType returns a non-generic template', () => {
    // Minimal metadata sufficient to exercise each metadata-dependent path.
    const metadataFor: Partial<Record<NotificationType, Record<string, unknown>>> = {
      [NotificationType.ORDER_SHIPPED]: { orderId: 1 },
      [NotificationType.ORDER_BACKORDERED]: { orderId: 1 },
      [NotificationType.ORDER_PLACED]: { orderId: 1 },
      [NotificationType.ORDER_CREATED]: { orderId: 1 },
      [NotificationType.ORDER_CANCELLED]: { orderId: 1 },
      [NotificationType.ORDER_PAID]: { orderId: 1 },
      [NotificationType.LOW_STOCK]: {
        itemName: 'Widget',
        locationCode: 'WH-01',
        availableQty: 2,
        reorderPoint: 10,
      },
    };

    const allTypes = Object.values(NotificationType);

    it.each(allTypes)(
      '%s returns a non-generic title, body, and an action',
      (type: NotificationType) => {
        const metadata = metadataFor[type] ?? {};
        const content = buildNotificationContent(type, metadata);

        expect(content.title).not.toBe(GENERIC_TITLE);
        expect(content.body).not.toBe(GENERIC_BODY);
        expect(typeof content.title).toBe('string');
        expect(content.title.length).toBeGreaterThan(0);
        expect(typeof content.body).toBe('string');
        expect(content.body.length).toBeGreaterThan(0);
        expect(content.action).toBeDefined();
      },
    );
  });

  describe('fallback — unknown string type', () => {
    it('returns generic fallback for an unknown type string and does not throw', () => {
      let content: ReturnType<typeof buildNotificationContent> | undefined;
      expect(() => {
        content = buildNotificationContent('UNKNOWN_TYPE_STRING', {});
      }).not.toThrow();

      expect(content).toBeDefined();
      expect(content!.title).toBe(GENERIC_TITLE);
      expect(content!.body).toBe(GENERIC_BODY);
    });
  });
});
