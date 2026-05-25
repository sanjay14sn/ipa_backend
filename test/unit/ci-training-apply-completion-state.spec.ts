import { CITrainingService } from '@ci-training/application/services/ci-training.service';

describe('CITrainingService.applyCompletionState', () => {
  let service: CITrainingService;
  let trainings: {
    findAll: jest.Mock;
    bulkUpdateCompletionState: jest.Mock;
    setActiveTrainingForInstructor: jest.Mock;
  };
  let packageAssignments: { findActiveByInstructor: jest.Mock };
  let packageLevels: { findByPackages: jest.Mock };
  let assignments: { findOpenByTraining: jest.Mock };

  beforeEach(() => {
    trainings = {
      findAll: jest.fn(),
      bulkUpdateCompletionState: jest.fn().mockResolvedValue(undefined),
      setActiveTrainingForInstructor: jest.fn().mockResolvedValue(undefined),
    };
    packageAssignments = { findActiveByInstructor: jest.fn() };
    packageLevels = { findByPackages: jest.fn() };
    assignments = { findOpenByTraining: jest.fn().mockResolvedValue(null) };

    service = new CITrainingService(
      trainings as any,
      assignments as any,
      {} as any, // sessions
      {} as any, // purchases
      {} as any, // purchasePackages
      packageAssignments as any,
      packageLevels as any,
      {} as any, // instructors
      {} as any, // ciRepo
      {} as any, // catalog
      {} as any, // contracting
      {} as any, // franchiseReads
      {} as any, // billing
      { run: async <T>(fn: () => Promise<T>) => fn() } as any, // transactions
    );
  });

  it('marks completed levels as paid + completed with 80% marks', async () => {
    packageAssignments.findActiveByInstructor.mockResolvedValue([
      { id: 100, packageOrder: 1 },
      { id: 200, packageOrder: 2 },
    ]);
    packageLevels.findByPackages.mockResolvedValue([
      { packageId: 100, trainingLevelId: 10 },
      { packageId: 100, trainingLevelId: 11 },
      { packageId: 200, trainingLevelId: 12 },
    ]);
    trainings.findAll.mockResolvedValue([
      { id: 1, instructorId: 7, trainingLevelId: 10, displayOrder: 1, paid: false, isCompleted: false },
      { id: 2, instructorId: 7, trainingLevelId: 11, displayOrder: 2, paid: false, isCompleted: false },
      { id: 3, instructorId: 7, trainingLevelId: 12, displayOrder: 3, paid: false, isCompleted: false },
    ]);

    await service.applyCompletionState({
      instructorId: 7,
      completedThrough: 2,
      packagePaidFlags: new Map([[1, true], [2, false]]),
    });

    expect(trainings.bulkUpdateCompletionState).toHaveBeenCalledWith(
      expect.arrayContaining([
        { id: 1, paid: true, isCompleted: true, marks: 80 },
        { id: 2, paid: true, isCompleted: true, marks: 80 },
        { id: 3, paid: false, isCompleted: false, marks: null },
      ]),
    );
  });

  it('marks pending levels in admin-paid packages as paid but not completed', async () => {
    packageAssignments.findActiveByInstructor.mockResolvedValue([
      { id: 100, packageOrder: 1 },
    ]);
    packageLevels.findByPackages.mockResolvedValue([
      { packageId: 100, trainingLevelId: 10 },
      { packageId: 100, trainingLevelId: 11 },
    ]);
    trainings.findAll.mockResolvedValue([
      { id: 1, instructorId: 7, trainingLevelId: 10, displayOrder: 1, paid: false, isCompleted: false },
      { id: 2, instructorId: 7, trainingLevelId: 11, displayOrder: 2, paid: false, isCompleted: false },
    ]);

    await service.applyCompletionState({
      instructorId: 7,
      completedThrough: null,
      packagePaidFlags: new Map([[1, true]]),
    });

    expect(trainings.bulkUpdateCompletionState).toHaveBeenCalledWith(
      expect.arrayContaining([
        { id: 1, paid: true, isCompleted: false, marks: null },
        { id: 2, paid: true, isCompleted: false, marks: null },
      ]),
    );
  });

  it('leaves unpaid packages with paid=false', async () => {
    packageAssignments.findActiveByInstructor.mockResolvedValue([
      { id: 100, packageOrder: 1 },
    ]);
    packageLevels.findByPackages.mockResolvedValue([
      { packageId: 100, trainingLevelId: 10 },
    ]);
    trainings.findAll.mockResolvedValue([
      { id: 1, instructorId: 7, trainingLevelId: 10, displayOrder: 1, paid: false, isCompleted: false },
    ]);

    await service.applyCompletionState({
      instructorId: 7,
      completedThrough: null,
      packagePaidFlags: new Map([[1, false]]),
    });

    expect(trainings.bulkUpdateCompletionState).toHaveBeenCalledWith([
      { id: 1, paid: false, isCompleted: false, marks: null },
    ]);
  });
});
