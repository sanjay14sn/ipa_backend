jest.mock('fs', () => ({
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
  unlinkSync: jest.fn(),
}));

import { DatabaseError, ForeignKeyConstraintError } from '@sequelize/core';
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

  it('replaceTemplateFile swaps the PDF on the same row and keeps level attachments', async () => {
    const { service, templates, levelTemplates } = makeService();
    templates.findById.mockResolvedValue({
      id: 5,
      programId: 3,
      templatePdfPath: 'certificate-templates/old.pdf',
    });
    await service.replaceTemplateFile(5, 7, pdf as any, {
      fieldCoordinates: { year: { rect: [1, 2, 3, 4] } },
    });
    expect(templates.create).not.toHaveBeenCalled();
    expect(templates.update).toHaveBeenCalledWith(
      { id: 5 },
      expect.objectContaining({
        templatePdfPath: expect.stringMatching(/^certificate-templates\/template-3-/),
        fieldCoordinates: { year: { rect: [1, 2, 3, 4] } },
        updatedBy: 7,
      }),
    );
    expect(levelTemplates.deleteByTemplateId).not.toHaveBeenCalled();
  });

  it('replaceTemplateFile 404s on a missing template and writes nothing', async () => {
    const { service, templates } = makeService();
    templates.findById.mockResolvedValue(null);
    await expect(
      service.replaceTemplateFile(99, 7, pdf as any, {}),
    ).rejects.toThrow(/not found/i);
    expect(templates.update).not.toHaveBeenCalled();
  });

  it('replaceTemplateFile rejects non-PDF files', async () => {
    const { service, templates } = makeService();
    await expect(
      service.replaceTemplateFile(
        5,
        7,
        { mimetype: 'image/png', buffer: Buffer.from('x') } as any,
        {},
      ),
    ).rejects.toThrow(/PDF/);
    expect(templates.update).not.toHaveBeenCalled();
  });

  it('deleteTemplate detaches from every level then destroys', async () => {
    const { service, templates, levelTemplates } = makeService();
    await service.deleteTemplate(9);
    expect(levelTemplates.deleteByTemplateId).toHaveBeenCalledWith(9);
    expect(templates.destroy).toHaveBeenCalledWith({ id: 9 });
  });

  // A template with issued student certificates cannot be deleted (RESTRICT
  // FK). PG < 18 raises 23503 → ForeignKeyConstraintError; PG 18+ raises
  // 23001 → generic DatabaseError. Both must surface the friendly message.
  it('deleteTemplate maps ForeignKeyConstraintError (PG < 18) to the issued-certs message', async () => {
    const { service, templates } = makeService();
    templates.destroy.mockRejectedValue(
      new ForeignKeyConstraintError({
        message: 'violates foreign key constraint',
        cause: Object.assign(new Error('violates foreign key constraint'), {
          sql: 'DELETE FROM "certificate_template"',
        }),
      }),
    );
    await expect(service.deleteTemplate(9)).rejects.toThrow(
      /already been issued to students/,
    );
  });

  it('deleteTemplate maps SQLSTATE 23001 (PG 18+) to the issued-certs message', async () => {
    const { service, templates } = makeService();
    const pgErr = Object.assign(
      new Error(
        'update or delete on table "certificate_template" violates RESTRICT setting of foreign key constraint',
      ),
      { code: '23001' },
    );
    templates.destroy.mockRejectedValue(new DatabaseError(pgErr as any));
    await expect(service.deleteTemplate(9)).rejects.toThrow(
      /already been issued to students/,
    );
  });

  it('deleteTemplate rethrows unrelated database errors untouched', async () => {
    const { service, templates } = makeService();
    const pgErr = Object.assign(new Error('numeric field overflow'), {
      code: '22003',
    });
    templates.destroy.mockRejectedValue(new DatabaseError(pgErr as any));
    await expect(service.deleteTemplate(9)).rejects.toThrow(
      /numeric field overflow/,
    );
  });
});
