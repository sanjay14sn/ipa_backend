import { DatabaseError } from '@sequelize/core';
import { StudentDeletionService } from '../../src/modules/students/application/services/student-deletion.service';

// Super-admin hard delete: certs → progressions → student inside one
// transaction; photo blob dropped only after commit; RESTRICT violations
// (both PG wire shapes) surface as a friendly conflict.
describe('StudentDeletionService', () => {
  beforeEach(() => jest.clearAllMocks());

  function makeService(overrides: { student?: unknown } = {}) {
    const students = {
      findById: jest
        .fn()
        .mockResolvedValue(
          'student' in overrides
            ? overrides.student
            : { id: 7, name: 'Asha', photoPath: 'profile-photos/students/7-a.png' },
        ),
      destroy: jest.fn().mockResolvedValue(1),
    };
    const progressions = { deleteAllForStudent: jest.fn().mockResolvedValue(2) };
    const certificates = { deleteAllForStudent: jest.fn().mockResolvedValue(1) };
    const txn = { id: 'TXN' };
    const transactions = { run: jest.fn(async (fn: any) => fn(txn)) };
    const photoStorage = { deletePhoto: jest.fn() };
    const service = new StudentDeletionService(
      students as any,
      progressions as any,
      certificates as any,
      transactions as any,
      photoStorage as any,
    );
    return { service, students, progressions, certificates, photoStorage, txn };
  }

  it('deletes certificates, progressions and the student in one transaction, then the photo blob', async () => {
    const { service, students, progressions, certificates, photoStorage, txn } =
      makeService();
    const out = await service.deleteStudent(7);
    expect(certificates.deleteAllForStudent).toHaveBeenCalledWith(7, txn);
    expect(progressions.deleteAllForStudent).toHaveBeenCalledWith(7, txn);
    expect(students.destroy).toHaveBeenCalledWith(
      { id: 7 },
      { transaction: txn },
    );
    expect(photoStorage.deletePhoto).toHaveBeenCalledWith(
      'profile-photos/students/7-a.png',
    );
    expect(out).toEqual({ message: 'Student deleted' });
  });

  it('404s on an unknown student and touches nothing', async () => {
    const { service, students, photoStorage } = makeService({ student: null });
    await expect(service.deleteStudent(99)).rejects.toThrow(/not found/i);
    expect(students.destroy).not.toHaveBeenCalled();
    expect(photoStorage.deletePhoto).not.toHaveBeenCalled();
  });

  it('maps a RESTRICT violation (PG 18 SQLSTATE 23001) to a friendly conflict and keeps the photo', async () => {
    const { service, students, photoStorage } = makeService();
    const pgErr = Object.assign(new Error('restrict violation'), {
      code: '23001',
    });
    students.destroy.mockRejectedValue(new DatabaseError(pgErr as any));
    await expect(service.deleteStudent(7)).rejects.toThrow(
      /still referenced by other records/,
    );
    expect(photoStorage.deletePhoto).not.toHaveBeenCalled();
  });

  it('rethrows unrelated database errors untouched', async () => {
    const { service, students } = makeService();
    const pgErr = Object.assign(new Error('numeric field overflow'), {
      code: '22003',
    });
    students.destroy.mockRejectedValue(new DatabaseError(pgErr as any));
    await expect(service.deleteStudent(7)).rejects.toThrow(
      /numeric field overflow/,
    );
  });
});
