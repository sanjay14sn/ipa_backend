/**
 * Per-user guided-tour completion state, stored as a JSONB column
 * (`toursCompleted`) on each of the three user tables (admin, franchisee,
 * course_instructor) and surfaced through each realm's /me endpoint.
 *
 * Shape: { "<tourKey>": { version, completedAt } } — default {}.
 * Re-completing a tour (e.g. after its content is versioned up) overwrites
 * that key's entry.
 */

export interface TourCompletionEntry {
  /** Version of the tour the user completed (bump to re-show a reworked tour). */
  version: number;
  /** ISO-8601 timestamp of when the user finished the tour. */
  completedAt: string;
}

export type ToursCompleted = Record<string, TourCompletionEntry>;
