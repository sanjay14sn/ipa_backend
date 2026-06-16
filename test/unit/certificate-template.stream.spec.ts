jest.mock('fs', () => ({
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
  unlinkSync: jest.fn(),
}));

import { CertificateTemplateService } from '../../src/modules/certification/application/services/certificate-template.service';

// Stream-keyed templates were removed; certificates are now a named per-program
// POOL attached to levels. These cover the pool create/delete semantics.
describe('CertificateTemplateService (named pool)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  function makeService() {
    const templates = {
      findByProgram: jest.fn().mockResolvedValue([]),
      create: jest
        .fn()
        .mockImplementation((d: any) => Promise.resolve({ id: 1, ...d })),
      update: jest.fn().mockResolvedValue(undefined),
      destroy: jest.fn().mockResolvedValue(1),
      findById: jest.fn().mockResolvedValue({ id: 1 }),
    };
    const levelTemplates = {
      deleteByTemplateId: jest.fn().mockResolvedValue(undefined),
    };
    const service = new CertificateTemplateService(
      templates as any,
      levelTemplates as any,
    );
    return { service, templates, levelTemplates };
  }

  const pdf = { mimetype: 'application/pdf', buffer: Buffer.from('%PDF') };

  it('always inserts a new named pool template (no upsert)', async () => {
    const { service, templates } = makeService();
    await service.uploadAndSaveTemplate(3, 7, pdf as any, { name: 'Foundation' });
    expect(templates.create).toHaveBeenCalledWith(
      expect.objectContaining({ programId: 3, name: 'Foundation', createdBy: 7 }),
    );
  });

  it('requires a name on upload', async () => {
    const { service, templates } = makeService();
    await expect(
      service.uploadAndSaveTemplate(3, 7, pdf as any, {}),
    ).rejects.toThrow(/name is required/i);
    expect(templates.create).not.toHaveBeenCalled();
  });

  it('rejects non-PDF uploads', async () => {
    const { service, templates } = makeService();
    await expect(
      service.uploadAndSaveTemplate(
        3,
        7,
        { mimetype: 'image/png', buffer: Buffer.from('x') } as any,
        { name: 'X' },
      ),
    ).rejects.toThrow(/PDF/);
    expect(templates.create).not.toHaveBeenCalled();
  });

  it('deleteTemplate detaches from every level then destroys', async () => {
    const { service, templates, levelTemplates } = makeService();
    await service.deleteTemplate(9);
    expect(levelTemplates.deleteByTemplateId).toHaveBeenCalledWith(9);
    expect(templates.destroy).toHaveBeenCalledWith({ id: 9 });
  });
});
