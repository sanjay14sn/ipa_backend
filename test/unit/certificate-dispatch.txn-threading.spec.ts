import { CertificateDispatchService } from '../../src/modules/certification/application/services/certificate-dispatch.service';

function makeRow(over: Partial<any> = {}): any {
  const base = {
    id: 1,
    studentId: 100,
    levelId: 5,
    progressionId: 1,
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
  const txn = { id: 'the-run-txn' };
  const progressions = {
    findDispatchEligibleByIds: jest.fn(),
    findByIdsForDispatch: jest.fn().mockResolvedValue([]),
    markManyDispatched: jest.fn().mockResolvedValue(1),
  };
  const students = { findById: jest.fn().mockResolvedValue(makeStudent(100)) };
  const orders = {
    findById: jest.fn(),
    createAggregate: jest
      .fn()
      .mockResolvedValue({ toProps: () => ({ id: 555 }) }),
  };
  const shipments = { findByOrderId: jest.fn().mockResolvedValue(null) };
  const merge = { mergeIssuedCertificates: jest.fn() };
  const transactions = {
    run: jest.fn(async (fn: any) => fn(txn)),
  };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };
  const issuance = { approveCertificate: jest.fn() };
  const dispatchItems = {
    createMany: jest.fn().mockResolvedValue([]),
    deleteByCertificateIds: jest.fn().mockResolvedValue(0),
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
  );

  return { service, txn, progressions, students, orders, dispatchItems };
}

describe('CertificateDispatchService order-create transaction threading (F28)', () => {
  it('creates the dispatch order INSIDE the run transaction (createAggregate receives the same txn handle)', async () => {
    const { service, txn, progressions, orders } = makeDeps();
    progressions.findDispatchEligibleByIds.mockResolvedValue([
      makeRow({ id: 1, studentId: 100 }),
    ]);
    progressions.findByIdsForDispatch.mockResolvedValue([
      makeRow({ id: 1, certificateDispatchStatus: 'DISPATCHED' }),
    ]);

    await service.confirmDispatch([1], 7);

    expect(orders.createAggregate).toHaveBeenCalledTimes(1);
    const [, options] = orders.createAggregate.mock.calls[0];
    expect(options).toEqual({ transaction: txn });
  });

  it('a markManyDispatched CONFLICT therefore rolls the order back with everything else (no orphan order row)', async () => {
    const { service, progressions, orders } = makeDeps();
    progressions.findDispatchEligibleByIds.mockResolvedValue([
      makeRow({ id: 1, studentId: 100 }),
      makeRow({ id: 2, studentId: 100 }),
    ]);
    // race guard: fewer rows updated than requested -> CONFLICT thrown in-txn
    progressions.markManyDispatched.mockResolvedValue(1);

    await expect(service.confirmDispatch([1, 2], 7)).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    // the create ran, but strictly inside the txn that just rolled back
    expect(orders.createAggregate).toHaveBeenCalledTimes(1);
    expect(orders.createAggregate.mock.calls[0][1]).toEqual({
      transaction: expect.objectContaining({ id: 'the-run-txn' }),
    });
  });
});
