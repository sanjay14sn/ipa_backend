import { CertificateDispatchService } from '../../src/modules/certification/application/services/certificate-dispatch.service';

/**
 * Builds a CertificateDispatchService instance with mocked dependencies focused
 * on the classify + approveSubset combined-flow methods. Other deps (orders,
 * shipments, merge, transactions, events) are stubbed but unused here.
 */
function makeDeps(opts: { classify?: any } = {}) {
  const progressions = {
    classifyForApproveAndDispatch: jest
      .fn()
      .mockResolvedValue(
        opts.classify ?? { approveIds: [], alreadyIssuedIds: [], ineligible: [] },
      ),
  };
  const students = { findById: jest.fn() };
  const orders = { findById: jest.fn(), createAggregate: jest.fn() };
  const shipments = { findByOrderId: jest.fn() };
  const merge = { mergeForDispatch: jest.fn() };
  const transactions = { run: jest.fn(async (fn: any) => fn({})) };
  const events = { publish: jest.fn() };
  const issuance = {
    approveCertificate: jest.fn().mockResolvedValue({ id: 0 }),
  };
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
  return { service, progressions, issuance };
}

describe('CertificateDispatchService — approveSubset (combined flow)', () => {
  it('throws BAD_REQUEST on empty ids', async () => {
    const { service } = makeDeps();
    await expect(service.approveSubset([], 7)).rejects.toThrow(/No certificate ids/);
  });

  it('throws BAD_REQUEST listing ineligible ids', async () => {
    const { service, issuance } = makeDeps({
      classify: {
        approveIds: [],
        alreadyIssuedIds: [],
        ineligible: [
          { id: 1, reason: 'status=REJECTED, dispatch=NOT_DISPATCHED' },
          { id: 2, reason: 'status=ISSUED, dispatch=DISPATCHED' },
        ],
      },
    });
    await expect(service.approveSubset([1, 2], 7)).rejects.toThrow(
      /Ineligible.*REJECTED.*DISPATCHED/,
    );
    expect(issuance.approveCertificate).not.toHaveBeenCalled();
  });

  it('pure-PENDING input: approves each, returns approved list', async () => {
    const { service, issuance } = makeDeps({
      classify: { approveIds: [10, 20], alreadyIssuedIds: [], ineligible: [] },
    });
    const result = await service.approveSubset([10, 20], 7);
    expect(result.approved).toEqual([10, 20]);
    expect(result.alreadyIssued).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(issuance.approveCertificate).toHaveBeenCalledTimes(2);
    expect(issuance.approveCertificate).toHaveBeenNthCalledWith(1, 10, 7);
    expect(issuance.approveCertificate).toHaveBeenNthCalledWith(2, 20, 7);
  });

  it('pure-ISSUED input: no approvals run, all reported as alreadyIssued', async () => {
    const { service, issuance } = makeDeps({
      classify: { approveIds: [], alreadyIssuedIds: [30, 40], ineligible: [] },
    });
    const result = await service.approveSubset([30, 40], 7);
    expect(result.approved).toEqual([]);
    expect(result.alreadyIssued).toEqual([30, 40]);
    expect(result.failed).toEqual([]);
    expect(issuance.approveCertificate).not.toHaveBeenCalled();
  });

  it('mixed input: approves PENDING only, reports the rest as alreadyIssued', async () => {
    const { service, issuance } = makeDeps({
      classify: { approveIds: [10], alreadyIssuedIds: [30, 40], ineligible: [] },
    });
    const result = await service.approveSubset([10, 30, 40], 7);
    expect(result.approved).toEqual([10]);
    expect(result.alreadyIssued).toEqual([30, 40]);
    expect(result.failed).toEqual([]);
    expect(issuance.approveCertificate).toHaveBeenCalledTimes(1);
    expect(issuance.approveCertificate).toHaveBeenCalledWith(10, 7);
  });

  it('captures per-id approval failures without aborting the rest', async () => {
    const { service, issuance } = makeDeps({
      classify: { approveIds: [10, 20, 30], alreadyIssuedIds: [], ineligible: [] },
    });
    issuance.approveCertificate
      .mockResolvedValueOnce({ id: 10 })
      .mockRejectedValueOnce(new Error('PDF gen failed'))
      .mockResolvedValueOnce({ id: 30 });

    const result = await service.approveSubset([10, 20, 30], 7);
    expect(result.approved).toEqual([10, 30]);
    expect(result.failed).toEqual([20]);
    expect(result.alreadyIssued).toEqual([]);
    expect(issuance.approveCertificate).toHaveBeenCalledTimes(3);
  });
});

describe('CertificateDispatchService — classifyForApproveAndDispatch (delegate)', () => {
  it('delegates straight to the repository', async () => {
    const expected = { approveIds: [1], alreadyIssuedIds: [], ineligible: [] };
    const { service, progressions } = makeDeps({ classify: expected });
    await expect(service.classifyForApproveAndDispatch([1])).resolves.toBe(expected);
    expect(progressions.classifyForApproveAndDispatch).toHaveBeenCalledWith([1]);
  });
});
