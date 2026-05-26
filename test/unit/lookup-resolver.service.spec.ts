import { LookupResolverService } from '@modules/bulk-import/application/services/lookup-resolver.service';

describe('LookupResolverService', () => {
  let service: LookupResolverService;
  let programRepo: { findByNames: jest.Mock };
  let levelRepo: { findByProgramIdsAndCodes: jest.Mock };
  let franchiseRepo: { findByNames: jest.Mock };
  let franchiseeRepo: {
    findOneByEmail: jest.Mock;
    findOneByPhone: jest.Mock;
  };
  let ciRepo: { findByInstructorCodes: jest.Mock };
  let ciTrainingLevelRepo: { findByProgramIdsAndCodes: jest.Mock };
  let streamRepo: { findByProgramIdsAndNames: jest.Mock };

  beforeEach(() => {
    programRepo = { findByNames: jest.fn() };
    levelRepo = { findByProgramIdsAndCodes: jest.fn() };
    franchiseRepo = { findByNames: jest.fn() };
    franchiseeRepo = {
      findOneByEmail: jest.fn(),
      findOneByPhone: jest.fn(),
    };
    ciRepo = { findByInstructorCodes: jest.fn() };
    ciTrainingLevelRepo = { findByProgramIdsAndCodes: jest.fn() };
    streamRepo = { findByProgramIdsAndNames: jest.fn() };

    service = new LookupResolverService(
      programRepo as any,
      levelRepo as any,
      streamRepo as any,
      franchiseRepo as any,
      franchiseeRepo as any,
      ciRepo as any,
      ciTrainingLevelRepo as any,
    );
  });

  describe('resolvePrograms', () => {
    it('returns a map of program name to id for found programs', async () => {
      programRepo.findByNames.mockResolvedValue([
        { id: 1, name: 'Abacus' },
        { id: 2, name: 'Vedic Math' },
      ]);

      const result = await service.resolvePrograms([
        'Abacus',
        'Vedic Math',
        'Unknown',
      ]);

      expect(result).toEqual(
        new Map([
          ['Abacus', 1],
          ['Vedic Math', 2],
        ]),
      );
    });

    it('dedupes names before querying the repository (one IN-query, no waste)', async () => {
      programRepo.findByNames.mockResolvedValue([]);

      await service.resolvePrograms(['Abacus', 'Abacus', 'Vedic Math']);

      expect(programRepo.findByNames).toHaveBeenCalledTimes(1);
      expect(programRepo.findByNames).toHaveBeenCalledWith([
        'Abacus',
        'Vedic Math',
      ]);
    });

    it('returns an empty map and skips the repo call when no names are provided', async () => {
      const result = await service.resolvePrograms([]);

      expect(result.size).toBe(0);
      expect(programRepo.findByNames).not.toHaveBeenCalled();
    });
  });

  describe('resolveLevels', () => {
    it('returns a map keyed by "programId|code" to {id, code, name}', async () => {
      levelRepo.findByProgramIdsAndCodes.mockResolvedValue([
        { id: 10, programId: 1, streamId: 100, code: 'L1', name: 'Foundation' },
        { id: 11, programId: 1, streamId: 100, code: 'L2', name: 'Intermediate' },
        { id: 20, programId: 2, streamId: 200, code: 'L1', name: 'Other Foundation' },
      ]);

      const result = await service.resolveLevels([
        { programId: 1, code: 'L1' },
        { programId: 1, code: 'L2' },
        { programId: 2, code: 'L1' },
      ]);

      expect(result).toEqual(
        new Map([
          ['1|L1', { id: 10, code: 'L1', name: 'Foundation', streamId: 100 }],
          ['1|L2', { id: 11, code: 'L2', name: 'Intermediate', streamId: 100 }],
          ['2|L1', { id: 20, code: 'L1', name: 'Other Foundation', streamId: 200 }],
        ]),
      );
    });

    it('dedupes (programId, code) pairs before querying', async () => {
      levelRepo.findByProgramIdsAndCodes.mockResolvedValue([]);

      await service.resolveLevels([
        { programId: 1, code: 'L1' },
        { programId: 1, code: 'L1' }, // duplicate
        { programId: 1, code: 'L2' },
      ]);

      expect(levelRepo.findByProgramIdsAndCodes).toHaveBeenCalledTimes(1);
      expect(levelRepo.findByProgramIdsAndCodes).toHaveBeenCalledWith([
        { programId: 1, code: 'L1' },
        { programId: 1, code: 'L2' },
      ]);
    });

    it('returns an empty map and skips the repo call when no items are provided', async () => {
      const result = await service.resolveLevels([]);

      expect(result.size).toBe(0);
      expect(levelRepo.findByProgramIdsAndCodes).not.toHaveBeenCalled();
    });
  });

  describe('resolveFranchises', () => {
    it('returns a map of franchise name to (string) id for found franchises', async () => {
      franchiseRepo.findByNames.mockResolvedValue([
        { id: 'FR-001', name: 'Chennai T-Nagar' },
        { id: 'FR-002', name: 'Bengaluru HSR' },
      ]);

      const result = await service.resolveFranchises([
        'Chennai T-Nagar',
        'Bengaluru HSR',
        'Mumbai Andheri',
      ]);

      expect(result).toEqual(
        new Map([
          ['Chennai T-Nagar', 'FR-001'],
          ['Bengaluru HSR', 'FR-002'],
        ]),
      );
    });

    it('dedupes names and skips the repo call on empty input', async () => {
      franchiseRepo.findByNames.mockResolvedValue([]);

      await service.resolveFranchises(['A', 'A', 'B']);

      expect(franchiseRepo.findByNames).toHaveBeenCalledWith(['A', 'B']);

      const empty = await service.resolveFranchises([]);
      expect(empty.size).toBe(0);
    });
  });

  describe('findFranchiseeByEmail / findFranchiseeByPhone', () => {
    it('delegates to the franchisee repository (email)', async () => {
      const row = { id: 99, email: 'owner@example.com', phone: '9876543210' };
      franchiseeRepo.findOneByEmail.mockResolvedValue(row);

      const result = await service.findFranchiseeByEmail('owner@example.com');

      expect(franchiseeRepo.findOneByEmail).toHaveBeenCalledWith(
        'owner@example.com',
      );
      expect(result).toEqual(row);
    });

    it('delegates to the franchisee repository (phone)', async () => {
      franchiseeRepo.findOneByPhone.mockResolvedValue(null);

      const result = await service.findFranchiseeByPhone('9999999999');

      expect(franchiseeRepo.findOneByPhone).toHaveBeenCalledWith('9999999999');
      expect(result).toBeNull();
    });
  });

  describe('resolveInstructors', () => {
    it('returns a map of instructorCode to {id, franchiseId, name}, deduping inputs', async () => {
      ciRepo.findByInstructorCodes.mockResolvedValue([
        { id: 88, instructorCode: 'TN-CHN-CI-2025-0001', franchiseId: 'FR-001', name: 'Jane' },
        { id: 89, instructorCode: 'TN-CHN-CI-2025-0002', franchiseId: 'FR-002', name: 'John' },
      ]);

      const result = await service.resolveInstructors([
        'TN-CHN-CI-2025-0001',
        'TN-CHN-CI-2025-0001',
        'TN-CHN-CI-2025-0002',
      ]);

      expect(ciRepo.findByInstructorCodes).toHaveBeenCalledWith([
        'TN-CHN-CI-2025-0001',
        'TN-CHN-CI-2025-0002',
      ]);
      expect(result).toEqual(
        new Map([
          ['TN-CHN-CI-2025-0001', { id: 88, franchiseId: 'FR-001', name: 'Jane' }],
          ['TN-CHN-CI-2025-0002', { id: 89, franchiseId: 'FR-002', name: 'John' }],
        ]),
      );
    });

    it('returns an empty map and skips the repo call when no codes are provided', async () => {
      const result = await service.resolveInstructors([]);
      expect(result.size).toBe(0);
      expect(ciRepo.findByInstructorCodes).not.toHaveBeenCalled();
    });
  });
});
