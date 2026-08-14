import { StudentPhotoService } from '@students/application/services/student-photo.service';

const OLD_PATH = 'profile-photos/students/3-old.jpg';
const NEW_PATH = 'profile-photos/students/3-new.jpg';
const FILE = { buffer: Buffer.from([0xff, 0xd8, 0xff]) };
const ADMIN = { sub: 9, role: 'admin', adminRole: 'super' } as never;

function build(student: { photoPath: string | null } = { photoPath: OLD_PATH }) {
  const enrollment = {
    findByIdForFranchise: jest.fn().mockResolvedValue(student),
    findById: jest.fn().mockResolvedValue(student),
  };
  const repo = { updatePhotoPath: jest.fn().mockResolvedValue(undefined) };
  const photoStorage = {
    savePhoto: jest.fn().mockReturnValue({
      relativePath: NEW_PATH,
      absolutePath: `/abs/${NEW_PATH}`,
    }),
    deletePhoto: jest.fn(),
  };
  const service = new StudentPhotoService(
    enrollment as never,
    repo as never,
    photoStorage as never,
  );
  return { service, enrollment, repo, photoStorage };
}

describe('StudentPhotoService', () => {
  it('replace: updates the column, then deletes the OLD file only after the write', async () => {
    const { service, repo, photoStorage } = build();

    await expect(
      service.replaceForFranchise(3, 'FR1', FILE, 7),
    ).resolves.toEqual({ photoPath: NEW_PATH });

    expect(repo.updatePhotoPath).toHaveBeenCalledWith(3, NEW_PATH, 7);
    expect(photoStorage.deletePhoto).toHaveBeenCalledTimes(1);
    expect(photoStorage.deletePhoto).toHaveBeenCalledWith(OLD_PATH);
    // The unlink of the previous photo must not precede the DB write.
    expect(photoStorage.deletePhoto.mock.invocationCallOrder[0]).toBeGreaterThan(
      repo.updatePhotoPath.mock.invocationCallOrder[0],
    );
  });

  it('replace: rolls back the NEW file when the DB write fails', async () => {
    const { service, repo, photoStorage } = build();
    repo.updatePhotoPath.mockRejectedValue(new Error('db down'));

    await expect(
      service.replaceForFranchise(3, 'FR1', FILE, 7),
    ).rejects.toThrow('db down');

    expect(photoStorage.deletePhoto).toHaveBeenCalledTimes(1);
    expect(photoStorage.deletePhoto).toHaveBeenCalledWith(NEW_PATH);
  });

  it('replace: a scope failure writes nothing', async () => {
    const { service, enrollment, repo, photoStorage } = build();
    enrollment.findByIdForFranchise.mockRejectedValue(new Error('FORBIDDEN'));

    await expect(
      service.replaceForFranchise(3, 'FR9', FILE, 7),
    ).rejects.toThrow('FORBIDDEN');

    expect(photoStorage.savePhoto).not.toHaveBeenCalled();
    expect(repo.updatePhotoPath).not.toHaveBeenCalled();
  });

  it('remove: nulls the column and deletes the old file', async () => {
    const { service, repo, photoStorage } = build();

    await expect(service.removeForAdmin(3, ADMIN)).resolves.toEqual({
      photoPath: null,
    });

    expect(repo.updatePhotoPath).toHaveBeenCalledWith(3, null, 9);
    expect(photoStorage.deletePhoto).toHaveBeenCalledWith(OLD_PATH);
  });

  it('remove: is a clean no-op unlink when no photo was stored', async () => {
    const { service, repo, photoStorage } = build({ photoPath: null });

    await expect(service.removeForFranchise(3, 'FR1', 7)).resolves.toEqual({
      photoPath: null,
    });

    expect(repo.updatePhotoPath).toHaveBeenCalledWith(3, null, 7);
    expect(photoStorage.deletePhoto).toHaveBeenCalledWith(null);
  });

  it('admin flows scope through enrollment.findById', async () => {
    const { service, enrollment } = build();
    await service.replaceForAdmin(3, FILE, ADMIN);
    expect(enrollment.findById).toHaveBeenCalledWith(3, ADMIN);
  });
});
