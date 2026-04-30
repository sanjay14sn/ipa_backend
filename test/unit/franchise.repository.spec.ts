import { Op } from '@sequelize/core';
import { FranchiseRepository } from '@franchise-network/infrastructure/repositories/franchise.repository';
import { FranchiseStatus } from '@shared/enums/domain.enums';

describe('FranchiseRepository admin status scoping', () => {
  let repository: FranchiseRepository;
  let findPaginatedSpy: jest.SpyInstance;

  beforeEach(() => {
    repository = new FranchiseRepository({} as any);
    findPaginatedSpy = jest
      .spyOn(repository, 'findPaginated')
      .mockResolvedValue({ rows: [], total: 0, page: 1, limit: 20 } as any);
  });

  afterEach(() => {
    findPaginatedSpy.mockRestore();
  });

  it('defaults admin-visible franchise rows to approved lifecycle statuses', async () => {
    await repository.findAdminVisiblePaginatedWithProgram({});

    expect(findPaginatedSpy).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        distinct: true,
        where: {
          status: {
            [Op.in]: [
              FranchiseStatus.Approved,
              FranchiseStatus.Active,
              FranchiseStatus.Suspended,
              FranchiseStatus.Inactive,
            ],
          },
        },
      }),
    );
  });

  it('narrows admin-visible franchise rows to a valid status', async () => {
    await repository.findAdminVisiblePaginatedWithProgram({
      status: FranchiseStatus.Active,
    });

    expect(findPaginatedSpy).toHaveBeenCalledWith(
      { status: FranchiseStatus.Active },
      expect.objectContaining({
        where: {
          status: FranchiseStatus.Active,
        },
      }),
    );
  });

  it('ignores pending when filtering admin-visible franchise rows', async () => {
    await repository.findAdminVisiblePaginatedWithProgram({
      status: FranchiseStatus.Pending,
    });

    expect(findPaginatedSpy).toHaveBeenCalledWith(
      { status: FranchiseStatus.Pending },
      expect.objectContaining({
        where: {
          status: {
            [Op.in]: [
              FranchiseStatus.Approved,
              FranchiseStatus.Active,
              FranchiseStatus.Suspended,
              FranchiseStatus.Inactive,
            ],
          },
        },
      }),
    );
  });

  it('defaults application rows to pending and rejected statuses', async () => {
    await repository.findApplicationsPaginatedWithProgram({});

    expect(findPaginatedSpy).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        distinct: true,
        where: {
          status: {
            [Op.in]: [FranchiseStatus.Pending, FranchiseStatus.Rejected],
          },
        },
      }),
    );
  });

  it('narrows application rows to pending when requested', async () => {
    await repository.findApplicationsPaginatedWithProgram({
      status: FranchiseStatus.Pending,
    });

    expect(findPaginatedSpy).toHaveBeenCalledWith(
      { status: FranchiseStatus.Pending },
      expect.objectContaining({
        where: {
          status: FranchiseStatus.Pending,
        },
      }),
    );
  });

  it('ignores approved when filtering application rows', async () => {
    await repository.findApplicationsPaginatedWithProgram({
      status: FranchiseStatus.Approved,
    });

    expect(findPaginatedSpy).toHaveBeenCalledWith(
      { status: FranchiseStatus.Approved },
      expect.objectContaining({
        where: {
          status: {
            [Op.in]: [FranchiseStatus.Pending, FranchiseStatus.Rejected],
          },
        },
      }),
    );
  });
});
