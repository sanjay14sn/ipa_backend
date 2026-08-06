import { StudentLevelProgressionService } from '../../src/modules/students/application/services/student-level-progression.service';

/**
 * PATCH /student/:studentId/progression/:progressionId verified that
 * :studentId belonged to the caller's franchise and then addressed the
 * progression by id alone, so any franchisee could set arbitrary marks and
 * status on any student's progression in the system. It also applied no marks
 * ceiling and no state-machine check.
 */

function makeService(
  opts: { row?: any; totalMarks?: number | null } = {},
) {
  const {
    row = {
      id: 100,
      studentId: 7,
      levelId: 1,
      status: 'UNDERGOING',
      marks: 50,
      completedAt: null,
    },
    totalMarks = 100,
  } = opts;

  const repo = {
    // Returns a row only when the id/student pair matches — this is what the
    // scoped repository finder enforces in SQL.
    findByIdForStudent: jest.fn(async (id: number, studentId: number) =>
      row && row.id === id && row.studentId === studentId ? row : null,
    ),
    findById: jest.fn().mockResolvedValue(row),
    updateStatus: jest.fn().mockResolvedValue(undefined),
  };
  const levels = {
    findById: jest.fn().mockResolvedValue({ id: 1, totalMarks }),
  };

  const service = new StudentLevelProgressionService(
    repo as any,
    {} as any,
    {} as any,
    levels as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

  return { service, repo };
}

describe('updateMarksAndStatus ownership scoping', () => {
  it('updates the progression when it belongs to the named student', async () => {
    const { service, repo } = makeService();

    await service.updateMarksAndStatus(100, {
      studentId: 7,
      marks: 80,
      updatedBy: 3,
    });

    expect(repo.updateStatus).toHaveBeenCalled();
  });

  it('refuses a progression belonging to a different student', async () => {
    const { service, repo } = makeService();

    await expect(
      service.updateMarksAndStatus(100, {
        studentId: 999,
        marks: 80,
        updatedBy: 3,
      }),
    ).rejects.toThrow(/Progression not found/);

    expect(repo.updateStatus).not.toHaveBeenCalled();
  });

  it('scopes the lookup by student rather than by id alone', async () => {
    const { service, repo } = makeService();

    await service.updateMarksAndStatus(100, {
      studentId: 7,
      marks: 80,
      updatedBy: 3,
    });

    expect(repo.findByIdForStudent).toHaveBeenCalledWith(100, 7);
  });
});

describe('updateMarksAndStatus validation', () => {
  it('rejects marks above the level total', async () => {
    const { service, repo } = makeService({ totalMarks: 100 });

    await expect(
      service.updateMarksAndStatus(100, {
        studentId: 7,
        marks: 999999,
        updatedBy: 3,
      }),
    ).rejects.toThrow(/cannot exceed/);

    expect(repo.updateStatus).not.toHaveBeenCalled();
  });

  it('allows marks when the level declares no total', async () => {
    const { service, repo } = makeService({ totalMarks: null });

    await service.updateMarksAndStatus(100, {
      studentId: 7,
      marks: 999,
      updatedBy: 3,
    });

    expect(repo.updateStatus).toHaveBeenCalled();
  });

  it('refuses to reopen a completed progression', async () => {
    const { service, repo } = makeService({
      row: {
        id: 100,
        studentId: 7,
        levelId: 1,
        status: 'COMPLETED',
        marks: 90,
        completedAt: new Date('2026-01-01'),
      },
    });

    await expect(
      service.updateMarksAndStatus(100, {
        studentId: 7,
        status: 'ENROLLED',
        updatedBy: 3,
      }),
    ).rejects.toThrow(/cannot be reopened/);

    expect(repo.updateStatus).not.toHaveBeenCalled();
  });
});
