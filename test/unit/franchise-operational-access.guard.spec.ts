import {
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FranchiseOperationalAccessGuard } from '@infra/auth/franchise-operational-access.guard';
import { AgreementStatus } from '@shared/enums/domain.enums';

function makeContext(user: unknown) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as any;
}

const franchiseeUser = {
  role: 'franchisee',
  franchiseId: 'FR-1',
  sub: 42,
};

function makeGuard(agreement: { status: string } | null) {
  const facade = {
    getMainAgreementForFranchise: jest.fn().mockResolvedValue(agreement),
  };
  const moduleRef = { get: jest.fn().mockReturnValue(facade) };
  const guard = new FranchiseOperationalAccessGuard(moduleRef as any);
  return { guard, facade, moduleRef };
}

describe('FranchiseOperationalAccessGuard (fail-closed)', () => {
  it.each([[AgreementStatus.Active], [AgreementStatus.Suspended]])(
    'allows when the main agreement is %s',
    async (status) => {
      const { guard } = makeGuard({ status });
      await expect(
        guard.canActivate(makeContext(franchiseeUser)),
      ).resolves.toBe(true);
    },
  );

  it('denies with 403 when the agreement is Expired', async () => {
    const { guard } = makeGuard({ status: AgreementStatus.Expired });
    await expect(
      guard.canActivate(makeContext(franchiseeUser)),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      guard.canActivate(makeContext(franchiseeUser)),
    ).rejects.toThrow(/expired/i);
  });

  it('denies with 403 when no agreement row exists', async () => {
    const { guard } = makeGuard(null);
    await expect(
      guard.canActivate(makeContext(franchiseeUser)),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      guard.canActivate(makeContext(franchiseeUser)),
    ).rejects.toThrow(/no franchise agreement on file/i);
  });

  it('default-denies an unknown agreement status', async () => {
    const { guard } = makeGuard({ status: 'SomeFutureStatus' });
    await expect(
      guard.canActivate(makeContext(franchiseeUser)),
    ).rejects.toThrow(ForbiddenException);
  });

  it('still denies Draft/Approved (sign-and-pay) and Void', async () => {
    for (const status of [
      AgreementStatus.Draft,
      AgreementStatus.Approved,
      AgreementStatus.Void,
    ]) {
      const { guard } = makeGuard({ status });
      await expect(
        guard.canActivate(makeContext(franchiseeUser)),
      ).rejects.toThrow(ForbiddenException);
    }
  });

  it('throws 503 when the facade cannot be resolved, and retries (not caches) on the next request', async () => {
    const facade = {
      getMainAgreementForFranchise: jest
        .fn()
        .mockResolvedValue({ status: AgreementStatus.Active }),
    };
    const moduleRef = {
      get: jest
        .fn()
        .mockImplementationOnce(() => {
          throw new Error('module not ready');
        })
        .mockReturnValue(facade),
    };
    const guard = new FranchiseOperationalAccessGuard(moduleRef as any);

    await expect(
      guard.canActivate(makeContext(franchiseeUser)),
    ).rejects.toThrow(ServiceUnavailableException);

    // Second request: resolve retried and succeeds — failure was not cached.
    await expect(guard.canActivate(makeContext(franchiseeUser))).resolves.toBe(
      true,
    );
    expect(moduleRef.get).toHaveBeenCalledTimes(2);

    // Third request: successful resolve IS cached.
    await expect(guard.canActivate(makeContext(franchiseeUser))).resolves.toBe(
      true,
    );
    expect(moduleRef.get).toHaveBeenCalledTimes(2);
  });

  it('passes through non-franchisee requests untouched', async () => {
    const { guard, facade } = makeGuard(null);
    await expect(guard.canActivate(makeContext(undefined))).resolves.toBe(true);
    await expect(
      guard.canActivate(makeContext({ role: 'admin', sub: 1 })),
    ).resolves.toBe(true);
    expect(facade.getMainAgreementForFranchise).not.toHaveBeenCalled();
  });
});
