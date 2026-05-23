import { Op } from '@sequelize/core';
import { buildListOptions } from '../../src/shared-kernel/pagination/filter.builder';

describe('buildListOptions — symbol-keyed extraWhere', () => {
  it('preserves an extraWhere that contains ONLY Symbol keys (e.g. Op.or)', () => {
    // This is a regression test for a silent filter-dropping bug:
    //   - Object.keys({ [Op.or]: [...] }) returns []
    //   - The old check `Object.keys(baseWhere).length > 0` was false
    //   - => `where` was never set => the entire filter was dropped at runtime,
    //     so a "PENDING | (ISSUED AND NOT_DISPATCHED)" eligibility query
    //     returned every row regardless of status. Verified at runtime against
    //     @sequelize/core v7: typeof Op.or === 'symbol'.
    const opts = buildListOptions(
      {} as any,
      {
        extraWhere: {
          [Op.or]: [
            { certificateStatus: 'PENDING' },
            { certificateStatus: 'ISSUED', certificateDispatchStatus: 'NOT_DISPATCHED' },
          ],
        } as any,
      },
    );
    expect(opts.where).toBeDefined();
    expect((opts.where as any)[Op.or]).toEqual([
      { certificateStatus: 'PENDING' },
      { certificateStatus: 'ISSUED', certificateDispatchStatus: 'NOT_DISPATCHED' },
    ]);
  });

  it('still applies a mixed extraWhere (Symbol + string keys)', () => {
    const opts = buildListOptions(
      {} as any,
      {
        extraWhere: {
          isActive: true,
          [Op.or]: [{ name: 'a' }, { name: 'b' }],
        } as any,
      },
    );
    const where = opts.where as any;
    expect(where).toBeDefined();
    expect(where.isActive).toBe(true);
    expect(where[Op.or]).toEqual([{ name: 'a' }, { name: 'b' }]);
  });

  it('returns no where when baseWhere is genuinely empty and no search', () => {
    const opts = buildListOptions({} as any, {});
    expect(opts.where).toBeUndefined();
  });

  it('combines a symbol-keyed extraWhere with a search via Op.and', () => {
    const opts = buildListOptions(
      { search: 'foo' } as any,
      {
        searchFields: ['name'],
        extraWhere: {
          [Op.or]: [{ status: 'A' }, { status: 'B' }],
        } as any,
      },
    );
    const where = opts.where as any;
    expect(where).toBeDefined();
    // The compose path wraps in Op.and: [baseWhere, searchOr]
    expect(where[Op.and]).toBeDefined();
    expect(where[Op.and]).toHaveLength(2);
    expect(where[Op.and][0][Op.or]).toEqual([{ status: 'A' }, { status: 'B' }]);
  });

  it('search alone (no extraWhere) still works as before', () => {
    const opts = buildListOptions(
      { search: 'foo' } as any,
      { searchFields: ['name'] },
    );
    const where = opts.where as any;
    expect(where).toBeDefined();
    expect(where[Op.or]).toEqual([
      { name: { [Op.iLike]: '%foo%' } },
    ]);
  });
});
