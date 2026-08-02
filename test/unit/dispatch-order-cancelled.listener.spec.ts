import { DispatchOrderCancelledListener } from '../../src/modules/certification/application/listeners/dispatch-order-cancelled.listener';
import { OrderType } from '../../src/shared-kernel/enums/domain.enums';
import { DomainEvent } from '../../src/shared-kernel/events/domain-events.enum';
import {
  CertificateDispatchRevertedEvent,
  OrderManagementOrderCancelledEvent,
} from '../../src/shared-kernel/events/domain-events.classes';

function makeRow(id: number, studentId = 100, progressionId = id * 10): any {
  return { id, studentId, progressionId };
}

function makeEvent(
  overrides: Partial<{ orderId: number; orderType: OrderType | string }> = {},
): OrderManagementOrderCancelledEvent {
  return new OrderManagementOrderCancelledEvent(
    overrides.orderId ?? 555,
    'F-1',
    7,
    99,
    [],
    // `locationId` (the warehouse stock is released back into) was inserted
    // ahead of `orderType` in the event contract; irrelevant to this listener.
    1,
    (overrides.orderType ?? OrderType.CERTIFICATE_DISPATCH) as string,
    undefined,
  );
}

function makeDeps() {
  const certs = {
    findByDispatchOrderId: jest.fn(),
    revertDispatchByOrderId: jest.fn(),
  };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };
  const listener = new DispatchOrderCancelledListener(
    certs as any,
    events as any,
  );
  return { listener, certs, events };
}

describe('DispatchOrderCancelledListener', () => {
  it('ignores non-CERTIFICATE_DISPATCH cancellations', async () => {
    const { listener, certs, events } = makeDeps();
    await listener.handle(makeEvent({ orderType: 'SOMETHING_ELSE' }));
    expect(certs.findByDispatchOrderId).not.toHaveBeenCalled();
    expect(certs.revertDispatchByOrderId).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('no-ops when no certificates are linked to the cancelled order', async () => {
    const { listener, certs, events } = makeDeps();
    certs.findByDispatchOrderId.mockResolvedValue([]);
    await listener.handle(makeEvent());
    expect(certs.revertDispatchByOrderId).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('reverts matching certs and emits per-cert events', async () => {
    const { listener, certs, events } = makeDeps();
    const rows = [makeRow(1, 100), makeRow(2, 101), makeRow(3, 102)];
    certs.findByDispatchOrderId.mockResolvedValue(rows);
    certs.revertDispatchByOrderId.mockResolvedValue(3);

    await listener.handle(makeEvent({ orderId: 555 }));

    expect(certs.findByDispatchOrderId).toHaveBeenCalledWith(555);
    expect(certs.revertDispatchByOrderId).toHaveBeenCalledWith(555);
    expect(events.publish).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 3; i++) {
      const [eventName, payload] = events.publish.mock.calls[i];
      expect(eventName).toBe(
        DomainEvent.CERTIFICATION_CERTIFICATE_DISPATCH_REVERTED,
      );
      expect(payload).toBeInstanceOf(CertificateDispatchRevertedEvent);
      expect(payload.certificateId).toBe(rows[i].id);
      expect(payload.progressionId).toBe(rows[i].progressionId);
      expect(payload.studentId).toBe(rows[i].studentId);
      expect(payload.previousDispatchOrderId).toBe(555);
      expect(payload.reason).toBe('ORDER_CANCELLED');
    }
  });

  it('on idempotent replay (revert affects 0 rows) emits no extra events', async () => {
    const { listener, certs, events } = makeDeps();
    certs.findByDispatchOrderId.mockResolvedValue([makeRow(1)]);
    certs.revertDispatchByOrderId.mockResolvedValue(0);

    await listener.handle(makeEvent());

    expect(events.publish).not.toHaveBeenCalled();
  });

  it('swallows publish errors and still attempts every cert', async () => {
    const { listener, certs, events } = makeDeps();
    certs.findByDispatchOrderId.mockResolvedValue([makeRow(1), makeRow(2)]);
    certs.revertDispatchByOrderId.mockResolvedValue(2);
    events.publish
      .mockRejectedValueOnce(new Error('emit failed'))
      .mockResolvedValueOnce(undefined);

    await expect(listener.handle(makeEvent())).resolves.toBeUndefined();
    expect(events.publish).toHaveBeenCalledTimes(2);
  });

  it('swallows repo errors without throwing (must not fail the upstream event flow)', async () => {
    const { listener, certs, events } = makeDeps();
    certs.findByDispatchOrderId.mockRejectedValue(new Error('db down'));
    await expect(listener.handle(makeEvent())).resolves.toBeUndefined();
    expect(events.publish).not.toHaveBeenCalled();
  });
});
