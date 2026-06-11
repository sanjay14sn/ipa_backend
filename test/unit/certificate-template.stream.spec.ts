jest.mock('fs', () => ({
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
  unlinkSync: jest.fn(),
}));

import * as fs from 'fs';
import { CertificateTemplateService } from '../../src/modules/certification/application/services/certificate-template.service';

describe('CertificateTemplateService (stream templates)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  function makeService() {
    const templates = {
      findActiveByProgram: jest.fn().mockResolvedValue(null),
      findActiveByStream: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation((d: any) => Promise.resolve({ id: 1, ...d })),
      update: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn().mockResolvedValue({ id: 1 }),
    };
    const service = new CertificateTemplateService(templates as any);
    return { service, templates };
  }

  const pdf = { mimetype: 'application/pdf', buffer: Buffer.from('%PDF') };

  it('creates a stream-keyed template when streamId is given', async () => {
    const { service, templates } = makeService();
    await service.uploadAndSaveTemplate(3, 7, pdf as any, {}, 12);
    expect(templates.findActiveByStream).toHaveBeenCalledWith(12);
    expect(templates.findActiveByProgram).not.toHaveBeenCalled();
    expect(templates.create).toHaveBeenCalledWith(
      expect.objectContaining({ programId: 3, streamId: 12 }),
    );
  });

  it('updates the existing active stream template instead of duplicating', async () => {
    const { service, templates } = makeService();
    templates.findActiveByStream.mockResolvedValue({
      id: 9, certificateTitle: 'T', issuerName: 'I', additionalText: null, isActive: true,
    });
    await service.uploadAndSaveTemplate(3, 7, pdf as any, {}, 12);
    expect(templates.update).toHaveBeenCalledWith(
      { id: 9 },
      expect.objectContaining({ updatedBy: 7 }),
    );
    expect(templates.create).not.toHaveBeenCalled();
  });

  it('keeps the program-keyed (level) path when streamId is absent', async () => {
    const { service, templates } = makeService();
    await service.uploadAndSaveTemplate(3, 7, pdf as any, {});
    expect(templates.findActiveByProgram).toHaveBeenCalledWith(3);
    expect(templates.create).toHaveBeenCalledWith(
      expect.objectContaining({ programId: 3, streamId: null }),
    );
  });
});
