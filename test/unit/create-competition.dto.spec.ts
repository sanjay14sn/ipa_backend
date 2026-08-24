import { assertClosingBeforeCompetitionDate } from "../../src/modules/competitions/application/dtos/create-competition.dto";

describe("assertClosingBeforeCompetitionDate", () => {
  it("allows closing date before competition date", () => {
    expect(() =>
      assertClosingBeforeCompetitionDate("2026-08-18", "2026-08-21"),
    ).not.toThrow();
  });

  it("rejects closing date on or after competition date", () => {
    expect(() =>
      assertClosingBeforeCompetitionDate("2026-08-21", "2026-08-19"),
    ).toThrow("Closing date must be before the competition date.");

    expect(() =>
      assertClosingBeforeCompetitionDate("2026-08-19", "2026-08-19"),
    ).toThrow("Closing date must be before the competition date.");
  });

  it("skips validation when competition date is omitted", () => {
    expect(() => assertClosingBeforeCompetitionDate("2026-08-21")).not.toThrow();
    expect(() =>
      assertClosingBeforeCompetitionDate("2026-08-21", null),
    ).not.toThrow();
  });
});
