import { Logger } from '@nestjs/common';
import { OutboxRelayService } from '@shared/events/outbox-relay.service';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { OutboxEventExhaustedEvent } from '@shared/events/domain-events.classes';

type RowSeed = {
  id: number;
  eventName?: string;
  aggregateId?: string;
  payload?: Record<string, unknown>;
  attempts?: number;
};

function makeRow(seed: RowSeed) {
  return {
    id: seed.id,
    eventName: seed.eventName ?? 'order-management.order-paid',
    aggregateId: seed.aggregateId ?? '42',
    payload: seed.payload ?? { orderId: 42 },
    attempts: seed.attempts ?? 0,
  };
}

function makeDeps(rows: ReturnType<typeof makeRow>[] = []) {
  const repo = {
    findDue: jest.fn(async (_limit: number) => rows),
    markPublished: jest.fn(async (_id: number) => undefined),
    markFailedAttempt: jest.fn(async () => undefined),
    markExhausted: jest.fn(async () => undefined),
  };
  const emitter = {
    emitAsync: jest.fn(async (..._args: unknown[]) => [] as unknown[]),
  };
  return { repo, emitter };
}

function makeService(deps: ReturnType<typeof makeDeps>) {
  return new OutboxRelayService(deps.repo as any, deps.emitter as any);
}

