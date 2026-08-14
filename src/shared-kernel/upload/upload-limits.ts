import type { MulterOptions } from "@nestjs/platform-express/multer/interfaces/multer-options.interface";

/**
 * Multer defaults to memory storage with NO size limit, and the 1mb
 * body-parser cap in main.ts does not apply to multipart. Every upload route
 * therefore buffered an arbitrarily large body into heap before any handler
 * ran — the existing size checks (e.g. the SVG sanitizer's 256KB cap) only fire
 * after the whole thing is already resident.
 *
 * `files: 1` matters as much as `fileSize`: without it the cap is per-file, not
 * per-request.
 */

/** E-signatures: the sanitizer rejects anything over 256KB anyway. */
export const SIGNATURE_UPLOAD_LIMITS: MulterOptions = {
  limits: { fileSize: 256 * 1024, files: 1 },
};

/** Bulk-import CSVs and certificate template PDFs. */
export const DOCUMENT_UPLOAD_LIMITS: MulterOptions = {
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
};

/** Profile photos (student / CI / franchisee). */
export const PHOTO_UPLOAD_LIMITS: MulterOptions = {
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
};
