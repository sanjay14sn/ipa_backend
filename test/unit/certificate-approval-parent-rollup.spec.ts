import { StudentLevelProgressionService } from '../../src/modules/students/application/services/student-level-progression.service';

/**
 * Regression net for the parent/child certificate-status drift.
 *
 * Certificates moved onto `student_level_certificates` child rows, but the
 * parent `student_level_progressions.certificateStatus` is still what anchors
 * every downstream date — StudentRepository.getLatestIssuedCompletionMap,
 * getCertificateCompletionWindows and findEligibleByFranchise all filter on
 * ISSUED. When approve stopped writing the parent, those queries silently
 * matched zero rows, the lifecycle deadline fell back to dateOfJoining, and the
 * nightly job deactivated students who were progressing normally.
 *
 * The service-level lifecycle spec cannot catch this: it injects
 * `previousCompletedAt` directly and mocks away the repository that produces it.
 * These tests assert the write itself.
 */

const PDF = Buffer.from('%PDF-1.4 fake');

function makeDeps(
  opts: {
    pending?: any[];
    templateActive?: boolean;
    nextLevelId?: number | null;
  } = {},
) {
  const {
    pending = [{ id: 11, certificateTemplateId: 5, certificateStatus: 'PENDING' }],
    templateActive = true,
    nextLevelId = 2,
  } = opts;

  const repo = {
    findById: jest.fn().mockResolvedValue({
      id: 100,
      studentId: 7,
      levelId: 1,
      marks: 80,
      createdBy: 3,
      completedAt: new Date('2026-01-10'),
    }),
    setCertificateIssued: jest.fn().mockResolvedValue(undefined),
    setCertificateRejected: jest.fn().mockResolvedValue(undefined),
    create: jest.fn(),
    destroy: jest.fn(),
  };
  const studentsFacade = {
    findById: jest.fn().mockResolvedValue({
      id: 7,
      name: 'Test Student',
      franchiseId: 'FR1',
      programId: 9,
      levelId: 1,
      email: null,
    }),
  };
  const studentRepo = {
    updateLevel: jest.fn().mockResolvedValue(undefined),
    markCompleted: jest.fn().mockResolvedValue(undefined),
  };
  const levels = {
    findById: jest.fn().mockResolvedValue({ id: 1, nextLevelId, displayOrder: 1 }),
  };
  const certTemplates = {
    findById: jest.fn().mockResolvedValue({ id: 5, name: 'Tpl', isActive: templateActive }),
  };
  const slcRepo = {
    findByProgressionId: jest.fn().mockResolvedValue(pending),
    findById: jest.fn().mockResolvedValue(pending[0]),
    setCertificateIssued: jest.fn().mockResolvedValue(undefined),
    setCertificateRejected: jest.fn().mockResolvedValue(undefined),
  };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };

  const service = new StudentLevelProgressionService(
    repo as any,
    studentsFacade as any,
    studentRepo as any,
    levels as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    certTemplates as any,
    {} as any,
    slcRepo as any,
    {} as any,
    events as any,
  );

  // The PDF renderer is reached through a private helper; stub it so the test
  // exercises the status bookkeeping rather than pdfmake.
  jest
    .spyOn(service as any, 'buildPdfBytesForTemplate')
    .mockResolvedValue(PDF);
  // Keep the filesystem out of a unit test.
  jest.spyOn(service as any, 'createForLevel').mockResolvedValue({ id: 101 });

  return { service, repo, slcRepo, studentRepo };
}

describe('approveCertificate parent rollup', () => {
  beforeEach(() => {
    // fs is used directly for the certificate PDF write.
    const fs = require('fs');
    jest.spyOn(fs, 'mkdirSync').mockReturnValue(undefined as any);
    jest.spyOn(fs, 'writeFileSync').mockReturnValue(undefined as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('marks the parent progression ISSUED so the lifecycle anchor resolves', async () => {
    const { service, repo } = makeDeps();

    await service.approveCertificate(100, 3);

    expect(repo.setCertificateIssued).toHaveBeenCalledWith(
      100,
      'certificates/progression-100-template-5.pdf',
      3,
    );
  });

  it('still rolls the parent up when only some children could be issued', async () => {
    // Two pending children; the second template is missing, so it is skipped.
    const { service, repo, slcRepo } = makeDeps({
      pending: [
        { id: 11, certificateTemplateId: 5, certificateStatus: 'PENDING' },
        { id: 12, certificateTemplateId: 6, certificateStatus: 'PENDING' },
      ],
    });
    // Second lookup returns an inactive template.
    (service as any).certTemplates.findById = jest
      .fn()
      .mockResolvedValueOnce({ id: 5, name: 'Tpl', isActive: true })
      .mockResolvedValueOnce({ id: 6, name: 'Old', isActive: false });

    await service.approveCertificate(100, 3);

    expect(slcRepo.setCertificateIssued).toHaveBeenCalledTimes(1);
    // Requiring every child to reach ISSUED would strand the parent forever.
    expect(repo.setCertificateIssued).toHaveBeenCalledTimes(1);
  });

  it('does not touch the parent when nothing could be issued', async () => {
    const { service, repo } = makeDeps({ templateActive: false });

    await expect(service.approveCertificate(100, 3)).rejects.toThrow();

    expect(repo.setCertificateIssued).not.toHaveBeenCalled();
  });
});

describe('rejectCertificate parent rollup', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('flips the parent to REJECTED once every child is rejected', async () => {
    const { service, repo, slcRepo } = makeDeps();
    slcRepo.findById = jest
      .fn()
      .mockResolvedValue({ id: 11, progressionId: 100, certificateStatus: 'PENDING' });
    slcRepo.findByProgressionId = jest
      .fn()
      .mockResolvedValue([{ id: 11, certificateStatus: 'REJECTED' }]);

    await service.rejectCertificate(11, 'bad marks', 3);

    expect(repo.setCertificateRejected).toHaveBeenCalledWith(100, 'bad marks', 3);
  });

  it('leaves the parent alone while a sibling is still pending', async () => {
    const { service, repo, slcRepo } = makeDeps();
    slcRepo.findById = jest
      .fn()
      .mockResolvedValue({ id: 11, progressionId: 100, certificateStatus: 'PENDING' });
    slcRepo.findByProgressionId = jest.fn().mockResolvedValue([
      { id: 11, certificateStatus: 'REJECTED' },
      { id: 12, certificateStatus: 'PENDING' },
    ]);

    await service.rejectCertificate(11, 'bad marks', 3);

    expect(repo.setCertificateRejected).not.toHaveBeenCalled();
  });
});
