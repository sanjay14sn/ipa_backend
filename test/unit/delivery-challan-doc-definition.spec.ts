import {
  buildChallanDocDefinition,
  buildDcIssueNo,
  DeliveryChallanData,
} from '../../src/modules/fulfillment/application/services/generate-delivery-challan.service';

function collectText(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === 'string') {
    out.push(node);
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectText(child, out);
    return out;
  }
  if (typeof node === 'object') {
    const o = node as Record<string, unknown>;
    collectText(o.text, out);
    collectText(o.stack, out);
    collectText(o.columns, out);
    collectText(o.content, out);
    if (o.table) collectText((o.table as { body: unknown }).body, out);
  }
  return out;
}

function collectNodes(node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (node == null || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectNodes(child, out);
    return out;
  }
  const o = node as Record<string, unknown>;
  out.push(o);
  collectNodes(o.stack, out);
  collectNodes(o.columns, out);
  collectNodes(o.content, out);
  if (o.table) collectNodes((o.table as { body: unknown }).body, out);
  return out;
}

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function sampleData(overrides: Partial<DeliveryChallanData> = {}): DeliveryChallanData {
  return {
    franchiseName: 'Chennai Centre',
    franchiseAddress: '12 Main Street, Chennai, TN, 600001',
    franchiseCode: 'IPA/TN/CHE/019/025',
    issueNo: 'IPA/ISU/TN/CHE/00002/26-27',
    materialReqNo: 'ORD-2026-000123',
    materialReqDate: '01/07/2026',
    personName: 'Warehouse Admin',
    receivedBy: 'Dr. Hisana Jahan',
    courierName: 'BlueDart',
    logoDataUrl: null,
    badgeDataUrl: null,
    items: [
      { serialNo: 1, itemCode: 'IPA/ITM/00007/11-12', itemName: 'Level 1 Kit', orderQty: 4 },
      { serialNo: 2, itemCode: 'IPA/ITM/00009/11-12', itemName: 'Abacus Tool', orderQty: 2.5 },
    ],
    royalty: 1200,
    materialCost: 3400.5,
    registrationKitFee: 500,
    others: 0,
    total: 5100.5,
    paymentMode: 'Cheque',
    paymentFields: [
      { label: 'Cheque No', value: '004512' },
      { label: 'Cheque Date', value: '28/06/2026' },
      { label: 'Bank Name', value: 'HDFC Bank' },
    ],
    paymentAmount: '5100.50',
    narration: 'First material order',
    ...overrides,
  };
}

