/**
 * Canonical structured shape for a franchise agreement's legal body.
 *
 * The same shape is used in three places:
 *   1. Program agreement TEMPLATES (academic-catalog) — clause text with
 *      `{token}` placeholders for dynamic values.
 *   2. The fully-resolved SNAPSHOT frozen onto each issued agreement
 *      (contracting) — same shape, but every `{token}` already replaced.
 *   3. The Abacus frontend, which mirrors these interfaces in
 *      `lib/agreementContent.ts` for rendering/editing.
 *
 * Keep this in sync with the frontend `AgreementContent` definition.
 */

export interface AgreementPoint {
  id: string;
  /** Clause text. In a template this may contain `{token}` placeholders. */
  text: string;
  /** Marks a point that carries dynamic (resolved-at-issue) values. */
  dynamic?: boolean;
}

export interface AgreementSection {
  id: string;
  title: string;
  description?: string;
  points: AgreementPoint[];
  /** Display/sort order within the document. */
  order: number;
}

export interface AgreementContent {
  title: string;
  description: string;
  sections: AgreementSection[];
}

/** The two template kinds a program holds. */
export type AgreementTemplateKind = "INITIAL" | "RENEWAL";

export const AGREEMENT_TEMPLATE_KINDS: AgreementTemplateKind[] = [
  "INITIAL",
  "RENEWAL",
];
