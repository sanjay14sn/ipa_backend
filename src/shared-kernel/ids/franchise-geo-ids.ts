import { FranchiseType } from "@shared/enums/domain.enums";
import { uuidv7 } from "uuidv7";

export interface FranchiseGeoInput {
  type: FranchiseType;
  state: string;
  pincode?: string | null;
}

export interface FranchiseGeoTokens {
  typeToken: string;
  state2: string;
  pin3: string;
}

function typeToToken(type: FranchiseType): string {
  switch (type) {
    case FranchiseType.Area:
      return "ARE";
    case FranchiseType.Master:
      return "MST";
    case FranchiseType.School:
      return "SCH";
    case FranchiseType.Regular:
      return "REG";
    default:
      return "UNK";
  }
}

/** Uppercase A–Z / 0–9 only, for stable state token extraction. */
export function normalizeStateForGeo(state: string): string {
  return state.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function state2FromNormalized(normalized: string): string {
  const padded =
    normalized.length >= 2
      ? normalized.slice(0, 2)
      : `${normalized}X`.slice(0, 2).padEnd(2, "X");
  if (padded === "FR") return "FX";
  return padded;
}

export function pin3FromPincode(pincode: string | null | undefined): string {
  const digits = String(pincode ?? "").replace(/\D/g, "");
  if (digits.length >= 3) return digits.slice(-3);
  return digits.padStart(3, "0");
}

export function normalizeFranchiseGeo(
  input: FranchiseGeoInput,
): FranchiseGeoTokens {
  const normalizedState = normalizeStateForGeo(input.state ?? "");
  return {
    typeToken: typeToToken(input.type),
    state2: state2FromNormalized(normalizedState),
    pin3: pin3FromPincode(input.pincode),
  };
}

export function generateFranchiseId(geo: FranchiseGeoTokens): string {
  return `FR-${geo.typeToken}-${geo.state2}-${geo.pin3}-${uuidv7()}`;
}

export function generateStudentRollNo(geo: FranchiseGeoTokens): string {
  return `ST-${geo.typeToken}-${geo.state2}-${geo.pin3}-${uuidv7()}`;
}

export function generateCiInstructorCode(geo: FranchiseGeoTokens): string {
  return `CI-${geo.typeToken}-${geo.state2}-${geo.pin3}-${uuidv7()}`;
}
