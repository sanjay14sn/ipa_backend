import {
  buildChallanDocDefinition,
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
    franchiseCode: 'IPA/AN/ITM/OIL/FR-1/884',
    materialReqNo: 'ORD-2026-000123',
    materialReqDate: '01/07/2026',
    personName: 'Warehouse Admin',
    courierName: 'BlueDart',
    logoDataUrl: null,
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
    chequeNo: '004512',
    chequeDate: '28/06/2026',
    bankName: 'HDFC Bank',
    chequeAmount: '5100.50',
    narration: 'First material order',
    ...overrides,
  };
}

describe('buildChallanDocDefinition', () => {
  it('sets A4 page with 10mm margins and Helvetica as default font', () => {
    const dd = buildChallanDocDefinition(sampleData());
    expect(dd.pageSize).toBe('A4');
    expect(dd.pageMargins).toEqual([
      expect.closeTo(28.35, 1),
      expect.closeTo(28.35, 1),
      expect.closeTo(28.35, 1),
      expect.closeTo(28.35, 1),
    ]);
    expect(dd.defaultStyle).toMatchObject({ font: 'Helvetica' });
  });

  it('renders one row per item plus header, with quantities as 2-decimal strings', () => {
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
    const text = collectText(table.body).join('\n');
    expect(text).toContain('Level 1 Kit');
    expect(text).toContain('4.00');
    expect(text).toContain('2.50');
  });

  it('renders the payment breakdown and cheque panel values', () => {
    const text = collectText(buildChallanDocDefinition(sampleData()).content).join('\n');
    expect(text).toContain('1200.00');
    expect(text).toContain('3400.50');
    expect(text).toContain('500.00');
    expect(text).toContain('5100.50');
    expect(text).toContain('Cheque');
    expect(text).toContain('004512');
    expect(text).toContain('HDFC Bank');
    expect(text).toContain('First material order');
  });

  it('renders header/meta fields for the destination franchise', () => {
    const text = collectText(buildChallanDocDefinition(sampleData()).content).join('\n');
    expect(text).toContain('DELIVERY CHALLAN');
    expect(text).toContain('Chennai Centre');
    expect(text).toContain('IPA/AN/ITM/OIL/FR-1/884');
    expect(text).toContain('ORD-2026-000123');
    expect(text).toContain('BlueDart');
  });

  it('embeds the logo when provided and degrades to an empty slot when missing', () => {
    const withLogo = collectNodes(
      buildChallanDocDefinition(sampleData({ logoDataUrl: TINY_PNG_DATA_URL })).content,
    );
    expect(withLogo.some((n) => n.image === TINY_PNG_DATA_URL)).toBe(true);

    const withoutLogo = collectNodes(buildChallanDocDefinition(sampleData()).content);
    expect(withoutLogo.some((n) => typeof n.image === 'string')).toBe(false);
  });
});
