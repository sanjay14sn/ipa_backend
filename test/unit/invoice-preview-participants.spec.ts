import {
  instructorIdsFromInvoicePreview,
  studentIdsFromInvoicePreview,
} from '@order-management/application/utils/invoice-preview-participants';

describe('invoice-preview-participants', () => {
  it('extracts student and instructor ids from unified preview', () => {
    const preview = {
      studentGroups: [{ studentId: 10 }, { studentId: '11' }],
      instructorGroups: [{ instructorId: 20 }],
    };
    expect(studentIdsFromInvoicePreview(preview)).toEqual([10, 11]);
    expect(instructorIdsFromInvoicePreview(preview)).toEqual([20]);
  });

  it('returns empty arrays for invalid input', () => {
    expect(studentIdsFromInvoicePreview(null)).toEqual([]);
    expect(studentIdsFromInvoicePreview(undefined)).toEqual([]);
    expect(studentIdsFromInvoicePreview({} as any)).toEqual([]);
  });
});
