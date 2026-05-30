export const BRAND = "IPA";

/**
 * Left-zero-pads `n` to `width` digits.
 * If `n` already meets or exceeds `width`, the full number is returned (no truncation).
 */
export function pad(n: number, width: number): string {
  const s = n.toString();
  if (s.length >= width) return s;
  return s.padStart(width, "0");
}

export interface FranchiseCodeArgs {
  stateCode: string;
  districtCode: string;
  districtRoll: number;
  franchiseRoll: number;
}

/**
 * Returns `IPA/{stateCode}/{districtCode}/{pad(districtRoll,3)}/{pad(franchiseRoll,3)}`
 * e.g. buildFranchiseCode({stateCode:"TN", districtCode:"CHE", districtRoll:1, franchiseRoll:1})
 *   → "IPA/TN/CHE/001/001"
 */
export function buildFranchiseCode(args: FranchiseCodeArgs): string {
  return `${BRAND}/${args.stateCode}/${args.districtCode}/${pad(args.districtRoll, 3)}/${pad(args.franchiseRoll, 3)}`;
}

export interface StudentCodeArgs {
  programCode: string;
  /** Already-padded franchise roll string, e.g. "001" */
  franchiseRollCode: string;
  rollNo: number;
}

/**
 * Returns `ST/{programCode}/{franchiseRollCode}/{pad(rollNo,5)}`
 * e.g. buildStudentCode({programCode:"AB", franchiseRollCode:"001", rollNo:1}) → "ST/AB/001/00001"
 */
export function buildStudentCode(args: StudentCodeArgs): string {
  return `ST/${args.programCode}/${args.franchiseRollCode}/${pad(args.rollNo, 5)}`;
}

export interface CiCodeArgs {
  programCode: string;
  stateCode: string;
  rollNo: number;
}

/**
 * Returns `CI/{programCode}/{stateCode}/{pad(rollNo,3)}`
 * e.g. buildCiCode({programCode:"AB", stateCode:"TN", rollNo:1}) → "CI/AB/TN/001"
 */
export function buildCiCode(args: CiCodeArgs): string {
  return `CI/${args.programCode}/${args.stateCode}/${pad(args.rollNo, 3)}`;
}
