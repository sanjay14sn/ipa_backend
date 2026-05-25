import { Injectable } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { ErrorException } from "@shared/errors/error-exception";
import { JSDOM } from "jsdom";
import createDOMPurify from "dompurify";

const MAX_SIGNATURE_BYTES = 256 * 1024;
const ALLOWED_SVG_MIMES = new Set([
  "image/svg+xml",
  "image/svg",
  "application/svg+xml",
]);
const SIGNATURES_SUBDIR = "agreement-signatures";

const FORBIDDEN_TAGS = ["script", "foreignObject", "iframe", "object", "embed"];
const FORBIDDEN_ATTRS = ["href", "xlink:href"];

/**
 * Extra SVG text attributes we need preserved on `<text>` elements for the
 * typed-signature flow. The default DOMPurify SVG profile is conservative
 * and strips these — without them, typed signatures lose their vertical
 * centering (`dominant-baseline`, `dy`) and width clamp (`textLength`,
 * `lengthAdjust`) and overflow the viewBox.
 */
const ADDITIONAL_ALLOWED_ATTRS = [
  "textLength",
  "lengthAdjust",
  "dy",
  "dx",
  "dominant-baseline",
  "alignment-baseline",
];

export interface UploadedSignatureBuffer {
  buffer?: Buffer;
  originalname?: string;
  mimetype?: string;
}

export interface SanitizedSignature {
  relativePath: string;
  absolutePath: string;
  sanitizedSvg: string;
}

@Injectable()
export class SignatureSanitizerService {
  private readonly purify: ReturnType<typeof createDOMPurify>;

  constructor() {
    const window = new JSDOM("").window;
    this.purify = createDOMPurify(
      window as unknown as Parameters<typeof createDOMPurify>[0],
    );
  }

  /**
   * Validate, sanitize, and persist an SVG e-signature.
   *
   * Rejects non-SVG payloads, payloads over 256KB, and SVG content that
   * contains scriptable nodes (<script>, on* handlers, <foreignObject>) or
   * external references (`href` / `xlink:href` to http(s) URLs).
   */
  saveSignature(
    file: UploadedSignatureBuffer,
    namePrefix: string,
  ): SanitizedSignature {
    if (!file?.buffer?.length) {
      throw new ErrorException("BAD_REQUEST", "signature file is required");
    }
    if (file.buffer.length > MAX_SIGNATURE_BYTES) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Signature must be 256KB or smaller.",
      );
    }
    const mime = (file.mimetype || "").toLowerCase();
    if (!ALLOWED_SVG_MIMES.has(mime)) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Signature must be an SVG (image/svg+xml).",
      );
    }
    const rawSvg = file.buffer.toString("utf-8");
    const sanitizedSvg = this.sanitize(rawSvg);

    const dir = path.join(resolveProjectRoot(), "uploads", SIGNATURES_SUBDIR);
    fs.mkdirSync(dir, { recursive: true });
    const safePrefix = namePrefix.replace(/[^A-Za-z0-9_-]+/g, "-");
    const fileName = `${safePrefix}-${Date.now()}.svg`;
    const absolutePath = path.join(dir, fileName);
    fs.writeFileSync(absolutePath, sanitizedSvg, "utf-8");
    return {
      relativePath: `${SIGNATURES_SUBDIR}/${fileName}`,
      absolutePath,
      sanitizedSvg,
    };
  }

  private sanitize(rawSvg: string): string {
    const cleaned = this.purify.sanitize(rawSvg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: FORBIDDEN_TAGS,
      FORBID_ATTR: FORBIDDEN_ATTRS,
      ADD_ATTR: ADDITIONAL_ALLOWED_ATTRS,
      KEEP_CONTENT: false,
    });
    if (!cleaned || !cleaned.trim().toLowerCase().startsWith("<svg")) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Signature could not be parsed as a valid SVG.",
      );
    }
    return cleaned;
  }
}