describe('OutboxRelayService', () => {
  describe('tick', () => {
    it('asks for up to 50 due rows and marks each published after a successful emit', async () => {
      const rowA = makeRow({ id: 1, payload: { orderId: 1 } });
      const rowB = makeRow({ id: 2, payload: { orderId: 2 } });
      const deps = makeDeps([rowA, rowB]);
      const service = makeService(deps);

      await service.relayDueEvents();

      expect(deps.repo.findDue).toHaveBeenCalledWith(50);
      expect(deps.emitter.emitAsync).toHaveBeenCalledTimes(2);
      // the persisted payload is what gets re-emitted
      expect(deps.emitter.emitAsync).toHaveBeenNthCalledWith(
        1,
        rowA.eventName,
        rowA.payload,
      );
      expect(deps.repo.markPublished).toHaveBeenCalledWith(1);
      expect(deps.repo.markPublished).toHaveBeenCalledWith(2);
      expect(deps.repo.markFailedAttempt).not.toHaveBeenCalled();
      expect(deps.repo.markExhausted).not.toHaveBeenCalled();
    });

    it('processes rows sequentially: each row is fully settled before the next emit', async () => {
      const order: string[] = [];
      const rowA = makeRow({ id: 1 });
      const rowB = makeRow({ id: 2 });
      const deps = makeDeps([rowA, rowB]);
      deps.emitter.emitAsync.mockImplementation(async (_name, payload: any) => {
        order.push(`emit:${payload.rowId}`);
        return [];
      });
      deps.repo.markPublished.mockImplementation(async (id: number) => {
        order.push(`published:${id}`);
      });
      rowA.payload = { rowId: 1 };
      rowB.payload = { rowId: 2 };
      const service = makeService(deps);

      await service.relayDueEvents();

      expect(order).toEqual(['emit:1', 'published:1', 'emit:2', 'published:2']);
    });

    it('keeps relaying later rows after an earlier row fails', async () => {
      const rowA = makeRow({ id: 1 });
      const rowB = makeRow({ id: 2 });
      const deps = makeDeps([rowA, rowB]);
      deps.emitter.emitAsync
        .mockRejectedValueOnce(new Error('listener blew up'))
        .mockResolvedValueOnce([]);
      const service = makeService(deps);

      await service.relayDueEvents();

      expect(deps.repo.markFailedAttempt).toHaveBeenCalledTimes(1);
      expect(deps.repo.markPublished).toHaveBeenCalledTimes(1);
      expect(deps.repo.markPublished).toHaveBeenCalledWith(2);
    });
  });

  describe('failure backoff', () => {
    const NOW = 1_750_000_000_000;
    let nowSpy: jest.SpyInstance;

    beforeEach(() => {
      nowSpy = jest.spyOn(Date, 'now').mockReturnValue(NOW);
    });

    afterEach(() => {
      nowSpy.mockRestore();
    });

    it('marks a first failure (attempts 0 -> 1) with the 30s base backoff', async () => {
      const row = makeRow({ id: 7, attempts: 0 });
      const deps = makeDeps([row]);
      deps.emitter.emitAsync.mockRejectedValue(new Error('listener blew up'));
      const service = makeService(deps);

      await service.relayDueEvents();

      expect(deps.repo.markFailedAttempt).toHaveBeenCalledTimes(1);
      expect(deps.repo.markFailedAttempt).toHaveBeenCalledWith(
        7,
        'listener blew up',
        1,
        new Date(NOW + 30_000),
      );
      expect(deps.repo.markPublished).not.toHaveBeenCalled();
      expect(deps.repo.markExhausted).not.toHaveBeenCalled();
    });

    it('doubles the backoff per prior attempt (attempts 3 -> 4 waits 240s)', async () => {
      const row = makeRow({ id: 8, attempts: 3 });
      const deps = makeDeps([row]);
      deps.emitter.emitAsync.mockRejectedValue(new Error('still failing'));
      const service = makeService(deps);

      await service.relayDueEvents();

      expect(deps.repo.markFailedAttempt).toHaveBeenCalledWith(
        8,
        'still failing',
        4,
        new Date(NOW + 240_000),
      );
    });
  });

  describe('exhaustion', () => {
    it('marks the row EXHAUSTED on the 8th failure and fires the bare admin alert instead of another retry', async () => {
      const row = makeRow({
        id: 9,
        eventName: 'payment.verified',
        aggregateId: '77',
        attempts: 7,
      });
      const deps = makeDeps([row]);
      deps.emitter.emitAsync.mockRejectedValueOnce(new Error('poison payload'));
      const service = makeService(deps);

      await service.relayDueEvents();

      expect(deps.repo.markExhausted).toHaveBeenCalledTimes(1);
      expect(deps.repo.markExhausted).toHaveBeenCalledWith(9, 'poison payload');
      expect(deps.repo.markFailedAttempt).not.toHaveBeenCalled();
      expect(deps.repo.markPublished).not.toHaveBeenCalled();

      // second emit is the fire-and-forget exhausted alert
      expect(deps.emitter.emitAsync).toHaveBeenCalledTimes(2);
      const [alertName, alertPayload] = deps.emitter.emitAsync.mock.calls[1];
      expect(alertName).toBe(DomainEvent.OUTBOX_EVENT_EXHAUSTED);
      expect(alertPayload).toBeInstanceOf(OutboxEventExhaustedEvent);
      expect(alertPayload).toMatchObject({
        outboxEventId: 9,
        eventName: 'payment.verified',
        aggregateId: '77',
        failureReason: 'poison payload',
      });
    });

    it('survives the alert emit itself failing (alert is fire-and-forget)', async () => {
      const row = makeRow({ id: 10, attempts: 7 });
      const deps = makeDeps([row]);
      deps.emitter.emitAsync
        .mockRejectedValueOnce(new Error('poison payload'))
        .mockRejectedValueOnce(new Error('alert listener down'));
      const service = makeService(deps);

      await expect(service.relayDueEvents()).resolves.toBeUndefined();
      // let the un-awaited alert rejection flow into its .catch handler
      await new Promise((resolve) => setImmediate(resolve));

      expect(deps.repo.markExhausted).toHaveBeenCalledWith(
        10,
        'poison payload',
      );
    });
  });

  describe('overlap guard', () => {
    it('skips a tick while the previous one is still running', async () => {
      const deps = makeDeps();
      let releaseFindDue: (rows: never[]) => void = () => undefined;
      deps.repo.findDue.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseFindDue = resolve;
          }),
      );
      const service = makeService(deps);

      const first = service.relayDueEvents();
      const second = service.relayDueEvents();

      await second;
      expect(deps.repo.findDue).toHaveBeenCalledTimes(1);

      releaseFindDue([]);
      await first;

      // the guard resets once the running tick finishes
      await service.relayDueEvents();
      expect(deps.repo.findDue).toHaveBeenCalledTimes(2);
    });
  });

  describe('bootstrap catch-up', () => {
    it('runs one relay tick on application bootstrap', async () => {
      const deps = makeDeps([makeRow({ id: 1 })]);
      const service = makeService(deps);

      await service.onApplicationBootstrap();

      expect(deps.repo.findDue).toHaveBeenCalledTimes(1);
      expect(deps.repo.markPublished).toHaveBeenCalledWith(1);
    });

    it('never blocks startup: a catch-up failure is logged, not thrown', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const deps = makeDeps();
      deps.repo.findDue.mockRejectedValue(new Error('db down'));
      const service = makeService(deps);

      await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalled();

      errorSpy.mockRestore();
    });
  });
});
