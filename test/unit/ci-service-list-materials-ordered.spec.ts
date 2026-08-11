import { CIService } from '@course-instructor/application/services/ci.service';

/**
 * Regression for the materials-request bug: a CI who has finished all training
 * levels (no active, incomplete ci_training row) must NOT surface as needing
 * materials. listForFranchise now reports materialsOrdered=true when there is no
 * active training, so the franchisee dialog's `!materialsOrdered` filter excludes
 * graduated / between-level CIs.
 */
describe('CIService.listForFranchise — materialsOrdered derivation', () => {
  function makeCi(id: number, trainings: Array<{ materialsOrdered: boolean }>) {
    return {
      id,
      trainings,
      toJSON: () => ({ id, name: `CI-${id}` }),
    };
  }

  function buildService(rows: any[]) {
    const ciRepo = {
      listForFranchise: jest
        .fn()
        .mockResolvedValue({ rows, count: rows.length, page: 1, limit: 10 }),
    };
    const contracting = {
      resolveProgramScopeForFranchise: jest.fn().mockResolvedValue(null),
      getCiOperationalStatusMap: jest.fn().mockResolvedValue(new Map()),
    };
    const service = new CIService(
      ciRepo as any, // ciRepo
      {} as any, // franchiseReads
      {} as any, // events
      contracting as any, // contracting
      {} as any, // ciAgreements
      {} as any, // ciTrainingReads
      {} as any, // catalog
      {} as any, // counters
      {} as any, // transactions
      {} as any, // outbox
      {} as any, // membershipRepo
    );
    return service;
  }

  it('reports materialsOrdered=true for a CI with no active training (finished / between levels)', async () => {
    const service = buildService([makeCi(1, [])]);
    const out = await service.listForFranchise('FR-1');
    expect(out.rows[0].materialsOrdered).toBe(true);
  });

  it('reports materialsOrdered=false when the active level still needs materials', async () => {
    const service = buildService([makeCi(2, [{ materialsOrdered: false }])]);
    const out = await service.listForFranchise('FR-1');
    expect(out.rows[0].materialsOrdered).toBe(false);
  });

  it('reports materialsOrdered=true when the active level already ordered materials', async () => {
    const service = buildService([makeCi(3, [{ materialsOrdered: true }])]);
    const out = await service.listForFranchise('FR-1');
    expect(out.rows[0].materialsOrdered).toBe(true);
  });
});
