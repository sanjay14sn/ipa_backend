import { buildNotificationContent } from '../../src/modules/communications/domain/notification-content';
import { NotificationType } from '../../src/modules/communications/domain/notification-types';
import { NotificationRecipientType } from '@shared/enums/domain.enums';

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

    it('builds the outbox-exhausted admin alert with the event name and aggregate id', () => {
      const content = buildNotificationContent(
        NotificationType.OUTBOX_EVENT_EXHAUSTED,
        {
          outboxEventId: 9,
          eventName: 'payment.verified',
          aggregateId: '77',
          failureReason: 'listener blew up',
        },
      );

      expect(content.title).toBe('Event delivery failed permanently');
      expect(content.body).toContain('payment.verified');
      expect(content.body).toContain('77');
      expect(content.action).toEqual({
        label: 'Open dashboard',
        href: '/admin/dashboard',
      });
    });
  });

  describe('recipient-aware hrefs (F10) — shared types land in the recipient\'s own portal', () => {
    const cases: Array<[NotificationType, string]> = [
      [NotificationType.ORDER_SHIPPED, '/admin/operations?tab=orders'],
      [NotificationType.ORDER_BACKORDERED, '/admin/operations?tab=orders'],
      [NotificationType.SHIPMENT_CREATED, '/admin/shipping'],
    ];

    it.each(cases)(
      '%s: franchisee recipients get /franchisee/orders',
      (type) => {
        const content = buildNotificationContent(
          type,
          { orderId: 10 },
          NotificationRecipientType.franchisee,
        );
        expect(content.action?.href).toBe('/franchisee/orders');
      },
    );

    it.each(cases)(
      '%s: admin recipients keep the admin href',
      (type, adminHref) => {
        const content = buildNotificationContent(
          type,
          { orderId: 10 },
          NotificationRecipientType.admin,
        );
        expect(content.action?.href).toBe(adminHref);
      },
    );

    it.each(cases)(
      '%s: omitted recipientType keeps the historical admin href',
      (type, adminHref) => {
        const content = buildNotificationContent(type, { orderId: 10 });
        expect(content.action?.href).toBe(adminHref);
      },
    );
  });

  describe('agreement expiry templates (F31)', () => {
    it('AGREEMENT_EXPIRED: franchisee recipients get the renewal CTA into their own portal', () => {
      const content = buildNotificationContent(
        NotificationType.AGREEMENT_EXPIRED,
        { agreementId: 11, franchiseId: 'FR-1' },
        NotificationRecipientType.franchisee,
      );
      expect(content.title).toBe('Agreement expired');
      expect(content.body).toContain('Renew');
      expect(content.action).toEqual({
        label: 'View agreement',
        href: '/franchisee/agreement',
      });
    });

    it('AGREEMENT_EXPIRED: admin recipients get the identifying body and the admin agreements view', () => {
      const content = buildNotificationContent(
        NotificationType.AGREEMENT_EXPIRED,
        { agreementId: 11, franchiseId: 'FR-1' },
        NotificationRecipientType.admin,
      );
      expect(content.body).toContain('#11');
      expect(content.body).toContain('FR-1');
      expect(content.action?.href).toBe('/admin/franchise?tab=agreements');
    });

    it('CI_AGREEMENT_EXPIRED: admin-only template deep-links to the CI agreements page', () => {
      const content = buildNotificationContent(
        NotificationType.CI_AGREEMENT_EXPIRED,
        { ciAgreementId: 21, courseInstructorId: 9 },
        NotificationRecipientType.admin,
      );
      expect(content.title).toBe('CI agreement expired');
      expect(content.body).toContain('#21');
      expect(content.action).toEqual({
        label: 'View CI agreements',
        href: '/admin/ci-agreements',
      });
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
