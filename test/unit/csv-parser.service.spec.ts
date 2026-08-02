import { CsvParserService } from '@modules/bulk-import/application/services/csv-parser.service';

describe('CsvParserService', () => {
  let service: CsvParserService;

  beforeEach(() => {
    service = new CsvParserService();
  });

  it('parses a CSV buffer into rows keyed by header names with 1-based rowIndex matching spreadsheet view', async () => {
    const csv = 'name,age\nAlice,30\nBob,25\n';
    const buffer = Buffer.from(csv, 'utf-8');

    const result = await service.parse(buffer);

    expect(result.headers).toEqual(['name', 'age']);
    // `fieldCount` is part of ParsedRow: student-bulk-import compares it with
    // headers.length to catch a stray unquoted comma, which csv-parser would
    // otherwise swallow. This assertion predates that field.
    expect(result.rows).toEqual([
      { rowIndex: 2, data: { name: 'Alice', age: '30' }, fieldCount: 2 },
      { rowIndex: 3, data: { name: 'Bob', age: '25' }, fieldCount: 2 },
    ]);
  });

  // The reason fieldCount exists: csv-parser silently drops the overflow cell,
  // so without the raw count an unquoted comma surfaces downstream as a
  // baffling shifted-value error instead of "check your quoting".
  it('reports more fields than headers when a value contains an unquoted comma', async () => {
    const csv = 'name,address\nAlice,123 Main Street, Chennai\n';

    const result = await service.parse(Buffer.from(csv, 'utf-8'));

    expect(result.headers).toHaveLength(2);
    expect(result.rows[0].fieldCount).toBe(3);
  });

  it('counts a quoted comma as part of one field', async () => {
    const csv = 'name,address\nAlice,"123 Main Street, Chennai"\n';

    const result = await service.parse(Buffer.from(csv, 'utf-8'));

    expect(result.rows[0].fieldCount).toBe(2);
    expect(result.rows[0].data.address).toBe('123 Main Street, Chennai');
  });

  it('reports fewer fields than headers on a short row', async () => {
    const csv = 'name,age,city\nAlice,30\n';

    const result = await service.parse(Buffer.from(csv, 'utf-8'));

    expect(result.headers).toHaveLength(3);
    expect(result.rows[0].fieldCount).toBe(2);
  });

  it('trims surrounding whitespace from cell values (Excel-pasted CSVs often have stray spaces)', async () => {
    const csv = 'programCode,name\n  AB101 ,  Alice  \n';
    const buffer = Buffer.from(csv, 'utf-8');

    const result = await service.parse(buffer);

    expect(result.rows[0].data).toEqual({ programCode: 'AB101', name: 'Alice' });
  });

  it('returns an empty rows array when the CSV has only a header row', async () => {
    const csv = 'name,age\n';
    const buffer = Buffer.from(csv, 'utf-8');

    const result = await service.parse(buffer);

    expect(result.headers).toEqual(['name', 'age']);
    expect(result.rows).toEqual([]);
  });
});
