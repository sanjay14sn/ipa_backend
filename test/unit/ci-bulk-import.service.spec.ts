import { CIBulkImportService } from '@modules/course-instructor/application/services/ci-bulk-import.service';
import { CiStatus } from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

describe('CIBulkImportService', () => {
  let service: CIBulkImportService;
  let csv: { parse: jest.Mock };
  let resolver: {
    resolvePrograms: jest.Mock;
    resolveFranchises: jest.Mock;
    resolveCITrainingLevels: jest.Mock;
  };
  let ciRepo: { create: jest.Mock };
  let ciIdentities: { create: jest.Mock };
  let franchiseReads: { findById: jest.Mock };
  let events: { publish: jest.Mock };
  let setupExisting: { setupExisting: jest.Mock };
  let catalog: { findProgramById: jest.Mock };
  let counters: { allocate: jest.Mock };
  let transactions: { run: jest.Mock };

  beforeEach(() => {
    csv = { parse: jest.fn() };
    resolver = {
      resolvePrograms: jest.fn().mockResolvedValue(new Map()),
      resolveFranchises: jest.fn().mockResolvedValue(new Map()),
      resolveCITrainingLevels: jest.fn().mockResolvedValue(new Map()),
    };
    ciRepo = { create: jest.fn() };
    ciIdentities = { create: jest.fn() };
    franchiseReads = { findById: jest.fn() };
    events = { publish: jest.fn() };
    setupExisting = { setupExisting: jest.fn() };
    catalog = { findProgramById: jest.fn().mockResolvedValue({ code: 'AB' }) };
    counters = { allocate: jest.fn().mockResolvedValue(1) };
    transactions = { run: jest.fn().mockImplementation((fn: (t: any) => Promise<any>) => fn({})) };

    service = new CIBulkImportService(
      csv as any,
      resolver as any,
      ciRepo as any,
      ciIdentities as any,
      franchiseReads as any,
      events as any,
      setupExisting as any,
      catalog as any,
      counters as any,
      transactions as any,
    );
  });

  const baseCsvRow = {
    franchiseName: 'Chennai T-Nagar',
    programCode: 'Abacus',
    name: 'Jane Smith',
    dob: '1990-05-20',
    phone: '9876543210',
    email: 'jane@example.com',
    address: '456 Road',
    city: 'Chennai',
    bloodGroup: 'O+',
    education: 'B.Ed',
    occupation: 'Teacher',
    reference: 'Friend',
  };

  describe('preview', () => {
    it('returns data with {id,name} objects for franchise + program', async () => {
      csv.parse.mockResolvedValue({
        headers: Object.keys(baseCsvRow),
        rows: [{ rowIndex: 2, data: baseCsvRow }],
      });
      resolver.resolveFranchises.mockResolvedValue(new Map([['Chennai T-Nagar', 'FR-001']]));
      resolver.resolvePrograms.mockResolvedValue(new Map([['Abacus', 7]]));

      const result = await service.preview(Buffer.from('ignored'));

      expect(result.summary).toEqual({ total: 1, valid: 1, invalid: 0 });
      expect(result.rows[0].data).toMatchObject({
        franchise: { id: 'FR-001', name: 'Chennai T-Nagar' },
        program: { id: 7, name: 'Abacus' },
        existing: false,
        trainingLevels: [],
      });
    });

    it('leaves franchise / program null and emits errors when lookups fail', async () => {
      csv.parse.mockResolvedValue({
        headers: Object.keys(baseCsvRow),
        rows: [{ rowIndex: 2, data: baseCsvRow }],
      });

      const result = await service.preview(Buffer.from('ignored'));

      const fields = result.rows[0].errors.map((e) => e.field).sort();
      expect(fields).toEqual(expect.arrayContaining(['franchise', 'program']));
      expect(result.rows[0].data.franchise).toBeNull();
      expect(result.rows[0].data.program).toBeNull();
    });

    it('resolves training level codes (pipe-separated) into {id,code,name} objects when existing=true', async () => {
      const existingRow = {
        ...baseCsvRow,
        existing: 'true',
        state: 'Tamil Nadu',
        validFrom: '2026-01-01',
        validUntil: '2027-01-01',
        agreementSignedAt: '2025-12-01',
        completedThrough: '2',
        packageName: 'Foundation Package',
        packageCode: 'PKG-FOUND',
        packageDescription: 'Foundation training',
        packageOrder: '1',
        packageFee: '5000',
        packagePaid: 'true',
        trainingLevelCodes: 'TL-101|TL-102',
      };
      csv.parse.mockResolvedValue({
        headers: Object.keys(existingRow),
        rows: [{ rowIndex: 2, data: existingRow }],
      });
      resolver.resolveFranchises.mockResolvedValue(new Map([['Chennai T-Nagar', 'FR-001']]));
      resolver.resolvePrograms.mockResolvedValue(new Map([['Abacus', 7]]));
      resolver.resolveCITrainingLevels.mockResolvedValue(
        new Map([
          ['7|TL-101', { id: 10, code: 'TL-101', name: 'Foundation 1' }],
          ['7|TL-102', { id: 11, code: 'TL-102', name: 'Foundation 2' }],
        ]),
      );

      const result = await service.preview(Buffer.from('ignored'));

      expect(result.rows[0].errors).toEqual([]);
      expect(result.rows[0].data.trainingLevels).toEqual([
        { id: 10, code: 'TL-101', name: 'Foundation 1' },
        { id: 11, code: 'TL-102', name: 'Foundation 2' },
      ]);
    });
  });

  describe('commit', () => {
    const validData = {
      franchise: { id: 'FR-001', name: 'Chennai T-Nagar' },
      program: { id: 7, name: 'Abacus' },
      name: 'Jane Smith',
      dob: '1990-05-20',
      phone: '9876543210',
      email: 'jane@example.com',
      address: '456 Road',
      city: 'Chennai',
      bloodGroup: 'O+',
      education: 'B.Ed',
      occupation: 'Teacher',
      reference: 'Friend',
      existing: false,
      state: '',
      validFrom: '',
      validUntil: '',
      agreementSignedAt: '',
      completedThrough: null,
      packageName: '',
      packageCode: '',
      packageDescription: '',
      packageOrder: null,
      packageFee: null,
      packagePaid: false,
      trainingLevels: [],
    };

    beforeEach(() => {
      franchiseReads.findById.mockResolvedValue({
        id: 'FR-001',
        type: 'Regular',
        state: 'Tamil Nadu',
        pincode: '600001',
      });
    });

    it('fresh-CI path: creates CI Active + identity + emits CREDENTIALS_ISSUED', async () => {
      ciRepo.create.mockResolvedValue({ id: 101 });
      ciIdentities.create.mockResolvedValue({ id: 201 });

      const result = await service.commit([{ rowIndex: 2, data: validData }], 99);

      expect(ciRepo.create).toHaveBeenCalledTimes(1);
      expect(ciRepo.create.mock.calls[0][0]).toMatchObject({
        franchiseId: 'FR-001',
        programId: 7,
        status: CiStatus.Active,
        createdBy: 99,
      });
      expect(events.publish).toHaveBeenCalledWith(
        DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
        expect.any(Object),
      );
      expect(result.created).toHaveLength(1);
    });

    it('existing=true path: delegates to setupExisting with extracted IDs', async () => {
      setupExisting.setupExisting.mockResolvedValue({
        courseInstructorId: 555,
        instructorCode: 'TN-CHN-CI-2026-0099',
        agreementId: 777,
        assignedPackageIds: [101],
      });

      const result = await service.commit(
        [
          {
            rowIndex: 2,
            data: {
              ...validData,
              existing: true,
              state: 'Tamil Nadu',
              validFrom: '2026-01-01',
              validUntil: '2027-01-01',
              agreementSignedAt: '2025-12-01',
              completedThrough: 2,
              packageName: 'Foundation',
              packageCode: 'PKG-F',
              packageDescription: 'Foundation',
              packageOrder: 1,
              packageFee: 5000,
              packagePaid: true,
              trainingLevels: [
                { id: 10, code: 'TL-101', name: 'L1' },
                { id: 11, code: 'TL-102', name: 'L2' },
              ],
            },
          },
        ],
        99,
      );

      expect(setupExisting.setupExisting).toHaveBeenCalledTimes(1);
      const [dto] = setupExisting.setupExisting.mock.calls[0];
      expect(dto).toMatchObject({
        franchiseId: 'FR-001',
        programId: 7,
        trainingPackages: [
          expect.objectContaining({ trainingLevelIds: [10, 11] }),
        ],
      });
      expect(result.created[0].record).toEqual({
        id: 555,
        instructorCode: 'TN-CHN-CI-2026-0099',
        email: 'jane@example.com',
      });
    });

    it('rejects rows with null franchise / program', async () => {
      const result = await service.commit(
        [{ rowIndex: 2, data: { ...validData, franchise: null } }],
        99,
      );
      expect(ciRepo.create).not.toHaveBeenCalled();
      expect(setupExisting.setupExisting).not.toHaveBeenCalled();
      expect(result.failed[0].error).toMatch(/required/);
    });
  });
});
