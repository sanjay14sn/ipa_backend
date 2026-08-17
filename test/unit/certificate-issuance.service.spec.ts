import { CertificateIssuanceService } from '../../src/modules/certification/application/services/certificate-issuance.service';

describe('CertificateIssuanceService', () => {
  function makeService() {
    const progression = {
      listCertificatesForFranchise: jest.fn().mockResolvedValue(['franchise-cert']),
      listCertificatesForStudent: jest.fn().mockResolvedValue(['student-cert']),
      listCertificatesForAdmin: jest.fn().mockResolvedValue(['admin-cert']),
      listCertificateSummariesForAdmin: jest.fn().mockResolvedValue(['summary']),
      bulkRequestCertificate: jest.fn().mockResolvedValue({ id: 101 }),
      // Levels 5 and 6 carry a usable template pool; the request path refuses
      // to write for any level that does not.
      findLevelsWithActiveTemplates: jest
        .fn()
        .mockImplementation(async (levelIds: number[]) => new Set(levelIds)),
      approveCertificate: jest.fn().mockResolvedValue({ id: 101, status: 'Issued' }),
      buildCertificatePdfBuffer: jest
        .fn()
        .mockResolvedValue(Buffer.from([1, 2, 3])),
      rejectCertificate: jest.fn().mockResolvedValue({ id: 101, status: 'Rejected' }),
    };
    const students = {
      findByIdForFranchise: jest.fn().mockResolvedValue({ id: 22, programId: 3, levelId: 5 }),
      findManyByIdForFranchise: jest.fn().mockResolvedValue([{ id: 22, programId: 3, levelId: 5 }]),
      getCertificateCompletionWindows: jest.fn().mockResolvedValue(new Map()),
    };
    const ciTrainingReads = {
      listEligibleForCertificate: jest.fn().mockResolvedValue([{ id: 8 }]),
    };
    const catalog = {
      findPassMarksByLevelIds: jest.fn().mockResolvedValue(new Map([[5, 40], [6, 40]])),
      findLevelNamesByIds: jest
        .fn()
        .mockResolvedValue(new Map([[5, "Level 5"], [6, "Level 6"]])),
    };
    const tx = { run: jest.fn().mockImplementation((fn: any) => fn({ /* fake transaction */ })) };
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

    return { service, progression, students, ciTrainingReads, catalog, tx };
  }

  it('delegates certificate read and admin actions to student progression', async () => {
    const { service, progression } = makeService();

    await expect(service.listForFranchise('F-1', { page: 2 })).resolves.toEqual([
      'franchise-cert',
    ]);
    await expect(service.approveCertificate(101, 7, 303)).resolves.toEqual({
      id: 101,
      status: 'Issued',
    });
    await expect(service.rejectCertificate(101, 'bad scan', 7)).resolves.toEqual({
      id: 101,
      status: 'Rejected',
    });

    expect(progression.listCertificatesForFranchise).toHaveBeenCalledWith('F-1', {
      page: 2,
    });
    expect(progression.approveCertificate).toHaveBeenCalledWith(101, 7, 303);
    expect(progression.rejectCertificate).toHaveBeenCalledWith(101, 'bad scan', 7);
  });

  it('creates a bulk certificate request after validating instructor and students', async () => {
    const { service, progression, students, ciTrainingReads, tx } = makeService();
    const dto = {
      groups: [{
        programId: 3,
        levelId: 5,
        courseInstructorId: 8,
        students: [{ studentId: 22, marksObtained: 80, completionDate: '2025-01-01' }],
      }],
    };

    await expect(service.bulkRequestCertificate(44, 'F-1', dto as any)).resolves.toEqual({
      succeeded: [22],
      failed: [],
    });

    expect(ciTrainingReads.listEligibleForCertificate).toHaveBeenCalledWith('F-1', [5], 3);
    expect(students.findManyByIdForFranchise).toHaveBeenCalledWith([22], 'F-1');
    expect(tx.run).toHaveBeenCalled();
    expect(progression.bulkRequestCertificate).toHaveBeenCalledWith(
      44, 'F-1', dto, expect.objectContaining({ transaction: expect.anything() }),
    );
  });

  it('rejects a bulk certificate request when the instructor is not eligible', async () => {
    const { service, progression, ciTrainingReads } = makeService();
    ciTrainingReads.listEligibleForCertificate.mockResolvedValue([]);

    await expect(
      service.bulkRequestCertificate(44, 'F-1', {
        groups: [{ programId: 3, levelId: 5, courseInstructorId: 8, students: [{ studentId: 22 }] }],
      } as any),
    ).rejects.toThrow('Selected course instructor is not eligible for this student level');

    expect(progression.bulkRequestCertificate).not.toHaveBeenCalled();
  });

  it('rejects a bulk certificate request when a student is on another program or level', async () => {
    const { service, progression, students } = makeService();
    students.findManyByIdForFranchise.mockResolvedValue([{ id: 22, programId: 3, levelId: 6 }]);

    await expect(
      service.bulkRequestCertificate(44, 'F-1', {
        groups: [{ programId: 3, levelId: 5, courseInstructorId: 8, students: [{ studentId: 22 }] }],
      } as any),
    ).rejects.toThrow('One or more students do not belong to this franchise');

    expect(progression.bulkRequestCertificate).not.toHaveBeenCalled();
  });

  it('validates CI eligibility per group and fails if any group is ineligible', async () => {
    const { service, progression, ciTrainingReads } = makeService();
    // First group's CI is eligible (id 8), second group's CI (id 99) is not
    ciTrainingReads.listEligibleForCertificate
      .mockResolvedValueOnce([{ id: 8 }])
      .mockResolvedValueOnce([]);

    await expect(
      service.bulkRequestCertificate(44, 'F-1', {
        groups: [
          { programId: 3, levelId: 5, courseInstructorId: 8, students: [{ studentId: 22 }] },
          { programId: 3, levelId: 6, courseInstructorId: 99, students: [{ studentId: 23 }] },
        ],
      } as any),
    ).rejects.toThrow('Selected course instructor is not eligible for this student level');

    expect(progression.bulkRequestCertificate).not.toHaveBeenCalled();
  });

  it('rejects a single certificate request when marks are below the level pass mark', async () => {
    const { service, progression, catalog } = makeService();
    catalog.findPassMarksByLevelIds.mockResolvedValue(new Map([[5, 40]]));

    await expect(
      service.bulkRequestCertificate(44, 'F-1', {
        groups: [{
          programId: 3,
          levelId: 5,
          courseInstructorId: 8,
          students: [{ studentId: 22, marksObtained: 30, completionDate: '2025-01-01' }],
        }],
      } as any),
    ).rejects.toThrow('Student not eligible for certificate request');

    expect(progression.bulkRequestCertificate).not.toHaveBeenCalled();
  });

  it('creates certificate requests only for students meeting the pass mark in bulk', async () => {
    const { service, progression, students, catalog } = makeService();
    students.findManyByIdForFranchise.mockResolvedValue([
      { id: 22, programId: 3, levelId: 5 },
      { id: 23, programId: 3, levelId: 5 },
      { id: 24, programId: 3, levelId: 5 },
    ]);
    catalog.findPassMarksByLevelIds.mockResolvedValue(new Map([[5, 40]]));
    const dto = {
      groups: [{
        programId: 3,
        levelId: 5,
        courseInstructorId: 8,
        students: [
          { studentId: 22, marksObtained: 80, completionDate: '2025-01-01' },
          { studentId: 23, marksObtained: 35, completionDate: '2025-01-01' },
          { studentId: 24, marksObtained: 40, completionDate: '2025-01-01' },
        ],
      }],
    };

    await expect(service.bulkRequestCertificate(44, 'F-1', dto as any)).resolves.toEqual({
      succeeded: [22, 24],
      failed: [{ studentId: 23, error: 'Student not eligible for certificate request' }],
    });

    expect(progression.bulkRequestCertificate).toHaveBeenCalledWith(
      44,
      'F-1',
      {
        groups: [{
          programId: 3,
          levelId: 5,
          courseInstructorId: 8,
          students: [
            { studentId: 22, marksObtained: 80, completionDate: '2025-01-01' },
            { studentId: 24, marksObtained: 40, completionDate: '2025-01-01' },
          ],
        }],
      },
      expect.objectContaining({ transaction: expect.anything() }),
    );
  });
});
