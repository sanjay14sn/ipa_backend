/**
 * Typed commercial terms stored as the `agreements.terms` jsonb column —
 * discriminated by the row's `kind`. Terms are a snapshot frozen at
 * approval/issuance; receivable plans, order pricing and Schedule-B all
 * derive from them. Pure types + guards: no NestJS/ORM imports.
 */

import { AgreementKind } from "@shared/enums/domain.enums";

export interface FranchiseTermsGst {
  /** true = the fee amount is GST-inclusive (no 18% added on top) */
  franchiseFee: boolean;
  royalty: boolean;
  materialCost: boolean;
}

/** Terms for kind=FRANCHISE and kind=PROGRAM agreements. */
export interface FranchiseTerms {
  version: 1;
  franchiseFee: number;
  monthlyFee: number;
  materialCost: number;
  kitCost: number;
  royalty: number;
  ciShare: number;
  franchiseShare: number;
  installment: boolean;
  /** required (>=1) when installment=true — receivable plans derive from it */
  installmentMonths?: number | null;
  downPayment?: number | null;
  gst: FranchiseTermsGst;
}

/** One row of a CI agreement's training-fee plan (snapshotted level range). */
export interface CiTrainingPlanRow {
  order: number;
  label: string;
  levelFrom: number;
  levelTo: number;
  fee: number;
  trainingLevelIds: {
    id: number;
    name: string;
    code: string;
    displayOrder: number;
  }[];
}

/** Terms for kind=CI agreements. */
export interface CiTerms {
  version: 1;
  ciShare: number | null;
  trainingPlan?: CiTrainingPlanRow[];
}

export type AgreementTerms = FranchiseTerms | CiTerms;

export function isFranchiseTerms(
  kind: AgreementKind,
  terms: AgreementTerms,
): terms is FranchiseTerms {
  return kind !== AgreementKind.CI;
}

export function isCiTerms(
  kind: AgreementKind,
  terms: AgreementTerms,
): terms is CiTerms {
  return kind === AgreementKind.CI;
}

const asNumber = (v: unknown, fallback = 0): number => {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return Number.isFinite(n) ? n : fallback;
};

/** Normalize a loosely-typed jsonb blob into FranchiseTerms (row -> domain). */
export function parseFranchiseTerms(raw: Record<string, unknown>): FranchiseTerms {
  const gst = (raw.gst ?? {}) as Record<string, unknown>;
  return {
    version: 1,
    franchiseFee: asNumber(raw.franchiseFee),
    monthlyFee: asNumber(raw.monthlyFee),
    materialCost: asNumber(raw.materialCost),
    kitCost: asNumber(raw.kitCost),
    royalty: asNumber(raw.royalty),
    ciShare: asNumber(raw.ciShare),
    franchiseShare: asNumber(raw.franchiseShare),
    installment: raw.installment === true,
    installmentMonths:
      raw.installmentMonths == null ? null : asNumber(raw.installmentMonths),
    downPayment: raw.downPayment == null ? null : asNumber(raw.downPayment),
    gst: {
      franchiseFee: gst.franchiseFee === true,
      royalty: gst.royalty === true,
      materialCost: gst.materialCost === true,
    },
  };
}

/** Normalize a loosely-typed jsonb blob into CiTerms (row -> domain). */
export function parseCiTerms(raw: Record<string, unknown>): CiTerms {
  const plan = Array.isArray(raw.trainingPlan)
    ? (raw.trainingPlan as Record<string, unknown>[]).map((r, i) => ({
        order: asNumber(r.order, i + 1),
        label: typeof r.label === "string" && r.label ? r.label : `Receivable ${i + 1}`,
        levelFrom: asNumber(r.levelFrom),
        levelTo: asNumber(r.levelTo),
        fee: asNumber(r.fee),
        trainingLevelIds: Array.isArray(r.trainingLevelIds)
          ? (r.trainingLevelIds as CiTrainingPlanRow["trainingLevelIds"])
          : [],
      }))
    : undefined;
  return {
    version: 1,
    ciShare: raw.ciShare == null ? null : asNumber(raw.ciShare),
    ...(plan ? { trainingPlan: plan } : {}),
  };
}

export function parseAgreementTerms(
  kind: AgreementKind,
  raw: Record<string, unknown> | null | undefined,
): AgreementTerms {
  const blob = raw ?? {};
  return kind === AgreementKind.CI
    ? parseCiTerms(blob)
    : parseFranchiseTerms(blob);
}