describe('buildChallanDocDefinition', () => {
  it('sets A4 page with 12/10/12/11mm margins and Helvetica as default font', () => {
    const dd = buildChallanDocDefinition(sampleData());
    expect(dd.pageSize).toBe('A4');
    expect(dd.pageMargins).toEqual([
      expect.closeTo(34.02, 1),
      expect.closeTo(28.35, 1),
      expect.closeTo(34.02, 1),
      expect.closeTo(31.18, 1),
    ]);
    expect(dd.defaultStyle).toMatchObject({ font: 'Helvetica' });
  });

  it('draws a full-page border frame on every page', () => {
    const dd = buildChallanDocDefinition(sampleData());
    expect(typeof dd.background).toBe('function');
    const bg = (dd.background as (p: number, s: { width: number; height: number }) => unknown)(
      1,
      { width: 595.28, height: 841.89 },
    );
    const rect = (bg as { canvas: Array<Record<string, unknown>> }).canvas[0];
    expect(rect.type).toBe('rect');
    expect(rect.w).toBeCloseTo(595.28 - 2 * (rect.x as number), 1);
    expect(rect.h).toBeCloseTo(841.89 - 2 * (rect.y as number), 1);
  });

  it('renders one row per item plus header, with whole quantities as integers', () => {
    const dd = buildChallanDocDefinition(sampleData());
    const nodes = collectNodes(dd.content);
    const itemTable = nodes.find(
      (n) => n.table && (n.table as { widths?: unknown[] }).widths?.length === 4,
    );
    expect(itemTable).toBeDefined();
    const table = itemTable!.table as {
      headerRows: number;
      dontBreakRows: boolean;
      body: unknown[][];
    };
    expect(table.headerRows).toBe(1);
    expect(table.dontBreakRows).toBe(true);
    expect(table.body).toHaveLength(3); // header + 2 items
    const cells = collectText(table.body);
    expect(cells).toContain('Level 1 Kit');
    expect(cells).toContain('4');
    expect(cells).toContain('2.50');
  });

  it('renders the payment breakdown and cheque panel values', () => {
    const text = collectText(buildChallanDocDefinition(sampleData()).content).join('\n');
    expect(text).toContain('1200.00');
    expect(text).toContain('3400.50');
    expect(text).toContain('500.00');
    expect(text).toContain('5100.50');
    expect(text).toContain('Cheque No');
    expect(text).toContain('004512');
    expect(text).toContain('HDFC Bank');
    expect(text).toContain('First material order');
  });

  it('renders only method-specific payment columns (no cheque slots for UPI)', () => {
    const dd = buildChallanDocDefinition(
      sampleData({
        paymentMode: 'UPI',
        paymentFields: [
          { label: 'UPI ID', value: '9384898897@yescred' },
          { label: 'Reference No', value: 'pay_ABC123' },
        ],
        paymentAmount: '4251.00',
      }),
    );
    const text = collectText(dd.content).join('\n');
    expect(text).toContain('UPI ID');
    expect(text).toContain('9384898897@yescred');
    expect(text).toContain('pay_ABC123');
    expect(text).not.toContain('Cheque No');
    expect(text).not.toContain('Cheque Date');
    expect(text).not.toContain('Bank Name');

    const nodes = collectNodes(dd.content);
    const panel = nodes.find(
      (n) => n.table && (n.table as { widths?: unknown[] }).widths?.length === 4 && !(n.table as { dontBreakRows?: boolean }).dontBreakRows,
    );
    expect(panel).toBeDefined(); // Payment Mode + UPI ID + Reference No + Amount
  });

  it('renders header/meta fields for the destination franchise', () => {
    const text = collectText(buildChallanDocDefinition(sampleData()).content).join('\n');
    expect(text).toContain('DELIVERY CHALLAN');
    expect(text).toContain('IDEAL PLAY ABACUS INDIA PRIVATE LTD.,');
    expect(text).toContain('Mylapore, Chennai - 600 004.');
    expect(text).toContain('Chennai Centre');
    expect(text).toContain('IPA/TN/CHE/019/025');
    expect(text).toContain('IPA/ISU/TN/CHE/00002/26-27');
    expect(text).toContain('ORD-2026-000123');
    expect(text).toContain('BlueDart');
  });

  it('renders receiver name and the company signature block', () => {
    const text = collectText(buildChallanDocDefinition(sampleData()).content).join('\n');
    expect(text).toContain('Dr. Hisana Jahan');
    expect(text).toContain('For IDEAL PLAY ABACUS INDIA PRIVATE LTD.,');
    expect(text).toContain('Authorised Signatory');
    expect(text).toContain("Receiver's Signature & Seal");
  });

  it('embeds logo and badge when provided and degrades to empty slots when missing', () => {
    const withImages = collectNodes(
      buildChallanDocDefinition(
        sampleData({ logoDataUrl: TINY_PNG_DATA_URL, badgeDataUrl: TINY_PNG_DATA_URL }),
      ).content,
    );
    expect(withImages.filter((n) => n.image === TINY_PNG_DATA_URL)).toHaveLength(2);

    const withoutImages = collectNodes(buildChallanDocDefinition(sampleData()).content);
    expect(withoutImages.some((n) => typeof n.image === 'string')).toBe(false);
  });
});

describe('buildDcIssueNo', () => {
  it('builds IPA/ISU/{state}/{district}/{serial}/{fiscal-year} from the order', () => {
    expect(buildDcIssueNo(2, new Date('2026-08-04'), 'TN', 'CHE')).toBe(
      'IPA/ISU/TN/CHE/00002/26-27',
    );
  });

  it('uses the previous fiscal year for Jan-Mar dates', () => {
    expect(buildDcIssueNo(123, new Date('2026-03-31'), 'TN', 'CHE')).toBe(
      'IPA/ISU/TN/CHE/00123/25-26',
    );
  });

  it('drops missing state/district segments instead of printing blanks', () => {
    expect(buildDcIssueNo(7, new Date('2026-08-04'), null, null)).toBe(
      'IPA/ISU/00007/26-27',
    );
  });
});
