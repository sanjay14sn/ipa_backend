import { EventIdempotencyRepository } from '@shared/repository/event-idempotency.repository';
import { EventIdempotencyRecord } from '@shared/events/event-idempotency-record.model';

describe('EventIdempotencyRepository', () => {
  let repository: EventIdempotencyRepository;
  let bulkCreateSpy: jest.SpyInstance;
  let findOneSpy: jest.SpyInstance;

  beforeEach(() => {
    repository = new EventIdempotencyRepository();
    bulkCreateSpy = jest
      .spyOn(EventIdempotencyRecord, 'bulkCreate')
      .mockResolvedValue([] as any);
    findOneSpy = jest
      .spyOn(EventIdempotencyRecord, 'findOne')
      .mockResolvedValue(null as any);
  });

  afterEach(() => {
    bulkCreateSpy.mockRestore();
    findOneSpy.mockRestore();
  });

  describe('recordOnce', () => {
    it('returns true when the row is inserted (DB assigned an id)', async () => {
      bulkCreateSpy.mockResolvedValue([{ id: 1 }] as any);

      await expect(
        repository.recordOnce('billing.payment-verified', '55'),
      ).resolves.toBe(true);

      expect(bulkCreateSpy).toHaveBeenCalledTimes(1);
      expect(bulkCreateSpy).toHaveBeenCalledWith(
        [{ eventType: 'billing.payment-verified', aggregateId: '55' }],
        expect.objectContaining({ ignoreDuplicates: true }),
      );
    });

    it('returns false on conflict (ON CONFLICT DO NOTHING yields no id) without throwing', async () => {
      // A conflicting row comes back as the built instance with no DB-assigned id.
      bulkCreateSpy.mockResolvedValue([{ id: undefined }] as any);

      await expect(
        repository.recordOnce('billing.payment-verified', '55'),
      ).resolves.toBe(false);
    });

    it('threads the caller transaction through to bulkCreate', async () => {
      bulkCreateSpy.mockResolvedValue([{ id: 3 }] as any);
      const txn = { id: 'txn' } as any;

      await repository.recordOnce('order-management.order-paid', '9', {
        transaction: txn,
      });

      expect(bulkCreateSpy.mock.calls[0][1]).toMatchObject({
        ignoreDuplicates: true,
        transaction: txn,
      });
    });

    it('omits the transaction option when none is passed (legacy 2-arg call sites)', async () => {
      bulkCreateSpy.mockResolvedValue([{ id: 4 }] as any);

      await repository.recordOnce('order-management.order-paid', '9');

      expect(bulkCreateSpy.mock.calls[0][1]).not.toHaveProperty('transaction');
    });
  });

  describe('has', () => {
    it('returns true when a record exists', async () => {
      findOneSpy.mockResolvedValue({ id: 9 } as any);

      await expect(repository.has('student.id-card-issued', '12')).resolves.toBe(
        true,
      );

      expect(findOneSpy).toHaveBeenCalledWith({
        where: { eventType: 'student.id-card-issued', aggregateId: '12' },
      });
    });

    it('returns false when no record exists', async () => {
      findOneSpy.mockResolvedValue(null as any);

      await expect(repository.has('student.id-card-issued', '12')).resolves.toBe(
        false,
      );
    });
  });
});
