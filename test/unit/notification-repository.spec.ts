import { NotificationRepository } from '../../src/modules/communications/infrastructure/repositories/notification.repository';
import { NotificationRecipientType } from '../../src/shared-kernel/enums/domain.enums';

describe('NotificationRepository', () => {
  let repository: NotificationRepository;
  let updateSpy: jest.SpyInstance;

  beforeEach(() => {
    repository = new NotificationRepository({} as any);
    updateSpy = jest
      .spyOn(repository, 'update')
      .mockResolvedValue([0] satisfies [number]);
  });

  afterEach(() => {
    updateSpy.mockRestore();
  });

  describe('markAllReadForRecipient', () => {
    it('filters only unread rows — where clause includes isRead: false', async () => {
      const recipientId = 42;
      const recipientType = NotificationRecipientType.franchisee;

      await repository.markAllReadForRecipient(recipientId, recipientType);

      expect(updateSpy).toHaveBeenCalledTimes(1);

      // First argument to update() is the where clause
      const [whereArg] = updateSpy.mock.calls[0];
      expect(whereArg).toMatchObject({
        recipientId,
        recipientType,
        isRead: false,
      });
    });

    it('does not overwrite already-read rows — isRead:false is in the where, not the values', async () => {
      await repository.markAllReadForRecipient(1, NotificationRecipientType.admin);

      const [whereArg, valuesArg] = updateSpy.mock.calls[0];

      // where must filter to unread rows only
      expect(whereArg).toMatchObject({ isRead: false });
      // values must set isRead to true (marking them read)
      expect(valuesArg).toMatchObject({ isRead: true });
    });
  });
});
