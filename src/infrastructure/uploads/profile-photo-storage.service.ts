import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import { resolveProjectRoot } from "../paths/project-root";

/** Second path segment under uploads/profile-photos/ — also what the uploads
 *  ownership resolver dispatches on, so the two must stay in sync. */
export type ProfilePhotoEntity = "students" | "course-instructors" | "franchisees";

export interface UploadedPhoto {
  buffer?: Buffer;
  originalname?: string;
  mimetype?: string;
}

const PROFILE_PHOTOS_SUBDIR = "profile-photos";
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * Sniffed from leading bytes — the client's mimetype and filename are never
 * trusted (a renamed .html would otherwise land on a served mount). The
 * allowlist is raster-only on purpose: SVG is scriptable and has no place
 * under a browser-reachable path.
 */
function detectImageType(buf: Buffer): { ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg" };
  }
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a) {
    return { ext: "png" };
  }
  if (
    buf.length >= 12 &&
    buf.toString("latin1", 0, 4) === "RIFF" &&
    buf.toString("latin1", 8, 12) === "WEBP"
  ) {
    return { ext: "webp" };
  }
  return null;
}

/**
 * Validates and persists profile photos under uploads/profile-photos/<entity>/.
 *
 * The stored value is always the uploads-relative path — the convention the
 * uploads ownership resolver depends on. Filenames carry a crypto-random
 * suffix because uploads/ is a served mount: paths must not be guessable
 * from the entity id alone.
 */
@Injectable()
export class ProfilePhotoStorageService {
  private readonly logger = new Logger(ProfilePhotoStorageService.name);

  savePhoto(
    file: UploadedPhoto,
    entity: ProfilePhotoEntity,
    entityId: number,
  ): { relativePath: string; absolutePath: string } {
    if (!file?.buffer?.length) {
      throw new BadRequestException("photo file is required");
    }
    if (file.buffer.length > MAX_PHOTO_BYTES) {
      throw new BadRequestException("Photo must be 5MB or smaller.");
    }
    const type = detectImageType(file.buffer);
    if (!type) {
      throw new BadRequestException(
        "Photo must be a JPEG, PNG, or WebP image.",
      );
    }

    const dir = path.join(this.uploadsRoot(), PROFILE_PHOTOS_SUBDIR, entity);
    fs.mkdirSync(dir, { recursive: true });
    const fileName = `${entityId}-${crypto.randomBytes(16).toString("hex")}.${type.ext}`;
    const absolutePath = path.join(dir, fileName);
    fs.writeFileSync(absolutePath, file.buffer);
    return {
      relativePath: `${PROFILE_PHOTOS_SUBDIR}/${entity}/${fileName}`,
      absolutePath,
    };
  }

  /**
   * Best-effort removal of a previously stored photo. Idempotent (a missing
   * file is not an error) and deliberately non-throwing beyond validation:
   * by the time this runs the DB is already consistent, so a failed unlink
   * only orphans opaque bytes.
   */
  deletePhoto(relativePath: string | null | undefined): void {
    if (!relativePath) return;
    const rel = String(relativePath);
    if (rel.includes("\0") || rel.includes("\\")) return;
    const segments = rel.split("/");
    if (segments[0] !== PROFILE_PHOTOS_SUBDIR) return;
    if (segments.some((s) => s === "" || s === "." || s === "..")) return;

    // Ownership is resolved BY path elsewhere; here containment is asserted so
    // a corrupted column value can never unlink outside the uploads root.
    const root = this.uploadsRoot();
    const absolute = path.resolve(root, rel);
    if (absolute !== root && !absolute.startsWith(root + path.sep)) return;

    try {
      fs.unlinkSync(absolute);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        this.logger.warn(`Orphaned photo blob ${rel}: ${String(err)}`);
      }
    }
  }

  private uploadsRoot(): string {
    return path.join(resolveProjectRoot(), "uploads");
  }
}
