jest.mock(
  '../../src/modules/certification/infrastructure/repositories/certificate.repository',
  () => ({ CertificateRepository: class {} }),
);
jest.mock(
  '../../src/modules/certification/infrastructure/repositories/certificate-template.repository',
  () => ({ CertificateTemplateRepository: class {} }),
);
jest.mock(
  '../../src/modules/certification/infrastructure/mappers/certificate.mapper',
  () => ({
    CertificateMapper: {
      toDomain: (record: any) => ({
        approve: (adminId: number) => ({
          toApprovalPatch: () => ({
            status: 'Issued',
            issueDate: '2026-05-08',
            certificatePdfPath: null,
            updatedBy: adminId,
          }),
          toProps: () => ({
            ...record,
            status: 'Issued',
            issueDate: '2026-05-08',
            certificatePdfPath: null,
            updatedBy: adminId,
          }),
        }),
      }),
    },
  }),
);
jest.mock(
  '../../src/modules/partner-identity/infrastructure/repositories/franchisee.repository',
  () => ({ FranchiseeRepository: class {} }),
);
jest.mock(
  '../../src/modules/academic-catalog/infrastructure/repositories/level.repository',
  () => ({ LevelRepository: class {} }),
);
jest.mock(
  '../../src/modules/academic-catalog/infrastructure/repositories/stream-transition.repository',
  () => ({ StreamTransitionRepository: class {} }),
);
jest.mock(
  '../../src/modules/students/infrastructure/repositories/student.repository',
  () => ({ StudentRepository: class {} }),
);
jest.mock(
  '../../src/modules/students/application/facades/students-read.facade',
  () => ({ StudentsReadFacade: class {} }),
);
jest.mock(
  '@ci-training/application/services/ci-training-read.facade',
  () => ({ CITrainingReadFacade: class {} }),
  { virtual: true },
);

import { CertificateIssuanceService } from '../../src/modules/certification/application/services/certificate-issuance.service';

describe('CertificateIssuanceService', () => {
  function makeService(overrides: {
    currentLevel?: Record<string, unknown> | null;
    nextLevel?: Record<string, unknown> | null;
    transition?: Record<string, unknown> | null;
    transitionLevel?: Record<string, unknown> | null;
    student?: Record<string, unknown> | null;
  } = {}) {
    const record = {
      id: 101,
      studentId: 22,
      instructorId: 8,
      franchiseId: 'F-1',
      programId: 3,
      levelId: 5,
      requestDate: '2026-05-01',
      marksObtained: 80,
      totalMarks: 100,
      issueDate: null,
      status: 'Pending',
      certificatePdfPath: null,
      rejectionReason: null,
      createdBy: 44,
      updatedBy: null,
    };

    const certificates = {
      findById: jest.fn().mockResolvedValue(record),
      update: jest.fn().mockResolvedValue(undefined),
    };
    const templates = {
      findActiveByProgram: jest.fn().mockResolvedValue({
        id: 1,
        templatePdfPath: 'templates/base.pdf',
        fieldCoordinates: {},
      }),
    };
    const students = {
      findById: jest.fn().mockResolvedValue(
        Object.prototype.hasOwnProperty.call(overrides, 'student')
          ? overrides.student
          : {
              id: 22,
              programId: 3,
              levelId: 5,
              name: 'Student One',
              email: 'student@example.test',
            },
      ),
    };
    const events = { publish: jest.fn().mockResolvedValue(undefined) };
    const levels = {
      findById: jest.fn().mockResolvedValue(
        Object.prototype.hasOwnProperty.call(overrides, 'currentLevel')
          ? overrides.currentLevel
          : {
              id: 5,
              programId: 3,
              streamId: 9,
              displayOrder: 1,
            },
      ),
      findNextAfterDisplayOrder: jest
        .fn()
        .mockResolvedValue(
          Object.prototype.hasOwnProperty.call(overrides, 'nextLevel')
            ? overrides.nextLevel
            : { id: 6 },
        ),
      findByStreamProgramDisplayOrder: jest
        .fn()
        .mockResolvedValue(
          Object.prototype.hasOwnProperty.call(overrides, 'transitionLevel')
            ? overrides.transitionLevel
            : { id: 20 },
        ),
    };
    const streamTransitions = {
      findOneForProgramFromStream: jest
        .fn()
        .mockResolvedValue(overrides.transition ?? null),
    };
    const studentRepository = {
      updateLevel: jest.fn().mockResolvedValue(undefined),
    };

    const service = new (CertificateIssuanceService as any)(
      certificates,
      templates,
      students,
      {},
      events,
      {},
      levels,
      streamTransitions,
      studentRepository,
    ) as CertificateIssuanceService;
    (service as any).buildPdfBytes = jest
      .fn()
      .mockResolvedValue(new Uint8Array([1, 2, 3]));

    return { service, certificates, levels, streamTransitions, studentRepository };
  }

  it('advances the student to the next level in the same stream when a certificate is approved', async () => {
    const { service, studentRepository } = makeService();

    await service.approveCertificate(101, 7);

    expect(studentRepository.updateLevel).toHaveBeenCalledWith(22, 6, 7);
  });

  it('uses the configured stream transition when the current stream has no next level', async () => {
    const { service, levels, streamTransitions, studentRepository } = makeService({
      nextLevel: null,
      transition: {
        id: 99,
        programId: 3,
        fromStreamId: 9,
        toStreamId: 10,
        toLevelDisplayOrder: 1,
      },
      transitionLevel: { id: 20 },
    });

    await service.approveCertificate(101, 7);

    expect(streamTransitions.findOneForProgramFromStream).toHaveBeenCalledWith(3, 9);
    expect(levels.findByStreamProgramDisplayOrder).toHaveBeenCalledWith(10, 3, 1);
    expect(studentRepository.updateLevel).toHaveBeenCalledWith(22, 20, 7);
  });

  it('rejects approval when the certificate level is not the student current level', async () => {
    const { service, certificates, studentRepository } = makeService({
      student: {
        id: 22,
        programId: 3,
        levelId: 6,
        name: 'Student One',
        email: 'student@example.test',
      },
    });

    await expect(service.approveCertificate(101, 7)).rejects.toThrow(
      'One or more students do not belong to this franchise or are not at the submitted program/level',
    );

    expect(certificates.update).not.toHaveBeenCalled();
    expect(studentRepository.updateLevel).not.toHaveBeenCalled();
  });
});
