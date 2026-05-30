import {
  pad,
  buildFranchiseCode,
  buildStudentCode,
  buildCiCode,
} from "@shared/ids/entity-codes";
import {
  resolveStateCode,
  resolveDistrictCode,
} from "@shared/ids/state-district-codes";

describe("pad", () => {
  it("left-zero-pads a number narrower than the width", () => {
    expect(pad(1, 3)).toBe("001");
    expect(pad(42, 5)).toBe("00042");
  });

  it("returns the number as-is when it exactly fills the width", () => {
    expect(pad(515, 3)).toBe("515");
    expect(pad(100, 3)).toBe("100");
  });

  it("does not truncate a number wider than the width", () => {
    expect(pad(1000, 3)).toBe("1000");
    expect(pad(12345, 3)).toBe("12345");
  });
});

describe("buildFranchiseCode", () => {
  it("formats the first franchise (rolls = 1)", () => {
    expect(
      buildFranchiseCode({
        stateCode: "TN",
        districtCode: "CHE",
        districtRoll: 1,
        franchiseRoll: 1,
      }),
    ).toBe("IPA/TN/CHE/001/001");
  });

  it("formats a mid-sequence franchise (districtRoll=046, franchiseRoll=515)", () => {
    expect(
      buildFranchiseCode({
        stateCode: "MH",
        districtCode: "PUN",
        districtRoll: 46,
        franchiseRoll: 515,
      }),
    ).toBe("IPA/MH/PUN/046/515");
  });

  it("does not truncate rolls that overflow the pad width", () => {
    expect(
      buildFranchiseCode({
        stateCode: "KA",
        districtCode: "BLR",
        districtRoll: 1000,
        franchiseRoll: 2000,
      }),
    ).toBe("IPA/KA/BLR/1000/2000");
  });
});

describe("buildStudentCode", () => {
  it("formats a basic student code with franchiseRollCode as padded string", () => {
    expect(
      buildStudentCode({ programCode: "AB", franchiseRollCode: "001", rollNo: 1 }),
    ).toBe("ST/AB/001/00001");
  });

  it("uses the franchiseRollCode string verbatim without re-padding", () => {
    expect(
      buildStudentCode({
        programCode: "AB",
        franchiseRollCode: "042",
        rollNo: 123,
      }),
    ).toBe("ST/AB/042/00123");
  });
});

describe("buildCiCode", () => {
  it("formats a basic CI code", () => {
    expect(
      buildCiCode({ programCode: "AB", stateCode: "TN", rollNo: 1 }),
    ).toBe("CI/AB/TN/001");
  });

  it("pads the roll number to 3 digits", () => {
    expect(
      buildCiCode({ programCode: "AB", stateCode: "KA", rollNo: 12 }),
    ).toBe("CI/AB/KA/012");
  });
});

describe("resolveStateCode", () => {
  it("returns the mapped code for a known state", () => {
    expect(resolveStateCode("Tamil Nadu")).toBe("TN");
    expect(resolveStateCode("Karnataka")).toBe("KA");
    expect(resolveStateCode("Maharashtra")).toBe("MH");
  });

  it("falls back to the first two uppercase alphanumeric chars for an unknown state", () => {
    // "Nagaland" → normalized "NAGALAND" → first 2 → "NA"
    expect(resolveStateCode("Nagaland")).toBe("NA");
  });

  it("pads with X when the normalized name is shorter than 2 characters", () => {
    // Single-char name "A" → normalized "A" → "AX"
    expect(resolveStateCode("A")).toBe("AX");
  });
});

describe("resolveDistrictCode", () => {
  it("returns the mapped code for a known city in a known state", () => {
    expect(resolveDistrictCode("Tamil Nadu", "Chennai")).toBe("CHE");
    expect(resolveDistrictCode("Karnataka", "Bengaluru")).toBe("BLR");
  });

  it("falls back to the first three uppercase alphanumeric chars for an unknown city", () => {
    // Unknown state entirely; city "Dimapur" → normalized "DIMAPUR" → "DIM"
    expect(resolveDistrictCode("Nagaland", "Dimapur")).toBe("DIM");
  });

  it("falls back when the city is unknown within a known state", () => {
    // State known, city unknown: "Ooty" in Tamil Nadu → "OOT"
    expect(resolveDistrictCode("Tamil Nadu", "Ooty")).toBe("OOT");
  });

  it("pads with X when the normalized city name is shorter than 3 characters", () => {
    // City "AB" → normalized "AB" → "ABX"
    expect(resolveDistrictCode("Nagaland", "AB")).toBe("ABX");
  });
});
