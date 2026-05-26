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
  let agreements: { hasActiveAgreementForProgram: jest.Mock };

  let levelRepo: {
    findById: jest.Mock;
    findEarlierInStream: jest.Mock;
    findLastInStream: jest.Mock;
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
      hasActiveAgreementForProgram: jest.fn().mockResolvedValue(true),
    };
    // Default: no incoming transitions, no earlier same-stream levels →
    // eligibility computes to []. Tests can override per case.
    levelRepo = {
      findById: jest.fn().mockResolvedValue(null),
      findEarlierInStream: jest.fn().mockResolvedValue([]),
      findLastInStream: jest.fn().mockResolvedValue(null),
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
    motherName: 'Mother',
    email: 'alice@example.com',
    residentialAddress: '123 Main St',
    standard: 'Class 4',
    // Required for every row — bulk import is existing-only.
    previousMarks: '85',
    previousTheoryMarks: '40',
    previousTotalMarks: '100',
    previousCompletedAt: '2025-12-15',
    previousInstructorCode: 'CI-001',
  };

  function happyParsedRow(overrides: Record<string, string> = {}) {
    return {
      headers: Object.keys({ ...happyCsv, ...overrides }),
      rows: [{ rowIndex: 2, data: { ...happyCsv, ...overrides } }],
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
      agreements.hasActiveAgreementForProgram.mockResolvedValue(false);

      const result = await service.preview(Buffer.from('ignored'));

      expect(result.rows[0].errors).toContainEqual({
        field: 'program',
        message:
          "Franchise 'Chennai T-Nagar' has no active agreement for program 'Abacus'",
      });
    });

    it('batches agreement-validity per unique (franchise, program) pair', async () => {
      csv.parse.mockResolvedValue({
        headers: Object.keys(happyCsv),
        rows: [
          { rowIndex: 2, data: { ...happyCsv, name: 'A' } },
          { rowIndex: 3, data: { ...happyCsv, name: 'B' } },
          { rowIndex: 4, data: { ...happyCsv, name: 'C' } },
        ],
      });
      happyMocks();

      await service.preview(Buffer.from('ignored'));

      expect(agreements.hasActiveAgreementForProgram).toHaveBeenCalledTimes(1);
      expect(agreements.hasActiveAgreementForProgram).toHaveBeenCalledWith(
        'FR-001',
        7,
      );
    });

    it('existing=true happy path: previousLevel/previousInstructor become {id,…} objects', async () => {
      csv.parse.mockResolvedValue({
        headers: [
          ...Object.keys(happyCsv),
          'existing', 'previousLevelCode', 'previousMarks', 'previousTheoryMarks',
          'previousTotalMarks', 'previousCompletedAt', 'previousInstructorCode',
        ],
        rows: [
          {
            rowIndex: 2,
            data: {
              ...happyCsv,
              levelCode: 'L2',
              existing: 'true',
              previousLevelCode: 'L1',
              previousMarks: '85',
              previousTheoryMarks: '40',
              previousTotalMarks: '100',
              previousCompletedAt: '2025-12-15',
              previousInstructorCode: 'CI-001',
            },
          },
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
      expect(result.rows[0].data).toMatchObject({
        existing: true,
        previousLevel: { id: 41, code: 'L1', name: 'Foundation', streamId: 100 },
        previousMarks: 85,
        previousTheoryMarks: 40,
        previousTotalMarks: 100,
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
      fatherName: '',
      motherName: '',
      email: '',
      residentialAddress: '',
      standard: '',
      existing: false,
      previousLevel: null,
      previousLevelOptions: [],
      previousMarks: null,
      previousTheoryMarks: null,
      previousTotalMarks: null,
      previousCompletedAt: '',
      previousInstructor: null,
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
