import { buildStudentExportCsv } from '@students/application/services/student-csv.builder';

const HEADER =
  'Name,Roll No,Email,Franchise,Level,Status,ID Status,Standard,Sex,' +
  'Date of Birth,Date of Joining,Father Name,Father Contact,Mother Name,' +
  'Mother Contact\r\n';

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    name: 'S.Varadharaj',
    rollNo: 'ST/AB/032/00002',
    email: 'varad@example.com',
    franchise: { id: 'F-1', name: 'Chennai Central' },
    level: { id: 4, name: 'RL4', code: 'RL4' },
    status: 'active',
    idIssued: 'Issued',
    standard: 'VI',
    sex: 'Male',
    dateOfBirth: '2015-03-02',
    dateOfJoining: '2025-07-30T00:00:00.000Z',
    fatherName: 'Father',
    fatherContactNo: '9000000001',
    motherName: 'Mother',
    motherContactNo: '9000000002',
    ...overrides,
  };
}

describe('buildStudentExportCsv', () => {
  it('emits only the header (with CRLF) for an empty result set', () => {
    expect(buildStudentExportCsv([])).toBe(HEADER);
  });

  it('emits one line per row with franchise name, level and yyyy-mm-dd dates', () => {
    const csv = buildStudentExportCsv([makeRow()]);
    expect(csv).toBe(
      HEADER +
        'S.Varadharaj,ST/AB/032/00002,varad@example.com,Chennai Central,' +
        'RL4,active,Issued,VI,Male,2015-03-02,2025-07-30,' +
        'Father,9000000001,Mother,9000000002\r\n',
    );
  });

  it('maps the stored "Not Requested" id status to the UI label "Not Issued"', () => {
    const csv = buildStudentExportCsv([makeRow({ idIssued: 'Not Requested' })]);
    expect(csv).toContain(',Not Issued,');
    expect(csv).not.toContain('Not Requested');
  });

  it('renders missing franchise/level/contacts as empty cells', () => {
    const csv = buildStudentExportCsv([
      makeRow({
        franchise: null,
        level: null,
        email: null,
        fatherName: null,
        fatherContactNo: null,
        motherName: null,
        motherContactNo: null,
      }),
    ]);
    expect(csv).toBe(
      HEADER +
        'S.Varadharaj,ST/AB/032/00002,,,,active,Issued,VI,Male,' +
        '2015-03-02,2025-07-30,,,,\r\n',
    );
  });

  it('escapes commas in names', () => {
    const csv = buildStudentExportCsv([makeRow({ name: 'Rao, V.Vishnu' })]);
    expect(csv).toContain('"Rao, V.Vishnu"');
  });
});
