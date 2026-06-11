import { CertificateDispatchService } from '../../src/modules/certification/application/services/certificate-dispatch.service';

describe('CertificateDispatchService (stream certificates)', () => {
  function makeService(opts?: {
    slpEligible?: any[];
    streamEligible?: any[];
    autoBundled?: any[];
    students?: Map<number, any>;
  }) {
    const slpEligible = opts?.slpEligible ?? [];
    const streamEligible = opts?.streamEligible ?? [];
    const autoBundled = opts?.autoBundled ?? [];
    const studentMap =
      opts?.students ??
      new Map([
        [22, { id: 22, name: 'Asha', rollNo: 'R-22', dateOfBirth: null, franchiseId: 'F-1', programId: 3 }],
      ]);

    const progressions = {
      findDispatchEligibleByIds: jest.fn().mockResolvedValue(slpEligible),
      markManyDispatched: jest.fn().mockResolvedValue(slpEligible.length),
      findByIdsForDispatch: jest.fn().mockResolvedValue([]),
    };
    const students = {
      findById: jest.fn().mockImplementation((id: number) =>
        Promise.resolve(
          studentMap.has(id) ? { get: () => studentMap.get(id) } : null,
        ),
      ),
    };
    const orders = {
      findById: jest.fn(),
      createAggregate: jest.fn().mockResolvedValue({ toProps: () => ({ id: 900 }) }),
    };
    const shipments = { findByOrderId: jest.fn().mockResolvedValue(null) };
    const merge = { mergeForDispatch: jest.fn().mockResolvedValue(new Uint8Array([1])) };
    const transactions = {
      run: jest.fn().mockImplementation((fn: any) => fn({ /* txn */ })),
    };
    const events = { publish: jest.fn().mockResolvedValue(undefined) };
    const issuance = { approveCertificate: jest.fn() };
    const dispatchItems = {
      deleteByProgressionIds: jest.fn().mockResolvedValue(0),
      deleteByStreamCertificationIds: jest.fn().mockResolvedValue(0),
      createMany: jest.fn().mockResolvedValue([]),
    };
    const streamCertifications = {
      findDispatchEligibleByIds: jest.fn().mockResolvedValue(streamEligible),
      findDispatchEligibleByStudentIds: jest.fn().mockResolvedValue(autoBundled),
      markManyDispatched: jest
        .fn()
        .mockImplementation((ids: number[]) => Promise.resolve(ids.length)),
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
    return { service, progressions, dispatchItems, streamCertifications, merge };
  }

  const slpRow = { id: 1, studentId: 22, levelId: 5, marks: 80, createdBy: 44 };
  const streamRow = { id: 55, studentId: 22, streamId: 12, programId: 3, franchiseId: 'F-1', createdBy: 44 };

  it('dispatches stream certs alongside level certs', async () => {
    const { service, streamCertifications, dispatchItems } = makeService({
      slpEligible: [slpRow],
      streamEligible: [streamRow],
    });
    const result = await service.confirmDispatch([1], 7, undefined, [55]);

    expect(streamCertifications.markManyDispatched).toHaveBeenCalledWith(
      [55], 900, expect.any(Date), 7, expect.anything(),
    );
    expect(dispatchItems.deleteByStreamCertificationIds).toHaveBeenCalledWith(
      [55], expect.anything(),
    );
    expect(dispatchItems.createMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          itemType: 'CERTIFICATE',
          streamCertificationId: 55,
          progressionId: null,
          levelId: null,
          studentId: 22,
        }),
      ]),
      expect.anything(),
    );
    expect(result.dispatchedStreamCerts).toEqual([55]);
    expect(result.orderId).toBe(900);
  });

  it('auto-bundles eligible stream certs of the dispatched students', async () => {
    const { service, streamCertifications, dispatchItems } = makeService({
      slpEligible: [slpRow],
      autoBundled: [streamRow],
    });
    // No explicit streamCertIds — the student's stream cert rides along.
    const result = await service.confirmDispatch([1], 7);

    expect(
      streamCertifications.findDispatchEligibleByStudentIds,
    ).toHaveBeenCalledWith([22]);
    expect(streamCertifications.markManyDispatched).toHaveBeenCalledWith(
      [55], 900, expect.any(Date), 7, expect.anything(),
    );
    expect(dispatchItems.createMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ streamCertificationId: 55, studentId: 22 }),
      ]),
      expect.anything(),
    );
    expect(result.dispatchedStreamCerts).toEqual([55]);
    expect(result.skippedStreamCerts).toEqual([]);
  });

  it('dedupes when a stream cert is both explicit and auto-bundled', async () => {
    const { service, streamCertifications } = makeService({
      slpEligible: [slpRow],
      streamEligible: [streamRow],
      autoBundled: [streamRow],
    });
    const result = await service.confirmDispatch([1], 7, undefined, [55]);
    expect(streamCertifications.markManyDispatched).toHaveBeenCalledWith(
      [55], 900, expect.any(Date), 7, expect.anything(),
    );
    expect(result.dispatchedStreamCerts).toEqual([55]);
  });

  it('previewMergedPdf bundles the dispatched students stream certs', async () => {
    const { service, merge } = makeService({
      slpEligible: [slpRow],
      autoBundled: [streamRow],
    });
    await service.previewMergedPdf([1]);
    expect(merge.mergeForDispatch).toHaveBeenCalledWith([1], [55]);
  });

  it('dispatches with ONLY stream certs (no level ids)', async () => {
    const { service, progressions, streamCertifications } = makeService({
      slpEligible: [],
      streamEligible: [streamRow],
    });
    const result = await service.confirmDispatch([], 7, undefined, [55]);
    expect(progressions.markManyDispatched).not.toHaveBeenCalled();
    expect(streamCertifications.markManyDispatched).toHaveBeenCalled();
    expect(result.dispatched).toEqual([]);
    expect(result.dispatchedStreamCerts).toEqual([55]);
  });

  it('rejects a mix spanning two franchises', async () => {
    const students = new Map([
      [22, { id: 22, name: 'Asha', rollNo: 'R-22', dateOfBirth: null, franchiseId: 'F-1', programId: 3 }],
      [23, { id: 23, name: 'Ben', rollNo: 'R-23', dateOfBirth: null, franchiseId: 'F-2', programId: 3 }],
    ]);
    const { service } = makeService({
      slpEligible: [slpRow],
      streamEligible: [{ ...streamRow, studentId: 23 }],
      students,
    });
    await expect(
      service.confirmDispatch([1], 7, undefined, [55]),
    ).rejects.toThrow('single franchise');
  });

  it('previewMergedPdf validates stream cert eligibility', async () => {
    const { service, merge } = makeService({ streamEligible: [streamRow] });
    await service.previewMergedPdf([], [55]);
    expect(merge.mergeForDispatch).toHaveBeenCalledWith([], [55]);

    const { service: service2 } = makeService({ streamEligible: [] });
    await expect(service2.previewMergedPdf([], [55])).rejects.toThrow(
      'Stream certificates ineligible',
    );
  });

  it('throws CONFLICT when stream cert mark-dispatched races', async () => {
    const { service, streamCertifications } = makeService({
      slpEligible: [],
      streamEligible: [streamRow],
    });
    // Simulate concurrent dispatch: markManyDispatched returns 0 (already taken)
    streamCertifications.markManyDispatched.mockResolvedValue(0);
    await expect(service.confirmDispatch([], 7, undefined, [55])).rejects.toThrow(
      'Dispatch race',
    );
  });
});
