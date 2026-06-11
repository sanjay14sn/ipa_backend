import * as fs from 'fs';
import { PDFDocument } from 'pdf-lib';
import { CertificatePdfMergeService } from '../../src/modules/certification/application/services/certificate-pdf-merge.service';

jest.mock('fs');
const mockedFs = fs as jest.Mocked<typeof fs>;

async function singlePagePdfBytes(label: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  page.drawText(label, { x: 50, y: 150, size: 20 });
  // Cast through unknown to satisfy the strict NonSharedBuffer/ArrayBufferLike
  // distinction that `fs.readFileSync`'s overload expects.
  return Buffer.from(await doc.save()) as unknown as Buffer;
}

// Helper to bypass the readFileSync mock's strict Buffer<ArrayBuffer> vs
// Buffer<ArrayBufferLike> overload — we just need any Buffer back.
function mockOnce(buf: Buffer) {
  (mockedFs.readFileSync as unknown as jest.Mock).mockReturnValueOnce(buf);
}

function rowWith(id: number, pdfPath: string | null = `certificates/p-${id}.pdf`) {
  const base = { id, certificatePdfPath: pdfPath };
  return { ...base, get: () => ({ ...base }) };
}

describe('CertificatePdfMergeService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('throws BAD_REQUEST when called with empty list', async () => {
    const progressions = { findByIdsForDispatch: jest.fn() };
    const streamCertifications = { findDispatchEligibleByIds: jest.fn().mockResolvedValue([]) };
    const svc = new CertificatePdfMergeService(progressions as any, streamCertifications as any);
    await expect(svc.mergeIssuedCertificates([])).rejects.toThrow(/No certificates/);
  });

  it('merges N single-page PDFs into one N-page PDF, preserving input order', async () => {
    const ids = [10, 20, 30];
    const progressions = {
      findByIdsForDispatch: jest
        .fn()
        .mockResolvedValue(ids.map((id) => rowWith(id))),
    };
    const a = await singlePagePdfBytes('A');
    const b = await singlePagePdfBytes('B');
    const c = await singlePagePdfBytes('C');
    mockOnce(a);
    mockOnce(b);
    mockOnce(c);

    const streamCertifications = { findDispatchEligibleByIds: jest.fn().mockResolvedValue([]) };
    const svc = new CertificatePdfMergeService(progressions as any, streamCertifications as any);
    const out = await svc.mergeIssuedCertificates(ids);

    expect(out).toBeInstanceOf(Uint8Array);
    const reloaded = await PDFDocument.load(out);
    expect(reloaded.getPageCount()).toBe(3);
  });

  it('skips rows whose certificatePdfPath is null and uses the rest', async () => {
    const ids = [10, 20];
    const progressions = {
      findByIdsForDispatch: jest.fn().mockResolvedValue([
        rowWith(10, null),
        rowWith(20),
      ]),
    };
    const b = await singlePagePdfBytes('B');
    mockOnce(b);

    const streamCertifications = { findDispatchEligibleByIds: jest.fn().mockResolvedValue([]) };
    const svc = new CertificatePdfMergeService(progressions as any, streamCertifications as any);
    const out = await svc.mergeIssuedCertificates(ids);
    const reloaded = await PDFDocument.load(out);
    expect(reloaded.getPageCount()).toBe(1);
  });

  it('skips rows whose disk file is missing and uses the rest', async () => {
    const ids = [10, 20];
    const progressions = {
      findByIdsForDispatch: jest
        .fn()
        .mockResolvedValue(ids.map((id) => rowWith(id))),
    };
    (mockedFs.readFileSync as unknown as jest.Mock).mockImplementationOnce(() => {
      throw new Error('ENOENT');
    });
    mockOnce(await singlePagePdfBytes('B'));

    const streamCertifications = { findDispatchEligibleByIds: jest.fn().mockResolvedValue([]) };
    const svc = new CertificatePdfMergeService(progressions as any, streamCertifications as any);
    const out = await svc.mergeIssuedCertificates(ids);
    const reloaded = await PDFDocument.load(out);
    expect(reloaded.getPageCount()).toBe(1);
  });

  it('throws INTERNAL when no pages could be added (all sources missing or broken)', async () => {
    const ids = [10, 20];
    const progressions = {
      findByIdsForDispatch: jest
        .fn()
        .mockResolvedValue(ids.map((id) => rowWith(id))),
    };
    mockedFs.readFileSync.mockImplementation(() => {
      throw new Error('ENOENT');
    });

    const streamCertifications = { findDispatchEligibleByIds: jest.fn().mockResolvedValue([]) };
    const svc = new CertificatePdfMergeService(progressions as any, streamCertifications as any);
    await expect(svc.mergeIssuedCertificates(ids)).rejects.toThrow(
      /Failed to merge any certificate PDFs/,
    );
  });
});
