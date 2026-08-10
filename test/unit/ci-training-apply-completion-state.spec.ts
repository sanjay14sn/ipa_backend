import { CITrainingService } from '@ci-training/application/services/ci-training.service';

/**
 * Was `CITrainingService.applyCompletionState`, renamed to
 * `adminForceSetCompletion` — and the model underneath it changed, so these
 * tests are remapped rather than renamed:
 *
 * - Paid-ness is no longer this service's to write. Waiving moved to
 *   receivables (`bulkWaiveTrainingFeesThroughLevel`), whose ITEM_SETTLED event
 *   unlocks the covered levels through the settlement listener. The old
 *   `packagePaidFlags` / package-assignment inputs are gone entirely, along
 *   with the purchase and package repositories they came from.
 * - This method now only marks ALREADY-paid levels complete, and never sets
 *   `paid` itself. So the three original concerns — levels get completed,
 *   paid-but-not-completed is reachable, unpaid levels are left alone — are
 *   preserved, but asserted against the new split of responsibilities.
 * - The constructor lost purchases/purchasePackages/packageAssignments/
 *   packageLevels/billing and gained receivablesReads + ciTrainingEvents
 *   (14 positional args down to 11).
 */
describe('CITrainingService.adminForceSetCompletion', () => {
  let service: CITrainingService;
  let trainings: {
    findAll: jest.Mock;
    bulkUpdateCompletionState: jest.Mock;
    setActiveTrainingForInstructor: jest.Mock;
  };
  let assignments: {
    findOpenByTraining: jest.Mock;
    clearOpenAssignmentsForTraining: jest.Mock;
    clearOpenAssignmentsForTrainings: jest.Mock;
  };
  let instructors: { findById: jest.Mock };
  let catalog: { findTrainingLevelsByProgram: jest.Mock };
  let franchiseReads: { findById: jest.Mock };
  let receivablesReads: { bulkWaiveTrainingFeesThroughLevel: jest.Mock };

  const admin = { sub: 3, adminRole: 'super', state: null } as any;

  beforeEach(() => {
    trainings = {
      findAll: jest.fn().mockResolvedValue([]),
      bulkUpdateCompletionState: jest.fn().mockResolvedValue(undefined),
      setActiveTrainingForInstructor: jest.fn().mockResolvedValue(undefined),
    };
    // A truthy open assignment short-circuits evaluateProgressAndAssign, so
    // these tests stay focused on the completion write.
    assignments = {
      findOpenByTraining: jest.fn().mockResolvedValue({ id: 1 }),
      clearOpenAssignmentsForTraining: jest.fn().mockResolvedValue(undefined),
      clearOpenAssignmentsForTrainings: jest.fn().mockResolvedValue(undefined),
    };
    instructors = {
      findById: jest.fn().mockResolvedValue({ id: 7, programId: 4, franchiseId: 'FR-1' }),
    };
    catalog = {
      findTrainingLevelsByProgram: jest.fn().mockResolvedValue([
        { id: 10, displayOrder: 1 },
        { id: 11, displayOrder: 2 },
        { id: 12, displayOrder: 3 },
      ]),
    };
    franchiseReads = { findById: jest.fn().mockResolvedValue({ id: 'FR-1', state: 'TN' }) };
    receivablesReads = {
      bulkWaiveTrainingFeesThroughLevel: jest.fn().mockResolvedValue(undefined),
    };

    service = new CITrainingService(
      trainings as any,
      assignments as any,
      {} as any, // sessions
      instructors as any,
      catalog as any,
      {} as any, // contracting
      franchiseReads as any,
      receivablesReads as any,
      { run: async <T>(fn: () => Promise<T>) => fn() } as any, // transactions
      { emit: jest.fn() } as any, // ciTrainingEvents
    );
  });

  it('marks already-paid levels through the boundary as completed with 80% marks', async () => {
    trainings.findAll.mockResolvedValue([
      { id: 1, instructorId: 7, trainingLevelId: 10, displayOrder: 1, paid: true, isCompleted: false },
      { id: 2, instructorId: 7, trainingLevelId: 11, displayOrder: 2, paid: true, isCompleted: false },
      { id: 3, instructorId: 7, trainingLevelId: 12, displayOrder: 3, paid: true, isCompleted: false },
    ]);

    await service.adminForceSetCompletion({
      instructorId: 7,
      admin,
      completedThrough: 2,
    });

    // Only levels at or below the boundary, and `paid` is never written here.
    expect(trainings.bulkUpdateCompletionState).toHaveBeenCalledWith(
      [
        { id: 1, isCompleted: true, marks: 80, additionalDetails: 'COMPLETED' },
        { id: 2, isCompleted: true, marks: 80, additionalDetails: 'COMPLETED' },
      ],
      undefined,
    );
  });

  it('cancels open session assignments for the levels it completes', async () => {
    // Regression: a CI already ASSIGNED to a session for level 1 was
    // force-completed past it. The stale ASSIGNED row could never be resolved
    // (marks recording rejects a completed training) and wedged its session.
    trainings.findAll.mockResolvedValue([
      { id: 1, instructorId: 7, trainingLevelId: 10, displayOrder: 1, paid: true, isCompleted: false },
      { id: 2, instructorId: 7, trainingLevelId: 11, displayOrder: 2, paid: true, isCompleted: false },
      { id: 3, instructorId: 7, trainingLevelId: 12, displayOrder: 3, paid: true, isCompleted: false },
    ]);

    await service.adminForceSetCompletion({
      instructorId: 7,
      admin,
      completedThrough: 2,
    });

    expect(assignments.clearOpenAssignmentsForTrainings).toHaveBeenCalledWith(
      [1, 2],
      admin.sub,
      undefined,
    );
  });

  it('delegates the money side to receivables instead of setting paid itself', async () => {
    trainings.findAll.mockResolvedValue([
      { id: 1, instructorId: 7, trainingLevelId: 10, displayOrder: 1, paid: true, isCompleted: false },
    ]);

    await service.adminForceSetCompletion({
      instructorId: 7,
      admin,
      completedThrough: 1,
    });

    expect(receivablesReads.bulkWaiveTrainingFeesThroughLevel).toHaveBeenCalledWith({
      courseInstructorId: 7,
      throughLevel: 1,
      adminId: 3,
      reason: 'Force-completed by admin',
    });
    const [rows] = trainings.bulkUpdateCompletionState.mock.calls[0] ?? [[]];
    for (const row of rows) {
      expect(row).not.toHaveProperty('paid');
    }
  });

  it('leaves an unpaid level alone even when it is below the boundary', async () => {
    trainings.findAll.mockResolvedValue([
      { id: 1, instructorId: 7, trainingLevelId: 10, displayOrder: 1, paid: false, isCompleted: false },
      { id: 2, instructorId: 7, trainingLevelId: 11, displayOrder: 2, paid: true, isCompleted: false },
    ]);

    await service.adminForceSetCompletion({
      instructorId: 7,
      admin,
      completedThrough: 2,
    });

    expect(trainings.bulkUpdateCompletionState).toHaveBeenCalledWith(
      [{ id: 2, isCompleted: true, marks: 80, additionalDetails: 'COMPLETED' }],
      undefined,
    );
  });

  it('does not re-write a level that is already completed', async () => {
    trainings.findAll.mockResolvedValue([
      { id: 1, instructorId: 7, trainingLevelId: 10, displayOrder: 1, paid: true, isCompleted: true },
    ]);

    await service.adminForceSetCompletion({
      instructorId: 7,
      admin,
      completedThrough: 1,
    });

    expect(trainings.bulkUpdateCompletionState).not.toHaveBeenCalled();
    expect(assignments.clearOpenAssignmentsForTrainings).not.toHaveBeenCalled();
  });

  it('rejects a boundary outside the program level range', async () => {
    await expect(
      service.adminForceSetCompletion({ instructorId: 7, admin, completedThrough: 9 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await expect(
      service.adminForceSetCompletion({ instructorId: 7, admin, completedThrough: 0 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(receivablesReads.bulkWaiveTrainingFeesThroughLevel).not.toHaveBeenCalled();
  });

  it('rejects a program with no training levels', async () => {
    catalog.findTrainingLevelsByProgram.mockResolvedValue([]);

    await expect(
      service.adminForceSetCompletion({ instructorId: 7, admin, completedThrough: 1 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('forbids a staff admin from another region', async () => {
    const staff = { sub: 9, adminRole: 'staff', state: 'KA' } as any;

    await expect(
      service.adminForceSetCompletion({ instructorId: 7, admin: staff, completedThrough: 1 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect(receivablesReads.bulkWaiveTrainingFeesThroughLevel).not.toHaveBeenCalled();
  });
});
