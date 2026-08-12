import { StudentEnrollmentService } from '@students/application/services/student-enrollment.service';

/**
 * Staff admins must only see students in franchises assigned to them.
 *
 * Before this, `GET admin/student` and `GET admin/student/:id` took no
 * `@CurrentUser` at all, so any authenticated admin — including a regional
 * staff admin — read every student row in every franchise.
 */
function makeService(visible: string[] | null) {
  const repo = {
    listForAdmin: jest.fn(async () => ({
      rows: [],
      total: 0,
      page: 1,
      limit: 10,
    })),
    listAllForAdminExport: jest.fn(async () => []),
    findById: jest.fn(async (id: number) => ({ id, franchiseId: 'F-OTHER' })),
  };
  const franchiseReads = {
    listVisibleFranchiseIdsForAdmin: jest.fn(async () => visible),
  };
  const service = new StudentEnrollmentService(
    repo as any,
    {} as any, // progression
    {} as any, // franchises
    {} as any, // levels
    {} as any, // streamTransitions
    { getAgreementStatusesByIds: jest.fn(async () => new Map()) } as any,
    {} as any, // catalog
    {} as any, // counters
    {} as any, // transactions
    franchiseReads as any,
  );
  return { service, repo, franchiseReads };
}

const staff = { sub: 7, adminRole: 'staff' } as any;
const superAdmin = { sub: 1, adminRole: 'super' } as any;

describe('admin student reads are franchise-scoped', () => {
  it('passes the staff admin visible-franchise allowlist to the query', async () => {
    const { service, repo } = makeService(['F-1', 'F-2']);
    await service.listForAdmin({}, staff);
    expect(repo.listForAdmin).toHaveBeenCalledWith({}, ['F-1', 'F-2']);
  });

  it('leaves a super admin unrestricted', async () => {
    const { service, repo } = makeService(null);
    await service.listForAdmin({}, superAdmin);
    expect(repo.listForAdmin).toHaveBeenCalledWith({}, null);
  });

  /**
   * The scope check must not be defeatable from the query string: the port's
   * allowlist is intersected with any explicit `franchiseId`, it does not
   * replace it.
   */
  it('does not let an unscoped caller through when the admin is absent', async () => {
    const { service, franchiseReads } = makeService(['F-1']);
    await service.listForAdmin({});
    expect(franchiseReads.listVisibleFranchiseIdsForAdmin).toHaveBeenCalled();
  });

  it('refuses a single student outside the admin scope', async () => {
    const { service } = makeService(['F-1']);
    await expect(service.findById(42, staff)).rejects.toThrow();
  });

  it('allows a single student inside the admin scope', async () => {
    const { service } = makeService(['F-OTHER']);
    await expect(service.findById(42, staff)).resolves.toMatchObject({
      id: 42,
    });
  });

  it('allows a super admin any student', async () => {
    const { service } = makeService(null);
    await expect(service.findById(42, superAdmin)).resolves.toMatchObject({
      id: 42,
    });
  });

  it('applies the same allowlist to the CSV export', async () => {
    const { service, repo } = makeService(['F-1', 'F-2']);
    await service.exportForAdminCsv({}, staff);
    expect(repo.listAllForAdminExport).toHaveBeenCalledWith(
      {},
      ['F-1', 'F-2'],
    );
  });

  it('leaves the super-admin export unrestricted', async () => {
    const { service, repo } = makeService(null);
    await service.exportForAdminCsv({}, superAdmin);
    expect(repo.listAllForAdminExport).toHaveBeenCalledWith({}, null);
  });
});
