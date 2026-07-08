import { IdCardDispatchListener } from '@order-management/application/listeners/id-card-dispatch.listener';
import { IdCardIssuedEvent } from '@shared/events/domain-events.classes';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeEvent() {
  return new IdCardIssuedEvent(
    77,
    'Student Name',
    'R-77',
    '2015-04-01',
    'FR-1',
    42,
    3,
    undefined,
  );
}

function makeDeps() {
  const callOrder: string[] = [];
  const createDispatch = {
    executeForIdCard: jest.fn(async () => {
      callOrder.push('work');
    }),
  };
  const idempotency = {
    has: jest.fn(async () => {
      callOrder.push('has');
      return false;
    }),
    recordOnce: jest.fn(async () => {
      callOrder.push('record');
      return true;
    }),
  };
  return { createDispatch, idempotency, callOrder };
}

function makeListener(d: ReturnType<typeof makeDeps>) {
  return new IdCardDispatchListener(
    d.createDispatch as any,
    d.idempotency as any,
  );
}

describe('IdCardDispatchListener (F27)', () => {
  it('checks first, does the work, and records the tombstone AFTER the dispatch order exists', async () => {
    const deps = makeDeps();
    const listener = makeListener(deps);

    await listener.handle(makeEvent());

    expect(deps.idempotency.has).toHaveBeenCalledWith(
      DomainEvent.ID_CARD_ISSUED,
      '77',
    );
    expect(deps.createDispatch.executeForIdCard).toHaveBeenCalledTimes(1);
    expect(deps.idempotency.recordOnce).toHaveBeenCalledWith(
      DomainEvent.ID_CARD_ISSUED,
      '77',
    );
    expect(deps.callOrder).toEqual(['has', 'work', 'record']);
  });

  it('is a no-op on redelivery when the tombstone exists', async () => {
    const deps = makeDeps();
    deps.idempotency.has.mockResolvedValue(true);
    const listener = makeListener(deps);

    await listener.handle(makeEvent());

    expect(deps.createDispatch.executeForIdCard).not.toHaveBeenCalled();
    expect(deps.idempotency.recordOnce).not.toHaveBeenCalled();
  });

  it('propagates dispatch failures (no swallow) and does NOT record the tombstone', async () => {
    const deps = makeDeps();
    deps.createDispatch.executeForIdCard.mockRejectedValue(
      new Error('dispatch order insert failed'),
    );
    const listener = makeListener(deps);

    await expect(listener.handle(makeEvent())).rejects.toThrow(
      'dispatch order insert failed',
    );
    // failure leaves no tombstone — the relay's redelivery retries the work
    expect(deps.idempotency.recordOnce).not.toHaveBeenCalled();
  });
});
