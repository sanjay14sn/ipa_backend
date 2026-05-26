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
    expect(result.rows).toEqual([
      { rowIndex: 2, data: { name: 'Alice', age: '30' } },
      { rowIndex: 3, data: { name: 'Bob', age: '25' } },
    ]);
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
