import { buildScheduleBDocDefinition } from '../../src/modules/contracting/application/services/agreement-schedule-b-pdf.service';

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

function sampleModel(overrides: Partial<Parameters<typeof buildScheduleBDocDefinition>[0]> = {}) {
  return {
    effectiveDate: '01/07/2026',
    franchiseeName: 'Jane Doe',
    franchiseeAddress: '12 Main Street, Chennai',
    centreName: 'Abacus Centre Chennai',
    centreAddress: '14 Cross Road, Chennai',
    franchiseFee: 100000,
    gstFranchiseFee: true,
    tenureMonths: 36,
    kitCost: 5000,
    materialCost: 750,
    gstMaterialCost: false,
    gstRoyaltyInclusive: true,
    level1: { months: 3, termFees: 3000, franchiseShare: 1200, ciShare: 900, ipaShare: 900 },
    level2: { months: 3, termFees: 3300, franchiseShare: 1320, ciShare: 990, ipaShare: 990 },
    franchisorSignatory: 'IPA Director',
    presenceWitnessName: 'Witness One',
    presenceWitnessAddress: '9 Witness Lane',
    signatureDataUrl: null,
    ...overrides,
  };
}

describe('buildScheduleBDocDefinition', () => {
  it('sets A4 page with 11mm margins and Times as default font', () => {
    const dd = buildScheduleBDocDefinition(sampleModel());
    expect(dd.pageSize).toBe('A4');
    expect(dd.pageMargins).toEqual([
      expect.closeTo(31.18, 1),
      expect.closeTo(31.18, 1),
      expect.closeTo(31.18, 1),
      expect.closeTo(31.18, 1),
    ]);
    expect(dd.defaultStyle).toMatchObject({ font: 'Times', fontSize: 12 });
  });

  it('renders the numbered items with their values', () => {
    const text = collectText(dd(sampleModel())).join('\n');
    expect(text).toContain('SCHEDULE B');
    expect(text).toContain('Jane Doe');
    expect(text).toContain('Abacus Centre Chennai');
    expect(text).toContain('36 MONTHS');
    expect(text).toContain('TESTIMONIUM');
  });

  it('formats amounts in Indian grouping with GST suffixes', () => {
    const text = collectText(dd(sampleModel())).join('\n');
    // Franchise fee: gstFranchiseFee=true
    expect(text).toContain('Rs. 1,00,000 /- (Inclusive of GST)');
    // Material cost: gstMaterialCost=false — plain
    expect(text).toContain('Rs. 750 /-');
    // Royalty table cells: gstRoyaltyInclusive=true
    expect(text).toContain('Rs. 3,000 /- (Inclusive GST)');
  });

  it('contains two unbreakable royalty tables with a 4-column header', () => {
    const nodes = collectNodes(dd(sampleModel()));
    const unbreakables = nodes.filter((n) => n.unbreakable === true && n.stack);
    expect(unbreakables).toHaveLength(2);
    const tables = nodes.filter((n) => n.table);
    expect(tables).toHaveLength(2);
    for (const t of tables) {
      const table = t.table as { headerRows: number; widths: unknown[]; body: unknown[][] };
      expect(table.headerRows).toBe(1);
      expect(table.widths).toEqual(['*', '*', '*', '*']);
      expect(table.body[0]).toHaveLength(4);
    }
  });

  it('embeds the signature image when a data URL is present', () => {
    const nodes = collectNodes(dd(sampleModel({ signatureDataUrl: TINY_PNG_DATA_URL })));
    const image = nodes.find((n) => n.image === TINY_PNG_DATA_URL);
    expect(image).toBeDefined();
    expect(image?.fit).toEqual([200, 46]);
  });

  it('renders a blank signature line when no signature exists', () => {
    const nodes = collectNodes(dd(sampleModel()));
    expect(nodes.some((n) => typeof n.image === 'string')).toBe(false);
    const text = collectText(dd(sampleModel())).join('\n');
    expect(text).toContain('_______');
  });

  describe('franchisor facsimile signature (F9)', () => {
    it('renders an italic Sd/- facsimile in the franchisor block instead of a blank line', () => {
      const nodes = collectNodes(dd(sampleModel()));
      const facsimile = nodes.find(
        (n) => n.text === 'Sd/- IPA Director',
      );
      expect(facsimile).toBeDefined();
      expect(facsimile).toMatchObject({
        italics: true,
        fontSize: 14,
      });
    });

    it('leaves exactly ONE blank signature line (the unsigned franchisee column), not two', () => {
      const nodes = collectNodes(dd(sampleModel()));
      const blanks = nodes.filter(
        (n) => typeof n.text === 'string' && /^_+$/.test(n.text as string),
      );
      expect(blanks).toHaveLength(1);
    });

    it('no blank signature line remains anywhere once the franchisee has signed', () => {
      const nodes = collectNodes(
        dd(sampleModel({ signatureDataUrl: TINY_PNG_DATA_URL })),
      );
      const blanks = nodes.filter(
        (n) => typeof n.text === 'string' && /^_+$/.test(n.text as string),
      );
      expect(blanks).toHaveLength(0);
    });

    it('sanitizes the facsimile through toWinAnsi like the other user-supplied values', () => {
      const text = collectText(
        dd(sampleModel({ franchisorSignatory: 'Ms. ₹ Director' })),
      ).join('\n');
      expect(text).toContain('Sd/- Ms. Rs. Director');
    });
  });

  it('sanitizes non-WinAnsi characters in user-supplied values', () => {
    const text = collectText(
      dd(sampleModel({ franchiseeName: 'Jane ₹ Doe ₹न' })),
    ).join('\n');
    expect(text).toContain('Jane Rs. Doe Rs.');
    expect(text).not.toContain('न');
  });
});

function dd(model: ReturnType<typeof sampleModel>) {
  return buildScheduleBDocDefinition(model).content;
}
