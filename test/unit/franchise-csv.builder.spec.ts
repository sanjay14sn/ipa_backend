import {
  buildFranchiseExportCsv,
  escapeCsvValue,
} from '@franchise-network/application/services/franchise-csv.builder';

describe('escapeCsvValue', () => {
  it('returns plain values unchanged', () => {
    expect(escapeCsvValue('Kolkata')).toBe('Kolkata');
    expect(escapeCsvValue(42)).toBe('42');
  });

  it('returns empty string for null and undefined', () => {
    expect(escapeCsvValue(null)).toBe('');
    expect(escapeCsvValue(undefined)).toBe('');
  });

  it('quotes values containing commas', () => {
    expect(escapeCsvValue('Acme, Inc')).toBe('"Acme, Inc"');
  });

  it('quotes and doubles embedded quotes', () => {
    expect(escapeCsvValue('say "hi"')).toBe('"say ""hi"""');
  });

  it('quotes values containing newlines', () => {
    expect(escapeCsvValue('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvValue('line1\rline2')).toBe('"line1\rline2"');
  });
});

describe('buildFranchiseExportCsv', () => {
  function makeRow(
    franchise: Record<string, unknown> = {},
    franchisee: Record<string, unknown> | null = null,
  ) {
    return {
      franchise: {
        name: 'Franchise One',
        code: 'FR-001',
        type: 'Regular',
        city: 'Kolkata',
        state: 'WB',
        status: 'Approved',
        agreements: [],
        validAgreementsCount: 0,
        isOperational: false,
        createdAt: new Date('2026-01-10T05:30:00.000Z'),
        ...franchise,
      },
      franchisee,
    };
  }

  it('emits only the header (with CRLF) for an empty result set', () => {
    const csv = buildFranchiseExportCsv([]);
    expect(csv).toBe(
      'Franchise Name,Code,Type,City,State,Status,Franchisee Name,' +
        'Franchisee Email,Franchisee Phone,Programs,Total Agreements,' +
        'Valid Agreements,Operational,Created At\r\n',
    );
  });

  it('renders a full row with franchisee contact and yyyy-mm-dd date', () => {
    const csv = buildFranchiseExportCsv([
      makeRow(
        { validAgreementsCount: 1, isOperational: true },
        { name: 'Owner One', email: 'owner@example.com', phone: '9999999999' },
      ),
    ]);
    const lines = csv.split('\r\n');
    expect(lines[1]).toBe(
      'Franchise One,FR-001,Regular,Kolkata,WB,Approved,Owner One,' +
        'owner@example.com,9999999999,,0,1,Yes,2026-01-10',
    );
  });

  it('joins unique program names with semicolons and counts agreements', () => {
    const csv = buildFranchiseExportCsv([
      makeRow({
        agreements: [
          { programName: 'Abacus' },
          { programName: 'Vedic Maths' },
          { programName: 'Abacus' },
          { programName: null },
        ],
      }),
    ]);
    const cells = csv.split('\r\n')[1].split(',');
    expect(cells[9]).toBe('Abacus; Vedic Maths');
    expect(cells[10]).toBe('4');
  });

  it('blanks franchisee columns when franchisee is null and escapes commas', () => {
    const csv = buildFranchiseExportCsv([
      makeRow({ name: 'Acme, Inc', createdAt: null }, null),
    ]);
    const line = csv.split('\r\n')[1];
    expect(line.startsWith('"Acme, Inc",FR-001')).toBe(true);
    expect(line).toContain(',,,'); // empty franchisee name/email/phone
    expect(line.endsWith(',No,')).toBe(true); // null createdAt → empty cell
  });
});
