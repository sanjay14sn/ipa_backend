import { CertificateIssuanceService } from '../../src/modules/certification/application/services/certificate-issuance.service';

describe('CertificateIssuanceService', () => {
  function makeService() {
    const progression = {
      listCertificatesForFranchise: jest.fn().mockResolvedValue(['franchise-cert']),
      listCertificatesForStudent: jest.fn().mockResolvedValue(['student-cert']),
      listCertificatesForAdmin: jest.fn().mockResolvedValue(['admin-cert']),
      listCertificateSummariesForAdmin: jest.fn().mockResolvedValue(['summary']),
      bulkRequestCertificate: jest.fn().mockResolvedValue({ id: 101 }),
      approveCertificate: jest.fn().mockResolvedValue({ id: 101, status: 'Issued' }),
      buildCertificatePdfBuffer: jest
        .fn()
        .mockResolvedValue(Buffer.from([1, 2, 3])),
      rejectCertificate: jest.fn().mockResolvedValue({ id: 101, status: 'Rejected' }),
    };
    const students = {
      findByIdForFranchise: jest.fn().mockResolvedValue({
        id: 22,
        programId: 3,
        levelId: 5,
      }),
    };
    const ciTrainingReads = {
      listEligibleForCertificate: jest.fn().mockResolvedValue([{ id: 8 }]),
    };
    const service = new CertificateIssuanceService(
      progression as any,
      students as any,
      ciTrainingReads as any,
    );

    return { service, progression, students, ciTrainingReads };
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
    const { service, progression, students, ciTrainingReads } = makeService();
    const dto = {
      programId: 3,
      levelId: 5,
      courseInstructorId: 8,
      students: [{ studentId: 22, marksObtained: 80, totalMarks: 100 }],
    };

    await expect(service.bulkRequestCertificate(44, 'F-1', dto as any)).resolves.toEqual({
      id: 101,
    });

    expect(ciTrainingReads.listEligibleForCertificate).toHaveBeenCalledWith(
      'F-1',
      [5],
      3,
    );
    expect(students.findByIdForFranchise).toHaveBeenCalledWith(22, 'F-1');
    expect(progression.bulkRequestCertificate).toHaveBeenCalledWith(
      44,
      'F-1',
      dto,
    );
  });

  it('rejects a bulk certificate request when the instructor is not eligible', async () => {
    const { service, progression, ciTrainingReads } = makeService();
    ciTrainingReads.listEligibleForCertificate.mockResolvedValue([]);

    await expect(
      service.bulkRequestCertificate(44, 'F-1', {
        programId: 3,
        levelId: 5,
        courseInstructorId: 8,
        students: [{ studentId: 22, marksObtained: 80, totalMarks: 100 }],
      } as any),
    ).rejects.toThrow(
      'Selected course instructor is not eligible for this student level',
    );

    expect(progression.bulkRequestCertificate).not.toHaveBeenCalled();
  });

  it('rejects a bulk certificate request when a student is on another program or level', async () => {
    const { service, progression, students } = makeService();
    students.findByIdForFranchise.mockResolvedValue({
      id: 22,
      programId: 3,
      levelId: 6,
    });

    await expect(
      service.bulkRequestCertificate(44, 'F-1', {
        programId: 3,
        levelId: 5,
        courseInstructorId: 8,
        students: [{ studentId: 22, marksObtained: 80, totalMarks: 100 }],
      } as any),
    ).rejects.toThrow(
      'One or more students do not belong to this franchise or are not at the submitted program/level',
    );

    expect(progression.bulkRequestCertificate).not.toHaveBeenCalled();
  });
});
