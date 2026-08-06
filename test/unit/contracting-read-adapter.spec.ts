import { ContractingReadAdapter } from '@contracting/infrastructure/adapters/contracting-read.adapter';
import {
  isCiAgreementCurrentlyValid,
  mapCiAgreementStatusToOperational,
} from '@contracting/index-contracts';
import { AgreementStatus } from '@shared/enums/domain.enums';
import { AgreementMapper } from '@contracting/infrastructure/mappers/agreement.mapper';

// These assert WHICH repository method each read uses and how many times it
// fetches — not the wire mapping, which has its own coverage and needs a fully
// populated terms object.
beforeEach(() => {
  jest
    .spyOn(AgreementMapper, 'toPlain')
    .mockReturnValue({ id: 7 } as never);
});
afterEach(() => jest.restoreAllMocks());

/**
 * ContractingReadAdapter replaces ContractingReadFacade as the cross-context
 * read surface. The facade delegated most of these to AgreementsService, which
 * is exactly why it could not live in a leaf module — so the bodies moved.
 *
 * These pin the behaviours that a move could silently change: which repository
 * method each read uses, the not-found asymmetry (throw vs null), and the
 * payment guards' single-fetch rewrite.
 */
function makeAdapter(repo: Record<string, jest.Mock>) {
  return new ContractingReadAdapter(repo as never);
}

const PROPS = {
  id: 7,
  franchiseId: 'FR1',
  programId: 3,
  signatories: [],
  terms: {},
  status: 'ACTIVE',
} as never;

describe('ContractingReadAdapter', () => {
  it('resolves the current CI agreement via findLatestByInstructor', async () => {
    // NOT findCurrentByInstructor — the two disagree on what "current" means,
    // and the facade used the former. tsc caught this during the move.
    const repo = {
      findLatestByInstructor: jest.fn().mockResolvedValue(PROPS),
      findCurrentByInstructor: jest.fn(),
    };
    const adapter = makeAdapter(repo);

    await adapter.getCurrentCiAgreementForInstructor(42);

    expect(repo.findLatestByInstructor).toHaveBeenCalledWith(42);
    expect(repo.findCurrentByInstructor).not.toHaveBeenCalled();
  });

  it('throws on a missing agreement for getAgreementById', async () => {
    const adapter = makeAdapter({
      findEntityById: jest.fn().mockResolvedValue(null),
    });
    await expect(adapter.getAgreementById(1)).rejects.toThrow();
  });

  it('returns null — not a throw — for getAgreementForPayment', async () => {
    // The asymmetry is load-bearing: receivable-plan.service types itself off
    // getAgreementById's non-null return.
    const adapter = makeAdapter({
      findEntityByIdForFranchisee: jest.fn().mockResolvedValue(null),
    });
    await expect(adapter.getAgreementForPayment(1, 2)).resolves.toBeNull();
  });

  describe('payment guards', () => {
    it('asserts on the aggregate and fetches once', async () => {
      const assertSignedForPayment = jest.fn();
      const entity = {
        assertSignedForPayment,
        assertSignedForReceivableItemPayment: jest.fn(),
        toProps: () => PROPS,
      };
      const repo = {
        findEntityByIdForFranchisee: jest.fn().mockResolvedValue(entity),
      };
      const adapter = makeAdapter(repo);

      await adapter.requireSignedAgreementForPayment(7, 5);

      expect(assertSignedForPayment).toHaveBeenCalledTimes(1);
      // The facade fetched the same row twice — once for the record, once for
      // the entity to assert on.
      expect(repo.findEntityByIdForFranchisee).toHaveBeenCalledTimes(1);
    });

    it('rejects a missing agreement before asserting', async () => {
      const adapter = makeAdapter({
        findEntityByIdForFranchisee: jest.fn().mockResolvedValue(null),
      });
      await expect(
        adapter.requireSignedAgreementForPayment(7, 5),
      ).rejects.toThrow(/not found/i);
    });

    it('propagates the aggregate invariant failure', async () => {
      const entity = {
        assertSignedForPayment: jest.fn(() => {
          throw new Error('not signed');
        }),
        toProps: () => PROPS,
      };
      const adapter = makeAdapter({
        findEntityByIdForFranchisee: jest.fn().mockResolvedValue(entity),
      });
      await expect(
        adapter.requireSignedAgreementForPayment(7, 5),
      ).rejects.toThrow('not signed');
    });
  });
});

describe('contracting pure helpers', () => {
  it('maps CI status to operational standing', () => {
    expect(mapCiAgreementStatusToOperational(AgreementStatus.Active)).toBe('valid');
    expect(mapCiAgreementStatusToOperational(AgreementStatus.Expired)).toBe('expired');
    expect(mapCiAgreementStatusToOperational(AgreementStatus.Suspended)).toBe('void');
    expect(mapCiAgreementStatusToOperational(null)).toBe('void');
  });

  it('requires ACTIVE plus an unexpired date', () => {
    const future = new Date('2030-01-01');
    const past = new Date('2020-01-01');
    expect(isCiAgreementCurrentlyValid(null)).toBe(false);
    expect(
      isCiAgreementCurrentlyValid({ status: AgreementStatus.Expired, expiresAt: future }),
    ).toBe(false);
    expect(
      isCiAgreementCurrentlyValid({ status: AgreementStatus.Active, expiresAt: null }),
    ).toBe(false);
    expect(
      isCiAgreementCurrentlyValid({ status: AgreementStatus.Active, expiresAt: past }),
    ).toBe(false);
    expect(
      isCiAgreementCurrentlyValid({ status: AgreementStatus.Active, expiresAt: future }),
    ).toBe(true);
  });

  it('treats the expiry boundary as inclusive', () => {
    // Deliberately pinned: the repository's SQL equivalent uses `expiresAt > now`
    // while this uses `asOf <= expiresAt`. The discrepancy predates the port and
    // is preserved here rather than silently changed.
    const at = new Date('2030-06-01T00:00:00.000Z');
    expect(
      isCiAgreementCurrentlyValid({ status: AgreementStatus.Active, expiresAt: at }, at),
    ).toBe(true);
  });
});
