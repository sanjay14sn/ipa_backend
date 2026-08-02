import { StudentBulkImportService } from '@modules/students/application/services/student-bulk-import.service';

describe('StudentBulkImportService', () => {
  let service: StudentBulkImportService;
  let csv: { parse: jest.Mock };
  let resolver: {
    resolvePrograms: jest.Mock;
    resolveStreams: jest.Mock;
    resolveLevels: jest.Mock;
    resolveFranchises: jest.Mock;
    resolveInstructors: jest.Mock;
  };
  let enrollment: { enroll: jest.Mock };
  // The boolean `hasActiveAgreementForProgram` probe was replaced by
  // `getCurrentActiveAgreementForProgram`, which returns the agreement row (or
  // null). Both preview and commit compare the result against null.
  let agreements: { getCurrentActiveAgreementForProgram: jest.Mock };

  let levelRepo: {
    findById: jest.Mock;
    findByPredecessors: jest.Mock;
  };
  let streamRepo: { findById: jest.Mock };
  let streamTransitions: { findIncomingForTarget: jest.Mock };

  beforeEach(() => {
    csv = { parse: jest.fn() };
    resolver = {
      resolvePrograms: jest.fn().mockResolvedValue(new Map()),
      resolveStreams: jest.fn().mockResolvedValue(new Map()),
      resolveLevels: jest.fn().mockResolvedValue(new Map()),
      resolveFranchises: jest.fn().mockResolvedValue(new Map()),
      resolveInstructors: jest.fn().mockResolvedValue(new Map()),
    };
    enrollment = { enroll: jest.fn() };
    agreements = {
      getCurrentActiveAgreementForProgram: jest
        .fn()
        .mockResolvedValue({ id: 1 }),
    };
    // Default: the current level can't be resolved → the predecessor walk
    // short-circuits and eligibility computes to []. Tests can override.
    levelRepo = {
      findById: jest.fn().mockResolvedValue(null),
      findByPredecessors: jest.fn().mockResolvedValue([]),
    };
    streamRepo = { findById: jest.fn().mockResolvedValue(null) };
    streamTransitions = {
      findIncomingForTarget: jest.fn().mockResolvedValue([]),
    };

    service = new StudentBulkImportService(
      csv as any,
      resolver as any,
      enrollment as any,
      levelRepo as any,
      streamRepo as any,
      streamTransitions as any,
      agreements as any,
    );
  });

  // Parent contact/occupation/qualification columns became required, and
  // `previousTheoryMarks` / `previousTotalMarks` were dropped when SLP moved
  // `totalMarks` onto the Level entity.
  const happyCsv = {
    franchiseName: 'Chennai T-Nagar',
    programCode: 'Abacus',
    streamName: 'Junior',
    levelCode: 'L1',
    name: 'Alice',
    sex: 'F',
    dateOfBirth: '2014-03-15',
    dateOfJoining: '2026-06-01',
    fatherName: 'Father',
    fatherContactNo: '9000000001',
    fatherOccupation: 'Engineer',
    fatherQualification: 'B.E.',
    motherName: 'Mother',
    motherContactNo: '9000000002',
    motherOccupation: 'Teacher',
    motherQualification: 'M.A.',
    email: 'alice@example.com',
    residentialAddress: '123 Main St',
    standard: 'Class 4',
    // Required for every row — bulk import is existing-only.
    previousMarks: '85',
    previousCompletedAt: '2025-12-15',
    previousInstructorCode: 'CI-001',
  };

  /** Rows now carry the raw `fieldCount` the parser counted; a mismatch with
   *  the header count is reported as a single structural `row` error. */
  function parsedRow(headers: string[], data: Record<string, string>, rowIndex = 2) {
    return { rowIndex, fieldCount: headers.length, data };
  }

  function happyParsedRow(overrides: Record<string, string> = {}) {
    const headers = Object.keys({ ...happyCsv, ...overrides });
    return {
      headers,
      rows: [parsedRow(headers, { ...happyCsv, ...overrides })],
    };
  }

  function happyMocks() {
    resolver.resolveFranchises.mockResolvedValue(
      new Map([['Chennai T-Nagar', 'FR-001']]),
    );
    resolver.resolvePrograms.mockResolvedValue(new Map([['Abacus', 7]]));
    resolver.resolveStreams.mockResolvedValue(
      new Map([['7|Junior', { id: 100, name: 'Junior' }]]),
    );
    resolver.resolveLevels.mockResolvedValue(
      new Map([
        ['7|L1', { id: 42, code: 'L1', name: 'Foundation', streamId: 100 }],
      ]),
    );
    resolver.resolveInstructors.mockResolvedValue(
      new Map([
        ['CI-001', { id: 88, franchiseId: 'FR-001', name: 'Jane' }],
      ]),
    );
  }

  describe('preview', () => {
    it('returns data with {id,name} objects for franchise/program/stream/level', async () => {
      csv.parse.mockResolvedValue(happyParsedRow());
      happyMocks();

      const result = await service.preview(Buffer.from('ignored'));

      expect(result.summary).toEqual({ total: 1, valid: 1, invalid: 0 });
      expect(result.rows[0].errors).toEqual([]);
      expect(result.rows[0].data).toMatchObject({
        franchise: { id: 'FR-001', name: 'Chennai T-Nagar' },
        program: { id: 7, name: 'Abacus' },
        stream: { id: 100, name: 'Junior' },
        level: { id: 42, code: 'L1', name: 'Foundation', streamId: 100 },
      });
    });

    it('flags stream as required and not-found errors on the `stream` field key', async () => {
      csv.parse.mockResolvedValue(happyParsedRow({ streamName: 'Unknown' }));
      happyMocks();
      resolver.resolveStreams.mockResolvedValue(new Map()); // not found

      const result = await service.preview(Buffer.from('ignored'));

      expect(result.rows[0].data.stream).toBeNull();
      expect(result.rows[0].errors).toContainEqual({
        field: 'stream',
        message: "Stream 'Unknown' not found in program 'Abacus'",
      });
    });

    it('flags a level that belongs to a different stream of the same program', async () => {
      csv.parse.mockResolvedValue(happyParsedRow());
      resolver.resolveFranchises.mockResolvedValue(
        new Map([['Chennai T-Nagar', 'FR-001']]),
      );
      resolver.resolvePrograms.mockResolvedValue(new Map([['Abacus', 7]]));
      resolver.resolveStreams.mockResolvedValue(
        new Map([['7|Junior', { id: 100, name: 'Junior' }]]),
      );
      // Level exists in program 7 but in a DIFFERENT stream (200).
      resolver.resolveLevels.mockResolvedValue(
        new Map([
          ['7|L1', { id: 42, code: 'L1', name: 'Foundation', streamId: 200 }],
        ]),
      );

      const result = await service.preview(Buffer.from('ignored'));

      expect(result.rows[0].errors).toContainEqual({
        field: 'level',
        message:
          "Level 'L1' is not in stream 'Junior' (belongs to a different stream of program 'Abacus')",
      });
    });

    it('flags rows whose (franchise, program) has no active agreement', async () => {
      csv.parse.mockResolvedValue(happyParsedRow());
      happyMocks();
      agreements.getCurrentActiveAgreementForProgram.mockResolvedValue(null);

      const result = await service.preview(Buffer.from('ignored'));

      expect(result.rows[0].errors).toContainEqual({
        field: 'program',
        message:
          "Franchise 'Chennai T-Nagar' has no active agreement for program 'Abacus'",
      });
    });

    it('batches agreement-validity per unique (franchise, program) pair', async () => {
      const headers = Object.keys(happyCsv);
      csv.parse.mockResolvedValue({
        headers,
        rows: [
          parsedRow(headers, { ...happyCsv, name: 'A' }, 2),
          parsedRow(headers, { ...happyCsv, name: 'B' }, 3),
          parsedRow(headers, { ...happyCsv, name: 'C' }, 4),
        ],
      });
      happyMocks();

      await service.preview(Buffer.from('ignored'));

      expect(
        agreements.getCurrentActiveAgreementForProgram,
      ).toHaveBeenCalledTimes(1);
      expect(
        agreements.getCurrentActiveAgreementForProgram,
      ).toHaveBeenCalledWith('FR-001', 7);
    });

    it('existing=true happy path: previousLevel/previousInstructor become {id,…} objects', async () => {
      const headers = [
        ...Object.keys(happyCsv),
        'existing', 'previousLevelCode',
      ];
      csv.parse.mockResolvedValue({
        headers,
        rows: [
          parsedRow(headers, {
            ...happyCsv,
            levelCode: 'L2',
            existing: 'true',
            previousLevelCode: 'L1',
            previousMarks: '85',
            previousCompletedAt: '2025-12-15',
            previousInstructorCode: 'CI-001',
          }),
        ],
      });
      resolver.resolveFranchises.mockResolvedValue(
        new Map([['Chennai T-Nagar', 'FR-001']]),
      );
      resolver.resolvePrograms.mockResolvedValue(new Map([['Abacus', 7]]));
      resolver.resolveStreams.mockResolvedValue(
        new Map([['7|Junior', { id: 100, name: 'Junior' }]]),
      );
      resolver.resolveLevels.mockResolvedValue(
        new Map([
          ['7|L2', { id: 42, code: 'L2', name: 'Intermediate', streamId: 100 }],
          ['7|L1', { id: 41, code: 'L1', name: 'Foundation', streamId: 100 }],
        ]),
      );
      resolver.resolveInstructors.mockResolvedValue(
        new Map([
          ['CI-001', { id: 88, franchiseId: 'FR-001', name: 'Jane' }],
        ]),
      );

      const result = await service.preview(Buffer.from('ignored'));

      expect(result.rows[0].errors).toEqual([]);
      // previousTheoryMarks / previousTotalMarks are gone from StudentRowData.
      expect(result.rows[0].data).toMatchObject({
        existing: true,
        previousLevel: { id: 41, code: 'L1', name: 'Foundation', streamId: 100 },
        previousMarks: 85,
        previousCompletedAt: '2025-12-15',
        previousInstructor: { id: 88, instructorCode: 'CI-001', name: 'Jane' },
      });
    });
  });

  describe('commit', () => {
    const validData = {
      franchise: { id: 'FR-001', name: 'Chennai T-Nagar' },
      program: { id: 7, name: 'Abacus' },
      stream: { id: 100, name: 'Junior' },
      level: { id: 42, code: 'L1', name: 'Foundation', streamId: 100 },
      name: 'Alice',
      sex: 'F',
      dateOfBirth: '2014-03-15',
      dateOfJoining: '',
      // Parent contact/occupation/qualification and the idCard / materials /
      // certificate flags joined StudentRowData in the revamp.
      fatherName: '',
      fatherContactNo: '',
      fatherOccupation: '',
      fatherQualification: '',
      motherName: '',
      motherContactNo: '',
      motherOccupation: '',
      motherQualification: '',
      email: '',
      residentialAddress: '',
      standard: '',
      idCardIssued: false,
      existing: false,
      previousLevel: null,
      previousLevelOptions: [],
      previousMarks: null,
      previousCompletedAt: '',
      previousInstructor: null,
      materialsOrdered: false,
      previousCertificateDispatched: false,
    };

    it('calls enrollment.enroll with extracted IDs', async () => {
      enrollment.enroll.mockResolvedValue({ id: 101, rollNo: 'ABC-101' });

      const result = await service.commit([{ rowIndex: 2, data: validData }], 99);

      expect(enrollment.enroll).toHaveBeenCalledWith(
        99,
        'FR-001',
        expect.objectContaining({ programId: 7, levelId: 42, name: 'Alice' }),
      );
      expect(result.created).toHaveLength(1);
    });

    it('rejects rows with null franchise / program / level', async () => {
      const result = await service.commit(
        [{ rowIndex: 2, data: { ...validData, franchise: null } }],
        99,
      );
      expect(enrollment.enroll).not.toHaveBeenCalled();
      expect(result.failed[0].error).toMatch(/required/);
    });
  });
});
