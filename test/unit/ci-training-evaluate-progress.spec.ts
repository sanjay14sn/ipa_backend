import { CITrainingService } from '@ci-training/application/services/ci-training.service';

/**
 * Covers the progression rewire: evaluateProgressAndAssign now walks the
 * program's nextLevelId chain (catalog order) and activates the first
 * non-completed level the CI has paid for. Reaching the end of the chain (all
 * levels completed) or a not-yet-unlocked level leaves nothing active.
 */
describe('CITrainingService.evaluateProgressAndAssign (nextLevelId chain walk)', () => {
  const PROGRAM_ID = 1;
  const INSTRUCTOR_ID = 7;

  // L1(id10) -> L2(id20) -> L3(id30) -> null
  const chain = [
    { id: 10, displayOrder: 1, nextLevelId: 20 },
    { id: 20, displayOrder: 2, nextLevelId: 30 },
    { id: 30, displayOrder: 3, nextLevelId: null },
  ];

  let trainings: {
    findAll: jest.Mock;
    setActiveTrainingForInstructor: jest.Mock;
  };
  let assignments: { findOpenByTraining: jest.Mock };
  let instructors: { findById: jest.Mock };
  let catalog: { findTrainingLevelsByProgram: jest.Mock };
  let service: CITrainingService;

  beforeEach(() => {
    trainings = {
      findAll: jest.fn(),
      setActiveTrainingForInstructor: jest.fn().mockResolvedValue(undefined),
    };
    // A truthy open assignment short-circuits before assignTrainingToSessionOrWaiting,
    // keeping these tests focused on the active-level decision.
    assignments = { findOpenByTraining: jest.fn().mockResolvedValue({ id: 1 }) };
    instructors = {
      findById: jest.fn().mockResolvedValue({
        id: INSTRUCTOR_ID,
        franchiseId: 'F1',
        programId: PROGRAM_ID,
        status: 'Approved',
      }),
    };
    catalog = {
      findTrainingLevelsByProgram: jest.fn().mockResolvedValue(chain),
    };

    service = new CITrainingService(
      trainings as any, // trainings
      assignments as any, // assignments
      {} as any, // sessions
      instructors as any, // instructors
      {} as any, // ciRepo
      catalog as any, // catalog
      {} as any, // contracting
      {} as any, // franchiseReads
      {} as any, // receivablesReads
      {} as any, // transactions
      {} as any, // ciTrainingEvents (tested paths short-circuit before assignment)
    );
  });

  const run = () => (service as any).evaluateProgressAndAssign(INSTRUCTOR_ID);

  it('activates the first paid, uncompleted level', async () => {
    trainings.findAll.mockResolvedValue([
      { id: 1, trainingLevelId: 10, paid: true, isCompleted: false },
      { id: 2, trainingLevelId: 20, paid: true, isCompleted: false },
    ]);
    await run();
    expect(trainings.setActiveTrainingForInstructor).toHaveBeenCalledWith(
      INSTRUCTOR_ID,
      1,
    );
  });

  it('advances to the next paid level once the current one is completed', async () => {
    trainings.findAll.mockResolvedValue([
      { id: 1, trainingLevelId: 10, paid: true, isCompleted: true },
      { id: 2, trainingLevelId: 20, paid: true, isCompleted: false },
    ]);
    await run();
    expect(trainings.setActiveTrainingForInstructor).toHaveBeenCalledWith(
      INSTRUCTOR_ID,
      2,
    );
  });

  it('activates nothing when all levels are completed (terminal)', async () => {
    trainings.findAll.mockResolvedValue([
      { id: 1, trainingLevelId: 10, paid: true, isCompleted: true },
      { id: 2, trainingLevelId: 20, paid: true, isCompleted: true },
      { id: 3, trainingLevelId: 30, paid: true, isCompleted: true },
    ]);
    await run();
    expect(trainings.setActiveTrainingForInstructor).toHaveBeenCalledWith(
      INSTRUCTOR_ID,
      null,
    );
  });

  it('activates nothing when the next level is not yet unlocked (no paid row)', async () => {
    // L1 completed; L2 not yet unlocked (no ci_training row).
    trainings.findAll.mockResolvedValue([
      { id: 1, trainingLevelId: 10, paid: true, isCompleted: true },
    ]);
    await run();
    expect(trainings.setActiveTrainingForInstructor).toHaveBeenCalledWith(
      INSTRUCTOR_ID,
      null,
    );
  });
});
