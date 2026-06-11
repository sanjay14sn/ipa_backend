import { DispatchOrderCancelledListener } from '../../src/modules/certification/application/listeners/dispatch-order-cancelled.listener';
import { OrderType } from '../../src/shared-kernel/enums/domain.enums';
import { DomainEvent } from '../../src/shared-kernel/events/domain-events.enum';
import {
  CertificateDispatchRevertedEvent,
  OrderManagementOrderCancelledEvent,
} from '../../src/shared-kernel/events/domain-events.classes';

function makeRow(id: number, studentId = 100): any {
  return { id, studentId };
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
    (overrides.orderType ?? OrderType.CERTIFICATE_DISPATCH) as string,
    undefined,
  );
}

function makeDeps() {
  const progressions = {
    findByDispatchOrderId: jest.fn(),
    revertDispatchByOrderId: jest.fn(),
  };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };
  const streamCertifications = {
    revertDispatchByOrderId: jest.fn().mockResolvedValue(0),
  };
  const listener = new DispatchOrderCancelledListener(
    progressions as any,
    events as any,
    streamCertifications as any,
  );
  return { listener, progressions, events };
}

describe('DispatchOrderCancelledListener', () => {
  it('ignores non-CERTIFICATE_DISPATCH cancellations', async () => {
    const { listener, progressions, events } = makeDeps();
    await listener.handle(makeEvent({ orderType: 'SOMETHING_ELSE' }));
    expect(progressions.findByDispatchOrderId).not.toHaveBeenCalled();
    expect(progressions.revertDispatchByOrderId).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('no-ops when no SLP rows are linked to the cancelled order', async () => {
    const { listener, progressions, events } = makeDeps();
    progressions.findByDispatchOrderId.mockResolvedValue([]);
    await listener.handle(makeEvent());
    expect(progressions.revertDispatchByOrderId).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('reverts matching SLPs and emits per-row events', async () => {
    const { listener, progressions, events } = makeDeps();
    const rows = [makeRow(1, 100), makeRow(2, 101), makeRow(3, 102)];
    progressions.findByDispatchOrderId.mockResolvedValue(rows);
    progressions.revertDispatchByOrderId.mockResolvedValue(3);

    await listener.handle(makeEvent({ orderId: 555 }));

    expect(progressions.findByDispatchOrderId).toHaveBeenCalledWith(555);
    expect(progressions.revertDispatchByOrderId).toHaveBeenCalledWith(555);
    expect(events.publish).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 3; i++) {
      const [eventName, payload] = events.publish.mock.calls[i];
      expect(eventName).toBe(DomainEvent.CERTIFICATION_CERTIFICATE_DISPATCH_REVERTED);
      expect(payload).toBeInstanceOf(CertificateDispatchRevertedEvent);
      expect(payload.progressionId).toBe(rows[i].id);
      expect(payload.studentId).toBe(rows[i].studentId);
      expect(payload.previousDispatchOrderId).toBe(555);
      expect(payload.reason).toBe('ORDER_CANCELLED');
    }
  });

  it('on idempotent replay (revert affects 0 rows) emits no extra events', async () => {
    const { listener, progressions, events } = makeDeps();
    // findByDispatchOrderId may still return rows (their dispatchOrderId hasn't
    // been updated yet from the listener's view), but revertDispatchByOrderId
    // returns 0 because the rows are no longer in DISPATCHED state.
    progressions.findByDispatchOrderId.mockResolvedValue([makeRow(1)]);
    progressions.revertDispatchByOrderId.mockResolvedValue(0);

    await listener.handle(makeEvent());

    expect(events.publish).not.toHaveBeenCalled();
  });

  it('swallows publish errors and still attempts every row', async () => {
    const { listener, progressions, events } = makeDeps();
    progressions.findByDispatchOrderId.mockResolvedValue([makeRow(1), makeRow(2)]);
    progressions.revertDispatchByOrderId.mockResolvedValue(2);
    events.publish
      .mockRejectedValueOnce(new Error('emit failed'))
      .mockResolvedValueOnce(undefined);

    await expect(listener.handle(makeEvent())).resolves.toBeUndefined();
    expect(events.publish).toHaveBeenCalledTimes(2);
  });

  it('swallows repo errors without throwing (must not fail the upstream event flow)', async () => {
    const { listener, progressions, events } = makeDeps();
    progressions.findByDispatchOrderId.mockRejectedValue(new Error('db down'));
    await expect(listener.handle(makeEvent())).resolves.toBeUndefined();
    expect(events.publish).not.toHaveBeenCalled();
  });
});
