/**
 * CI training-fee plan validation — contiguity, full level coverage, fee >= 0 —
 * with catalog level snapshots baked into each row. Lifted from the ci-training
 * service at unification (contracting owns CI agreement terms; the plan is a
 * term). Pure domain logic: caller supplies the program's training levels.
 */

import { InvalidAgreementTermsError } from "../../contracting.errors";
import { CiTrainingPlanRow } from "../value-objects/agreement-terms";

export interface CiTrainingPlanInput {
  order?: number;
  label?: string | null;
  levelFrom: number;
  levelTo: number;
  fee: number;
}

export interface ProgramTrainingLevel {
  id: number;
  name: string;
  code: string;
  displayOrder: number;
}

/**
 * Validates and normalizes a training-fee plan against the program's training
 * levels. Rules: at least one row; ranges sorted by levelFrom must start at the
 * program's first level, be contiguous, and cover through the last level; every
 * fee >= 0. Returns rows with order (1..n), trimmed labels and level snapshots.
 */
export function validateCiTrainingPlan(
  inputs: CiTrainingPlanInput[],
  programLevels: ProgramTrainingLevel[],
): CiTrainingPlanRow[] {
  if (!inputs.length) {
    throw new InvalidAgreementTermsError("At least one training-fee row is required");
  }
  if (!programLevels.length) {
    throw new InvalidAgreementTermsError("This program has no CI training levels");
  }

  const sorted = [...programLevels].sort((a, b) =>
    a.displayOrder === b.displayOrder ? a.id - b.id : a.displayOrder - b.displayOrder,
  );
  const minOrder = sorted[0].displayOrder;
  const maxOrder = sorted[sorted.length - 1].displayOrder;
  const levelsByDisplayOrder = new Map(sorted.map((l) => [l.displayOrder, l]));

  const sortedInputs = [...inputs].sort(
    (a, b) => Number(a.levelFrom) - Number(b.levelFrom),
  );
  let expectedNext = minOrder;
  const normalized: CiTrainingPlanRow[] = [];

  for (let i = 0; i < sortedInputs.length; i++) {
    const row = sortedInputs[i];
    const levelFrom = Number(row.levelFrom);
    const levelTo = Number(row.levelTo);
    const fee = Number(row.fee);

    if (!Number.isFinite(fee) || fee < 0) {
      throw new InvalidAgreementTermsError("Each training-fee amount must be >= 0");
    }
    if (!Number.isInteger(levelFrom) || levelFrom < minOrder) {
      throw new InvalidAgreementTermsError(`levelFrom must be >= ${minOrder}`);
    }
    if (!Number.isInteger(levelTo) || levelTo > maxOrder) {
      throw new InvalidAgreementTermsError(`levelTo must be <= ${maxOrder}`);
    }
    if (levelFrom > levelTo) {
      throw new InvalidAgreementTermsError("levelFrom must be <= levelTo");
    }
    if (levelFrom !== expectedNext) {
      throw new InvalidAgreementTermsError(
        `Training-fee ranges must be contiguous. Expected range to start at ${expectedNext}`,
      );
    }

    const rangeLevels: CiTrainingPlanRow["trainingLevelIds"] = [];
    for (let d = levelFrom; d <= levelTo; d++) {
      const level = levelsByDisplayOrder.get(d);
      if (!level) {
        throw new InvalidAgreementTermsError(`No training level at display order ${d}`);
      }
      rangeLevels.push({
        id: level.id,
        name: level.name,
        code: level.code,
        displayOrder: level.displayOrder,
      });
    }

    normalized.push({
      order: i + 1,
      label: row.label?.trim() || `Receivable ${i + 1}`,
      levelFrom,
      levelTo,
      fee,
      trainingLevelIds: rangeLevels,
    });
    expectedNext = levelTo + 1;
  }

  if (expectedNext !== maxOrder + 1) {
    throw new InvalidAgreementTermsError(
      `Training-fee plan must cover all program levels up to display order ${maxOrder}`,
    );
  }

  return normalized;
}
