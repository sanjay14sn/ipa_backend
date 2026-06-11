import { CertificateDispatchService } from '../../src/modules/certification/application/services/certificate-dispatch.service';

function makeRow(over: Partial<any> = {}): any {
  const base = {
    id: 1,
    studentId: 100,
    levelId: 5,
    certificateStatus: 'ISSUED',
    certificateDispatchStatus: 'NOT_DISPATCHED',
    certificateDispatchedAt: null,
    dispatchOrderId: null,
    createdBy: 7,
    ...over,
  };
  return {
    ...base,
    get: () => ({ ...base }),
  };
}

function makeStudent(id: number, franchiseId = 'F-1', programId = 3): any {
  const plain = {
    id,
    name: `S${id}`,
    rollNo: `R${id}`,
    dateOfBirth: '2010-01-01',
    franchiseId,
    programId,
  };
  return { get: () => plain, ...plain };
}

function makeDeps() {
  const progressions = {
    findDispatchEligibleByIds: jest.fn(),
    findByIdsForDispatch: jest.fn(),
    markManyDispatched: jest.fn(),
    listDispatchEligibleForAdmin: jest.fn(),
  };
  const students = { findById: jest.fn() };
  const orders = {
    findById: jest.fn(),
    createAggregate: jest.fn().mockResolvedValue({ toProps: () => ({ id: 555 }) }),
  };
  const shipments = { findByOrderId: jest.fn().mockResolvedValue(null) };
  const merge = { mergeForDispatch: jest.fn() };
  const transactions = {
    run: jest.fn(async (fn: any) => fn({ /* txn stub */ })),
  };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };
  // Unused by the dispatch-only flows tested here; present to satisfy the
  // constructor signature added for the combined Approve-and-Dispatch flow
  // (covered separately in certificate-dispatch.approve-subset.spec.ts).
  const issuance = { approveCertificate: jest.fn() };
  const dispatchItems = {
    createMany: jest.fn().mockResolvedValue([]),
    deleteByProgressionIds: jest.fn().mockResolvedValue(0),
  };

  const streamCertifications = {
    findDispatchEligibleByIds: jest.fn().mockResolvedValue([]),
    findDispatchEligibleByStudentIds: jest.fn().mockResolvedValue([]),
    markManyDispatched: jest.fn().mockResolvedValue(0),
    findByDispatchOrderId: jest.fn().mockResolvedValue([]),
    revertDispatchByOrderId: jest.fn().mockResolvedValue(0),
  };

  const service = new CertificateDispatchService(
    progressions as any,
    students as any,
    orders as any,
    shipments as any,
    merge as any,
    transactions as any,
    events as any,
    issuance as any,
    dispatchItems as any,
    streamCertifications as any,
  );

  return { service, progressions, students, orders, shipments, merge, transactions, events, issuance, dispatchItems };
}

