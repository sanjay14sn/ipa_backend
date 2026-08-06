import {
  UploadsOwnershipResolver,
  toSafeRelPath,
} from '@infra/auth/uploads-ownership.resolver';

describe('toSafeRelPath', () => {
  it.each([
    ['/certificates/progression-1-template-2.pdf', 'certificates/progression-1-template-2.pdf'],
    ['//agreement-pdfs/ag-1.pdf', 'agreement-pdfs/ag-1.pdf'],
    ['/delivery-challans/9-123.pdf', 'delivery-challans/9-123.pdf'],
  ])('normalises %s', (input, expected) => {
    expect(toSafeRelPath(input)).toBe(expected);
  });

  it.each([
    ['/../.env', 'parent traversal'],
    ['/certificates/../../secrets', 'nested traversal'],
    ['/certificates/./x.pdf', 'current-dir segment'],
    ['/certificates//x.pdf', 'empty segment'],
    ['/', 'root'],
    ['', 'empty'],
  ])('rejects %s (%s)', (input) => {
    expect(toSafeRelPath(input)).toBeNull();
  });

  it('rejects percent-encoded traversal', () => {
    expect(toSafeRelPath('/certificates/%2e%2e/%2e%2e/.env')).toBeNull();
  });

  it('rejects a NUL byte', () => {
    expect(toSafeRelPath('/certificates/x%00.pdf')).toBeNull();
  });

  it('rejects a backslash', () => {
    expect(toSafeRelPath('/certificates/..\\..\\.env')).toBeNull();
  });

  it('returns null on malformed percent-encoding rather than throwing', () => {
    expect(toSafeRelPath('/certificates/%')).toBeNull();
  });
});

describe('UploadsOwnershipResolver prefix gating', () => {
  const resolver = new UploadsOwnershipResolver();

  const admin = { realm: 'admin' as const, sub: 1 };
  const franchisee = {
    realm: 'franchisee' as const,
    sub: 7,
    franchiseId: 'FR1',
  };

  it('admits an admin to every known prefix', async () => {
    for (const p of [
      'certificates/a.pdf',
      'certificate-templates/t.pdf',
      'agreement-signatures/s.svg',
      'agreement-pdfs/a.pdf',
      'delivery-challans/d.pdf',
    ]) {
      await expect(resolver.canRead(admin, p)).resolves.toBe(true);
    }
  });

  it('denies an unknown prefix outright, for every realm', async () => {
    // Denying by default means a new artifact type cannot be mounted without an
    // ownership rule being written for it.
    await expect(resolver.canRead(admin, 'secrets/dump.sql')).resolves.toBe(false);
    await expect(resolver.canRead(franchisee, 'secrets/dump.sql')).resolves.toBe(
      false,
    );
  });

  it('denies a partner the certificate-template catalog', async () => {
    // Template artwork is program-global, and only the admin coordinate editor
    // reads it.
    await expect(
      resolver.canRead(franchisee, 'certificate-templates/template-1-9.pdf'),
    ).resolves.toBe(false);
  });

  it('denies a franchisee with no franchise scope on their token', async () => {
    await expect(
      resolver.canRead(
        { realm: 'franchisee', sub: 7 },
        'certificates/progression-1-template-1.pdf',
      ),
    ).resolves.toBe(false);
  });
});
