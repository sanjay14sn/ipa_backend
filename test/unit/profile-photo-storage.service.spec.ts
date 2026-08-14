jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
  unlinkSync: jest.fn(),
}));

import * as fs from 'fs';
import * as path from 'path';
import { ProfilePhotoStorageService } from '@infra/uploads/profile-photo-storage.service';
import { resolveProjectRoot } from '@infra/paths/project-root';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
]);

describe('ProfilePhotoStorageService', () => {
  const service = new ProfilePhotoStorageService();
  const writeSpy = fs.writeFileSync as jest.Mock;
  const unlinkSpy = fs.unlinkSync as jest.Mock;

  beforeEach(() => {
    writeSpy.mockReset();
    unlinkSpy.mockReset();
    (fs.mkdirSync as jest.Mock).mockReset();
  });

  describe('savePhoto', () => {
    it.each([
      ['JPEG', JPEG, 'jpg'],
      ['PNG', PNG, 'png'],
      ['WebP', WEBP, 'webp'],
    ])('accepts %s and derives the extension from magic bytes', (_, buffer, ext) => {
      const saved = service.savePhoto({ buffer, mimetype: 'text/html' }, 'students', 12);
      expect(saved.relativePath).toMatch(
        new RegExp(String.raw`^profile-photos/students/12-[0-9a-f]{32}\.${ext}$`),
      );
      expect(writeSpy).toHaveBeenCalledWith(saved.absolutePath, buffer);
      expect(saved.absolutePath).toBe(
        path.join(resolveProjectRoot(), 'uploads', saved.relativePath),
      );
    });

    it('names files after the entity segment it was given', () => {
      const saved = service.savePhoto({ buffer: JPEG }, 'franchisees', 7);
      expect(saved.relativePath).toMatch(/^profile-photos\/franchisees\/7-/);
    });

    it('rejects a missing file', () => {
      expect(() => service.savePhoto({}, 'students', 1)).toThrow(
        'photo file is required',
      );
    });

    it('rejects an empty buffer', () => {
      expect(() =>
        service.savePhoto({ buffer: Buffer.alloc(0) }, 'students', 1),
      ).toThrow('photo file is required');
    });

    it('rejects a payload over 5MB before sniffing', () => {
      const big = Buffer.alloc(5 * 1024 * 1024 + 1);
      JPEG.copy(big);
      expect(() => service.savePhoto({ buffer: big }, 'students', 1)).toThrow(
        'Photo must be 5MB or smaller.',
      );
      expect(writeSpy).not.toHaveBeenCalled();
    });

    it.each([
      ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
      ['PDF', Buffer.from('%PDF-1.4 ...')],
      ['HTML renamed to .jpg', Buffer.from('<html><script>x</script></html>')],
    ])('rejects %s regardless of the claimed mimetype', (_, buffer) => {
      expect(() =>
        service.savePhoto(
          { buffer, mimetype: 'image/jpeg', originalname: 'x.jpg' },
          'students',
          1,
        ),
      ).toThrow('Photo must be a JPEG, PNG, or WebP image.');
      expect(writeSpy).not.toHaveBeenCalled();
    });

    it('never derives the stored name from the client filename', () => {
      const saved = service.savePhoto(
        { buffer: JPEG, originalname: '../../evil.sh' },
        'students',
        3,
      );
      expect(saved.relativePath).not.toContain('evil');
      expect(saved.relativePath).toMatch(
        /^profile-photos\/students\/3-[0-9a-f]{32}\.jpg$/,
      );
    });
  });

  describe('deletePhoto', () => {
    it('unlinks a valid stored path inside the uploads root', () => {
      const rel = 'profile-photos/students/3-abc.jpg';
      service.deletePhoto(rel);
      expect(unlinkSpy).toHaveBeenCalledWith(
        path.join(resolveProjectRoot(), 'uploads', rel),
      );
    });

    it.each([
      [null],
      [undefined],
      [''],
    ])('no-ops on %s', (value) => {
      service.deletePhoto(value as never);
      expect(unlinkSpy).not.toHaveBeenCalled();
    });

    it.each([
      ['a foreign prefix', 'agreement-signatures/x.svg'],
      ['parent traversal', 'profile-photos/../.env'],
      ['a current-dir segment', 'profile-photos/./x.jpg'],
      ['an empty segment', 'profile-photos//x.jpg'],
      ['a NUL byte', 'profile-photos/students/x\0.jpg'],
      ['a backslash', 'profile-photos\\students\\x.jpg'],
    ])('refuses to unlink through %s', (_, value) => {
      service.deletePhoto(value);
      expect(unlinkSpy).not.toHaveBeenCalled();
    });

    it('swallows ENOENT (idempotent delete)', () => {
      unlinkSpy.mockImplementation(() => {
        const err = new Error('gone') as NodeJS.ErrnoException;
        err.code = 'ENOENT';
        throw err;
      });
      expect(() =>
        service.deletePhoto('profile-photos/students/3-abc.jpg'),
      ).not.toThrow();
    });

    it('swallows (but survives) other unlink failures', () => {
      unlinkSpy.mockImplementation(() => {
        const err = new Error('busy') as NodeJS.ErrnoException;
        err.code = 'EBUSY';
        throw err;
      });
      expect(() =>
        service.deletePhoto('profile-photos/students/3-abc.jpg'),
      ).not.toThrow();
    });
  });
});
