import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { OutboxEventStatus } from '@shared/enums/domain.enums';

function makeDeps() {
  const emitter = {
    emitAsync: jest.fn(async (..._args: unknown[]) => [] as unknown[]),
  };
  const repo = {
    create: jest.fn(async (data: any, _options?: any) => ({
      id: 7,
      attempts: 0,
      eventName: data.eventName,
      payload: data.payload,
    })),
    markPublished: jest.fn(async () => undefined),
    markFailedAttempt: jest.fn(async () => undefined),
    markExhausted: jest.fn(async () => undefined),
  };
  return { emitter, repo };
}

function makeService(deps: ReturnType<typeof makeDeps>) {
  return new OutboxPublisherService(deps.emitter as any, deps.repo as any);
}

const baseInput = {
  eventName: 'order-management.order-paid',
  aggregateName: 'order',
  aggregateId: 42,
  payload: { orderId: 42 },
};

/** Let the fire-and-forget dispatch chain settle. */
const flushAsync = () => new Promise((resolve) => setImmediate(resolve));

describe('OutboxPublisherService', () => {
  describe('publish with a transaction', () => {
    it('writes the PENDING row in the caller transaction and registers an afterCommit hook without emitting inline', async () => {
      const deps = makeDeps();
      const service = makeService(deps);
      const txn = { afterCommit: jest.fn() };

      const row = await service.publish({
        ...baseInput,
        transaction: txn as any,
      });

      expect(deps.repo.create).toHaveBeenCalledTimes(1);
      const [data, options] = deps.repo.create.mock.calls[0];
      expect(data).toMatchObject({
        eventName: baseInput.eventName,
        aggregateName: 'order',
        aggregateId: '42',
        payload: baseInput.payload,
        status: OutboxEventStatus.PENDING,
      });
      expect(options).toEqual({ transaction: txn });
      expect(txn.afterCommit).toHaveBeenCalledTimes(1);
      // no inline emit before the transaction commits
      expect(deps.emitter.emitAsync).not.toHaveBeenCalled();
      expect(deps.repo.markPublished).not.toHaveBeenCalled();
      expect(row).toMatchObject({ id: 7 });
    });

    it('emits the original payload and marks the row published when the afterCommit hook fires', async () => {
      const deps = makeDeps();
      const service = makeService(deps);
      const txn = { afterCommit: jest.fn() };

      await service.publish({ ...baseInput, transaction: txn as any });
      const hook = txn.afterCommit.mock.calls[0][0] as () => void;
      hook();
      await flushAsync();

      expect(deps.emitter.emitAsync).toHaveBeenCalledTimes(1);
      expect(deps.emitter.emitAsync).toHaveBeenCalledWith(
        baseInput.eventName,
        baseInput.payload,
      );
      // same object reference the caller passed in, not the persisted copy
      expect(deps.emitter.emitAsync.mock.calls[0][1]).toBe(baseInput.payload);
      expect(deps.repo.markPublished).toHaveBeenCalledWith(7);
      expect(deps.repo.markFailedAttempt).not.toHaveBeenCalled();
    });

    it('records a failed attempt from the afterCommit hook without an unhandled rejection', async () => {
      const deps = makeDeps();
      deps.emitter.emitAsync.mockRejectedValue(new Error('listener blew up'));
      const service = makeService(deps);
      const txn = { afterCommit: jest.fn() };

      await service.publish({ ...baseInput, transaction: txn as any });
      const hook = txn.afterCommit.mock.calls[0][0] as () => void;
      expect(() => hook()).not.toThrow();
      await flushAsync();

      expect(deps.repo.markFailedAttempt).toHaveBeenCalledTimes(1);
      expect(deps.repo.markPublished).not.toHaveBeenCalled();
    });
  });

  describe('dispatch failure', () => {
    const NOW = 1_750_000_000_000;
    let nowSpy: jest.SpyInstance;

    beforeEach(() => {
      nowSpy = jest.spyOn(Date, 'now').mockReturnValue(NOW);
    });

    afterEach(() => {
      nowSpy.mockRestore();
    });

    it('marks a FAILED attempt with the 30s base backoff and never rethrows', async () => {
      const deps = makeDeps();
      deps.emitter.emitAsync.mockRejectedValue(new Error('listener blew up'));
      const service = makeService(deps);

      // never rethrows: HTTP callers must not fail because a listener failed
      await expect(service.publish(baseInput)).resolves.toMatchObject({
        id: 7,
      });

      expect(deps.repo.markFailedAttempt).toHaveBeenCalledTimes(1);
      expect(deps.repo.markFailedAttempt).toHaveBeenCalledWith(
        7,
        'listener blew up',
        1,
        new Date(NOW + 30_000),
      );
      expect(deps.repo.markPublished).not.toHaveBeenCalled();
    });

    it('doubles the backoff per prior attempt (attempts=2 -> 120s)', async () => {
      const deps = makeDeps();
      deps.repo.create.mockResolvedValue({
        id: 8,
        attempts: 2,
        eventName: baseInput.eventName,
        payload: baseInput.payload,
      });
      deps.emitter.emitAsync.mockRejectedValue(new Error('still failing'));
      const service = makeService(deps);

      await service.publish(baseInput);

      expect(deps.repo.markFailedAttempt).toHaveBeenCalledWith(
        8,
        'still failing',
        3,
        new Date(NOW + 120_000),
      );
    });

    it('caps the backoff at one hour', async () => {
      const deps = makeDeps();
      deps.repo.create.mockResolvedValue({
        id: 9,
        attempts: 7,
        eventName: baseInput.eventName,
        payload: baseInput.payload,
      });
      deps.emitter.emitAsync.mockRejectedValue(new Error('still failing'));
      const service = makeService(deps);

      await service.publish(baseInput);

      // min(30_000 * 2^7 = 3_840_000, 3_600_000) = 3_600_000
      expect(deps.repo.markFailedAttempt).toHaveBeenCalledWith(
        9,
        'still failing',
        8,
        new Date(NOW + 3_600_000),
      );
    });

    it('swallows bookkeeping failures too (dispatch must never reject)', async () => {
      const deps = makeDeps();
      deps.emitter.emitAsync.mockRejectedValue(new Error('listener blew up'));
      deps.repo.markFailedAttempt.mockRejectedValue(
        new Error('db unavailable') as never,
      );
      const service = makeService(deps);

      await expect(service.publish(baseInput)).resolves.toMatchObject({
        id: 7,
      });
    });
  });

  describe('publish without a transaction', () => {
    it('creates the row, emits inline, and marks it published', async () => {
      const deps = makeDeps();
      const service = makeService(deps);

      const row = await service.publish(baseInput);

      expect(deps.repo.create).toHaveBeenCalledTimes(1);
      expect(deps.repo.create.mock.calls[0][1]).toBeUndefined();
      expect(deps.emitter.emitAsync).toHaveBeenCalledWith(
        baseInput.eventName,
        baseInput.payload,
      );
      expect(deps.repo.markPublished).toHaveBeenCalledWith(7);
      expect(deps.repo.markFailedAttempt).not.toHaveBeenCalled();
      expect(row).toMatchObject({ id: 7 });
    });
  });
});
