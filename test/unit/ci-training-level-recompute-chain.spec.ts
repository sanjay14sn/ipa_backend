import { CITrainingLevelService } from '@academic-catalog/application/services/ci-training-level.service';

describe('CITrainingLevelService.recomputeProgramChain', () => {
  let trainingLevelRepo: { findAll: jest.Mock; update: jest.Mock };
  let service: CITrainingLevelService;

  beforeEach(() => {
    trainingLevelRepo = {
      findAll: jest.fn(),
      update: jest.fn().mockResolvedValue([1]),
    };
    service = new CITrainingLevelService(
      {} as any, // programRepo
      trainingLevelRepo as any,
      {} as any, // levelRepo
    );
  });

  it('no-ops for an empty program', async () => {
    trainingLevelRepo.findAll.mockResolvedValue([]);
    await service.recomputeProgramChain(1);
    expect(trainingLevelRepo.update).not.toHaveBeenCalled();
  });

  it('leaves a single terminal level untouched', async () => {
    trainingLevelRepo.findAll.mockResolvedValue([
      { id: 10, displayOrder: 1, nextLevelId: null },
    ]);
    await service.recomputeProgramChain(1);
    expect(trainingLevelRepo.update).not.toHaveBeenCalled();
  });

  it('nulls a single level that has a stale pointer', async () => {
    trainingLevelRepo.findAll.mockResolvedValue([
      { id: 10, displayOrder: 1, nextLevelId: 99 },
    ]);
    await service.recomputeProgramChain(1);
    expect(trainingLevelRepo.update).toHaveBeenCalledTimes(1);
    expect(trainingLevelRepo.update).toHaveBeenCalledWith(
      { id: 10 },
      { nextLevelId: null },
    );
  });

  it('links each level to its successor and leaves the last null', async () => {
    trainingLevelRepo.findAll.mockResolvedValue([
      { id: 10, displayOrder: 1, nextLevelId: null },
      { id: 20, displayOrder: 2, nextLevelId: null },
      { id: 30, displayOrder: 3, nextLevelId: null },
    ]);
    await service.recomputeProgramChain(1);
    expect(trainingLevelRepo.update).toHaveBeenCalledWith(
      { id: 10 },
      { nextLevelId: 20 },
    );
    expect(trainingLevelRepo.update).toHaveBeenCalledWith(
      { id: 20 },
      { nextLevelId: 30 },
    );
    // The last level is already null → no update issued for it.
    expect(trainingLevelRepo.update).toHaveBeenCalledTimes(2);
  });

  it('is idempotent when the chain is already correct', async () => {
    trainingLevelRepo.findAll.mockResolvedValue([
      { id: 10, displayOrder: 1, nextLevelId: 20 },
      { id: 20, displayOrder: 2, nextLevelId: 30 },
      { id: 30, displayOrder: 3, nextLevelId: null },
    ]);
    await service.recomputeProgramChain(1);
    expect(trainingLevelRepo.update).not.toHaveBeenCalled();
  });

  it('rewrites the predecessor pointer after a middle level is removed', async () => {
    // Level 20 was deleted; findAll now returns only 10 and 30.
    trainingLevelRepo.findAll.mockResolvedValue([
      { id: 10, displayOrder: 1, nextLevelId: 20 },
      { id: 30, displayOrder: 3, nextLevelId: null },
    ]);
    await service.recomputeProgramChain(1);
    expect(trainingLevelRepo.update).toHaveBeenCalledTimes(1);
    expect(trainingLevelRepo.update).toHaveBeenCalledWith(
      { id: 10 },
      { nextLevelId: 30 },
    );
  });
});
