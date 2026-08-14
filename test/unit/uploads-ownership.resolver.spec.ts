import {
  UploadsOwnershipResolver,
  toSafeRelPath,
} from '@infra/auth/uploads-ownership.resolver';
import { Student } from '@students/infrastructure/persistence/student.model';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
import { Franchisee } from '@partner-identity/infrastructure/persistence/franchisee.model';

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
      'profile-photos/students/1-ab12.jpg',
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

describe('UploadsOwnershipResolver profile photos', () => {
  const resolver = new UploadsOwnershipResolver();

  const franchisee = {
    realm: 'franchisee' as const,
    sub: 7,
    franchiseId: 'FR1',
  };
  const ci = {
    realm: 'ci' as const,
    sub: 40,
    franchiseId: 'FR1',
    instructorId: 5,
  };

  let studentFindOne: jest.SpyInstance;
  let ciFindOne: jest.SpyInstance;
  let franchiseeFindOne: jest.SpyInstance;

  beforeEach(() => {
    studentFindOne = jest
      .spyOn(Student, 'findOne')
      .mockResolvedValue(null as never);
    ciFindOne = jest
      .spyOn(CourseInstructor, 'findOne')
      .mockResolvedValue(null as never);
    franchiseeFindOne = jest
      .spyOn(Franchisee, 'findOne')
      .mockResolvedValue(null as never);
  });

  afterEach(() => jest.restoreAllMocks());

  it('denies an unknown entity segment without touching a model', async () => {
    await expect(
      resolver.canRead(franchisee, 'profile-photos/admins/1-x.jpg'),
    ).resolves.toBe(false);
    expect(studentFindOne).not.toHaveBeenCalled();
    expect(ciFindOne).not.toHaveBeenCalled();
    expect(franchiseeFindOne).not.toHaveBeenCalled();
  });

  describe('students/', () => {
    const path = 'profile-photos/students/3-abcd.jpg';

    it('admits the owning franchise', async () => {
      studentFindOne.mockResolvedValue({ id: 3 } as never);
      await expect(resolver.canRead(franchisee, path)).resolves.toBe(true);
      expect(studentFindOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { photoPath: path, franchiseId: 'FR1' },
        }),
      );
    });

    it('denies another franchise (no matching row)', async () => {
      await expect(resolver.canRead(franchisee, path)).resolves.toBe(false);
    });

    it('denies the CI realm without a lookup', async () => {
      await expect(resolver.canRead(ci, path)).resolves.toBe(false);
      expect(studentFindOne).not.toHaveBeenCalled();
    });

    it('denies a franchisee with no franchise scope', async () => {
      await expect(
        resolver.canRead({ realm: 'franchisee', sub: 7 }, path),
      ).resolves.toBe(false);
      expect(studentFindOne).not.toHaveBeenCalled();
    });
  });

  describe('course-instructors/', () => {
    const path = 'profile-photos/course-instructors/5-abcd.jpg';

    it('denies when no CI row matches the path', async () => {
      await expect(resolver.canRead(franchisee, path)).resolves.toBe(false);
    });

    it('admits a CI reading their own photo', async () => {
      ciFindOne.mockResolvedValue({ id: 5, franchiseId: 'FR9' } as never);
      await expect(resolver.canRead(ci, path)).resolves.toBe(true);
    });

    it("denies a CI reading another instructor's photo", async () => {
      ciFindOne.mockResolvedValue({ id: 6, franchiseId: 'FR9' } as never);
      await expect(resolver.canRead(ci, path)).resolves.toBe(false);
    });

    it('admits the handler franchise without a membership lookup', async () => {
      ciFindOne.mockResolvedValue({ id: 5, franchiseId: 'FR1' } as never);
      await expect(resolver.canRead(franchisee, path)).resolves.toBe(true);
      expect(ciFindOne).toHaveBeenCalledTimes(1);
    });

    it('admits an actively-attached franchise', async () => {
      ciFindOne
        .mockResolvedValueOnce({ id: 5, franchiseId: 'FR9' } as never)
        .mockResolvedValueOnce({ id: 5 } as never);
      await expect(resolver.canRead(franchisee, path)).resolves.toBe(true);
      // The second lookup is the membership probe via the CI association.
      expect(ciFindOne).toHaveBeenCalledTimes(2);
      expect(ciFindOne).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 5 },
          include: [
            expect.objectContaining({
              association: 'franchiseMemberships',
              required: true,
              where: { franchiseId: 'FR1', status: 'ACTIVE' },
            }),
          ],
        }),
      );
    });

    it('denies an unattached franchise', async () => {
      ciFindOne
        .mockResolvedValueOnce({ id: 5, franchiseId: 'FR9' } as never)
        .mockResolvedValueOnce(null as never);
      await expect(resolver.canRead(franchisee, path)).resolves.toBe(false);
    });
  });

  describe('franchisees/', () => {
    const path = 'profile-photos/franchisees/7-abcd.jpg';

    it('admits the franchisee reading their own photo', async () => {
      franchiseeFindOne.mockResolvedValue({ id: 7 } as never);
      await expect(resolver.canRead(franchisee, path)).resolves.toBe(true);
      expect(franchiseeFindOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 7, photoPath: path } }),
      );
    });

    it("denies another franchisee's photo (no matching row)", async () => {
      await expect(resolver.canRead(franchisee, path)).resolves.toBe(false);
    });

    it('denies the CI realm without a lookup', async () => {
      await expect(resolver.canRead(ci, path)).resolves.toBe(false);
      expect(franchiseeFindOne).not.toHaveBeenCalled();
    });
  });
});