describe('CertificateDispatchService', () => {
  describe('previewMergedPdf', () => {
    it('throws on empty ids', async () => {
      const { service } = makeDeps();
      await expect(service.previewMergedPdf([])).rejects.toThrow(/No certificate ids/);
    });

    it('throws if any input id is not eligible', async () => {
      const { service, progressions, merge } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([makeRow({ id: 1 })]);
      await expect(service.previewMergedPdf([1, 2, 3])).rejects.toThrow(/Ineligible.*\[2, 3\]/);
      expect(merge.mergeForDispatch).not.toHaveBeenCalled();
    });

    it('returns merged PDF bytes when all eligible', async () => {
      const { service, progressions, merge } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1 }),
        makeRow({ id: 2 }),
      ]);
      const bytes = new Uint8Array([1, 2, 3]);
      merge.mergeForDispatch.mockResolvedValue(bytes);
      await expect(service.previewMergedPdf([1, 2])).resolves.toBe(bytes);
      expect(merge.mergeForDispatch).toHaveBeenCalledWith([1, 2], []);
    });
  });

  describe('confirmDispatch', () => {
    it('throws on empty ids', async () => {
      const { service } = makeDeps();
      await expect(service.confirmDispatch([], 7)).rejects.toThrow(/No certificate ids/);
    });

    it('throws INVALID_STATE when all ids are ineligible', async () => {
      const { service, progressions, transactions } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([]);
      await expect(service.confirmDispatch([1, 2], 7)).rejects.toThrow(
        /No eligible certificates/,
      );
      expect(transactions.run).not.toHaveBeenCalled();
    });

    it('dispatches eligible rows and reports skipped (idempotency)', async () => {
      const { service, progressions, students, orders, transactions, events } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1, studentId: 100 }),
        makeRow({ id: 2, studentId: 101 }),
      ]);
      students.findById
        .mockResolvedValueOnce(makeStudent(100))
        .mockResolvedValueOnce(makeStudent(101));
      progressions.markManyDispatched.mockResolvedValue(2);
      progressions.findByIdsForDispatch.mockResolvedValue([
        makeRow({ id: 1, certificateDispatchStatus: 'DISPATCHED' }),
        makeRow({ id: 2, certificateDispatchStatus: 'DISPATCHED' }),
      ]);

      const result = await service.confirmDispatch([1, 2, 999], 7);

      expect(result.dispatched).toEqual([1, 2]);
      expect(result.skipped).toEqual([999]);
      expect(result.orderId).toBe(555);
      expect(transactions.run).toHaveBeenCalledTimes(1);
      expect(orders.createAggregate).toHaveBeenCalledTimes(1);
      expect(progressions.markManyDispatched).toHaveBeenCalledWith(
        [1, 2],
        555,
        expect.any(Date),
        7,
        expect.anything(),
      );
      expect(events.publish).toHaveBeenCalledTimes(2);
    });

    it('mirrors dispatched certs into dispatch_order_items (delete-then-insert, idempotent)', async () => {
      const { service, progressions, students, dispatchItems } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1, studentId: 100, levelId: 5 }),
        makeRow({ id: 2, studentId: 101, levelId: 5 }),
      ]);
      students.findById
        .mockResolvedValueOnce(makeStudent(100))
        .mockResolvedValueOnce(makeStudent(101));
      progressions.markManyDispatched.mockResolvedValue(2);
      progressions.findByIdsForDispatch.mockResolvedValue([
        makeRow({ id: 1, certificateDispatchStatus: 'DISPATCHED' }),
        makeRow({ id: 2, certificateDispatchStatus: 'DISPATCHED' }),
      ]);

      const result = await service.confirmDispatch([1, 2], 7);

      expect(result.orderId).toBe(555);
      // delete-by-progressionId guard runs before insert (prevents dup rows on re-dispatch)
      expect(dispatchItems.deleteByProgressionIds).toHaveBeenCalledWith(
        [1, 2],
        expect.anything(),
      );
      expect(dispatchItems.createMany).toHaveBeenCalledTimes(1);
      const rows = dispatchItems.createMany.mock.calls[0][0];
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        orderId: 555,
        itemType: 'CERTIFICATE',
        studentId: 100,
        progressionId: 1,
        programId: 3,
        franchiseId: 'F-1',
      });
    });

    it('second call with already-dispatched ids is a no-op (idempotency)', async () => {
      const { service, progressions, transactions, events, orders } = makeDeps();
      // After first dispatch, findDispatchEligibleByIds returns [] for the same ids
      progressions.findDispatchEligibleByIds.mockResolvedValue([]);
      await expect(service.confirmDispatch([1, 2], 7)).rejects.toThrow(
        /No eligible certificates/,
      );
      expect(transactions.run).not.toHaveBeenCalled();
      expect(orders.createAggregate).not.toHaveBeenCalled();
      expect(events.publish).not.toHaveBeenCalled();
    });

    it('rejects when selected certs span multiple franchises', async () => {
      const { service, progressions, students, transactions } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1, studentId: 100 }),
        makeRow({ id: 2, studentId: 200 }),
      ]);
      students.findById
        .mockResolvedValueOnce(makeStudent(100, 'F-1'))
        .mockResolvedValueOnce(makeStudent(200, 'F-2'));

      await expect(service.confirmDispatch([1, 2], 7)).rejects.toThrow(
        /single franchise/,
      );
      expect(transactions.run).not.toHaveBeenCalled();
    });

    it('rejects when selected certs span multiple programs', async () => {
      const { service, progressions, students, transactions } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1, studentId: 100 }),
        makeRow({ id: 2, studentId: 200 }),
      ]);
      students.findById
        .mockResolvedValueOnce(makeStudent(100, 'F-1', 3))
        .mockResolvedValueOnce(makeStudent(200, 'F-1', 4));

      await expect(service.confirmDispatch([1, 2], 7)).rejects.toThrow(
        /single program/,
      );
      expect(transactions.run).not.toHaveBeenCalled();
    });

    it('attaches to existing order when targetOrderId provided', async () => {
      const { service, progressions, students, orders, shipments } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1, studentId: 100 }),
      ]);
      students.findById.mockResolvedValue(makeStudent(100, 'F-1', 3));
      orders.findById.mockResolvedValue({ franchiseId: 'F-1' });
      shipments.findByOrderId.mockResolvedValue(null);
      progressions.markManyDispatched.mockResolvedValue(1);
      progressions.findByIdsForDispatch.mockResolvedValue([
        makeRow({ id: 1, certificateDispatchStatus: 'DISPATCHED' }),
      ]);

      const result = await service.confirmDispatch([1], 7, 444);

      expect(result.orderId).toBe(444);
      expect(orders.createAggregate).not.toHaveBeenCalled();
      expect(orders.findById).toHaveBeenCalledWith(444);
      expect(progressions.markManyDispatched).toHaveBeenCalledWith(
        [1],
        444,
        expect.any(Date),
        7,
        expect.anything(),
      );
    });

    it('rejects when target order franchise mismatches', async () => {
      const { service, progressions, students, orders } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1, studentId: 100 }),
      ]);
      students.findById.mockResolvedValue(makeStudent(100, 'F-1', 3));
      orders.findById.mockResolvedValue({ franchiseId: 'F-OTHER' });

      await expect(service.confirmDispatch([1], 7, 444)).rejects.toThrow(
        /franchise does not match/,
      );
    });

    it('rejects when target order is already in blocked shipment state', async () => {
      const { service, progressions, students, orders, shipments } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1, studentId: 100 }),
      ]);
      students.findById.mockResolvedValue(makeStudent(100, 'F-1', 3));
      orders.findById.mockResolvedValue({ franchiseId: 'F-1' });
      shipments.findByOrderId.mockResolvedValue({ status: 'SHIPPED' });

      await expect(service.confirmDispatch([1], 7, 444)).rejects.toThrow(
        /shipment state SHIPPED/,
      );
    });

    it('throws CONFLICT if markManyDispatched reports fewer affected rows than expected', async () => {
      const { service, progressions, students } = makeDeps();
      progressions.findDispatchEligibleByIds.mockResolvedValue([
        makeRow({ id: 1, studentId: 100 }),
        makeRow({ id: 2, studentId: 101 }),
      ]);
      students.findById
        .mockResolvedValueOnce(makeStudent(100))
        .mockResolvedValueOnce(makeStudent(101));
      progressions.markManyDispatched.mockResolvedValue(1); // concurrent race

      await expect(service.confirmDispatch([1, 2], 7)).rejects.toThrow(
        /Dispatch race/,
      );
    });
  });
});
