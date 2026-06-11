import { StreamCertificateService } from '../../src/modules/students/application/services/stream-certificate.service';

jest.mock('fs');

describe('StreamCertificateService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  function makeService() {
    const repo = {
      findById: jest.fn(),
      findByStudentAndStream: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation((d: any) =>
        Promise.resolve({ id: 55, certificateStatus: 'PENDING', ...d })),
      setIssued: jest.fn().mockResolvedValue(undefined),
    };
    const certTemplates = {
      findActiveByStream: jest.fn().mockResolvedValue({
        id: 4, templatePdfPath: 'certificate-templates/t.pdf',
        fieldCoordinates: { student_name: { rect: [0, 0, 10, 10] } },
      }),
    };
    const renderer = { render: jest.fn().mockResolvedValue(new Uint8Array([1])) };
    const levels = { findById: jest.fn() };
    const streams = { findById: jest.fn().mockResolvedValue({ id: 12, name: 'Junior' }) };
    const franchisees = { findById: jest.fn().mockResolvedValue({ get: () => ({ name: 'F', franchiseeSignature: null }) }) };
    const franchises = { findById: jest.fn().mockResolvedValue({ get: () => ({ name: 'Acme Centre' }) }) };
    const studentsFacade = { findById: jest.fn().mockResolvedValue({ id: 22, name: 'Asha', email: 'a@x.com', franchiseId: 'F-1', programId: 3 }) };
    const events = { publish: jest.fn().mockResolvedValue(undefined) };
    const service = new StreamCertificateService(
      repo as any, certTemplates as any, renderer as any, levels as any,
      streams as any, franchisees as any, franchises as any,
      studentsFacade as any, events as any,
    );
    return { service, repo, certTemplates, renderer, levels, events, studentsFacade };
  }

  const input = {
    studentId: 22, completedLevelId: 5, programId: 3,
    franchiseId: 'F-1', requestedBy: 44, actorId: 7,
  };

  it('does nothing when the completed level is mid-stream', async () => {
    const { service, repo, levels } = makeService();
    levels.findById
      .mockResolvedValueOnce({ id: 5, streamId: 12, nextLevelId: 6 })
      .mockResolvedValueOnce({ id: 6, streamId: 12 });
    await expect(service.onLevelCertificateIssued(input)).resolves.toBeNull();
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('issues a stream certificate when the terminal level completes', async () => {
    const { service, repo, levels, events } = makeService();
    levels.findById.mockResolvedValueOnce({ id: 5, streamId: 12, nextLevelId: null });
    repo.findById.mockResolvedValue({
      id: 55, studentId: 22, streamId: 12, programId: 3, franchiseId: 'F-1',
      certificateStatus: 'PENDING', createdBy: 44,
    });
    await service.onLevelCertificateIssued(input);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({
      studentId: 22, streamId: 12, certificateStatus: 'PENDING', createdBy: 44,
    }));
    expect(repo.setIssued).toHaveBeenCalledWith(55, 'certificates/stream-cert-55.pdf', 7);
    expect(events.publish).toHaveBeenCalledWith(
      'certification.stream-certificate-issued',
      expect.objectContaining({ streamCertificationId: 55, studentId: 22 }),
    );
  });

  it('issues when the next level belongs to a different stream', async () => {
    const { service, repo, levels } = makeService();
    levels.findById
      .mockResolvedValueOnce({ id: 5, streamId: 12, nextLevelId: 9 })
      .mockResolvedValueOnce({ id: 9, streamId: 13 });
    repo.findById.mockResolvedValue({
      id: 55, studentId: 22, streamId: 12, programId: 3, franchiseId: 'F-1',
      certificateStatus: 'PENDING', createdBy: 44,
    });
    await service.onLevelCertificateIssued(input);
    expect(repo.setIssued).toHaveBeenCalled();
  });

  it('leaves the row PENDING (no throw) when no stream template exists', async () => {
    const { service, repo, levels, certTemplates, events } = makeService();
    levels.findById.mockResolvedValueOnce({ id: 5, streamId: 12, nextLevelId: null });
    certTemplates.findActiveByStream.mockResolvedValue(null);
    repo.findById.mockResolvedValue({
      id: 55, studentId: 22, streamId: 12, programId: 3, franchiseId: 'F-1',
      certificateStatus: 'PENDING', createdBy: 44,
    });
    await expect(service.onLevelCertificateIssued(input)).resolves.toMatchObject({
      certificateStatus: 'PENDING',
    });
    expect(repo.setIssued).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('is idempotent: an already-ISSUED row is returned untouched', async () => {
    const { service, repo, levels } = makeService();
    levels.findById.mockResolvedValueOnce({ id: 5, streamId: 12, nextLevelId: null });
    repo.findByStudentAndStream.mockResolvedValue({ id: 55, certificateStatus: 'ISSUED' });
    await service.onLevelCertificateIssued(input);
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.setIssued).not.toHaveBeenCalled();
  });

  it('issuePending throws when template is missing', async () => {
    const { service, repo, certTemplates } = makeService();
    certTemplates.findActiveByStream.mockResolvedValue(null);
    repo.findById.mockResolvedValue({
      id: 55, studentId: 22, streamId: 12, programId: 3, franchiseId: 'F-1',
      certificateStatus: 'PENDING', createdBy: 44,
    });
    await expect(service.issuePending(55, 7)).rejects.toThrow(
      'Stream certificate template not found',
    );
  });

  it('issuePending rejects non-PENDING rows', async () => {
    const { service, repo } = makeService();
    repo.findById.mockResolvedValue({ id: 55, certificateStatus: 'ISSUED' });
    await expect(service.issuePending(55, 7)).rejects.toThrow(
      'Stream certificate is not in Pending state',
    );
  });

  it('throws when student not found during auto-issuance', async () => {
    const { service, repo, levels, studentsFacade } = makeService();
    levels.findById.mockResolvedValueOnce({ id: 5, streamId: 12, nextLevelId: null });
    studentsFacade.findById.mockResolvedValue(null);
    repo.findByStudentAndStream.mockResolvedValue(null);
    repo.create.mockResolvedValue({ id: 55, certificateStatus: 'PENDING', studentId: 22, streamId: 12, programId: 3, franchiseId: 'F-1', createdBy: 44 });
    repo.findById.mockResolvedValue({ id: 55, studentId: 22, streamId: 12, programId: 3, franchiseId: 'F-1', certificateStatus: 'PENDING', createdBy: 44 });
    await expect(service.onLevelCertificateIssued(input)).rejects.toThrow('Student not found');
  });
});
