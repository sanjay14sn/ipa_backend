import { CertificateIssuanceService } from '../../src/modules/certification/application/services/certificate-issuance.service';

/**
 * A certificate request against a level with no usable template pool used to:
 * flip the parent progression to PENDING, mint zero child certificates, and
 * still report the student in `succeeded`. The student then appeared in no
 * admin queue, was blocked from re-requesting by the hasPendingCertificate
 * filter, and could never be approved — unrecoverable through the UI, reported
 * as success.
 */
function makeService(opts: { usableLevels?: number[] } = {}) {
  const { usableLevels = [5] } = opts;

  const progression = {
    bulkRequestCertificate: jest.fn().mockResolvedValue({ id: 101 }),
    findLevelsWithActiveTemplates: jest
      .fn()
      .mockResolvedValue(new Set(usableLevels)),
  };
  const students = {
    findManyByIdForFranchise: jest.fn().mockResolvedValue([
      { id: 22, programId: 3, levelId: 5 },
      { id: 23, programId: 3, levelId: 6 },
    ]),
    findByIdForFranchise: jest
      .fn()
      .mockResolvedValue({ id: 22, programId: 3, levelId: 5 }),
    getCertificateCompletionWindows: jest.fn().mockResolvedValue(new Map()),
  };
  const ciTrainingReads = {
    listEligibleForCertificate: jest.fn().mockResolvedValue([{ id: 8 }]),
  };
  const catalog = {
    findPassMarksByLevelIds: jest
      .fn()
      .mockResolvedValue(new Map([[5, 40], [6, 40]])),
    findLevelNamesByIds: jest
      .fn()
      .mockResolvedValue(new Map([[5, "Level 5"], [6, "Level 6"]])),
  };
  const tx = { run: jest.fn().mockImplementation((fn: any) => fn({})) };
  const outbox = { publish: jest.fn().mockResolvedValue(undefined) };
  const franchiseReader = {
    findById: jest.fn().mockResolvedValue({ name: "Test Franchise" }),
  };

  const service = new CertificateIssuanceService(
    progression as any,
    students as any,
    ciTrainingReads as any,
    catalog as any,
    tx as any,
    outbox as any,
    franchiseReader as any,
  );
  return { service, progression, tx };
}

const group = (levelId: number, studentId: number) => ({
  programId: 3,
  levelId,
  courseInstructorId: 8,
  students: [
    { studentId, marksObtained: 90, completionDate: '2026-01-01' },
  ],
});

describe('certificate request template-pool gate', () => {
  it('writes normally when the level has a usable template', async () => {
    const { service, progression } = makeService({ usableLevels: [5] });

    const result = await service.bulkRequestCertificate(1, 'FR1', {
      groups: [group(5, 22)],
    } as any);

    expect(progression.bulkRequestCertificate).toHaveBeenCalled();
    expect(result.succeeded).toEqual([22]);
    expect(result.failed).toEqual([]);
  });

  it('refuses the request instead of stranding it when no template exists', async () => {
    const { service, progression } = makeService({ usableLevels: [] });

    const result = await service.bulkRequestCertificate(1, 'FR1', {
      groups: [group(6, 23)],
    } as any);

    // Nothing may be written — the parent flip is what strands the student.
    expect(progression.bulkRequestCertificate).not.toHaveBeenCalled();
    expect(result.succeeded).toEqual([]);
    expect(result.failed).toEqual([
      { studentId: 23, error: expect.stringMatching(/template/i) },
    ]);
  });

  it('writes the usable level and reports only the unusable one as failed', async () => {
    const { service, progression } = makeService({ usableLevels: [5] });

    const result = await service.bulkRequestCertificate(1, 'FR1', {
      groups: [group(5, 22), group(6, 23)],
    } as any);

    expect(result.succeeded).toEqual([22]);
    expect(result.failed).toEqual([
      { studentId: 23, error: expect.stringMatching(/template/i) },
    ]);

    // The write must carry only the writable group.
    const written = progression.bulkRequestCertificate.mock.calls[0][2];
    expect(written.groups).toHaveLength(1);
    expect(written.groups[0].levelId).toBe(5);
  });

  it('reports succeeded from what was written, not from the input', async () => {
    const { service } = makeService({ usableLevels: [] });

    const result = await service.bulkRequestCertificate(1, 'FR1', {
      groups: [group(6, 23)],
    } as any);

    // The optimistic `succeeded` derived from input is what hid the bug.
    expect(result.succeeded).not.toContain(23);
  });
});
