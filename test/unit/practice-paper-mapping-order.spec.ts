import {
  comparePracticePaperMappings,
  type PracticePaperMappingSortIndex,
} from "../../src/modules/competitions/application/services/practice-paper-mapping-order";

describe("practice-paper-mapping-order", () => {
  const index: PracticePaperMappingSortIndex = {
    programOrderByName: new Map([["Abacus", 1]]),
    streamOrderByKey: new Map([
      ["Abacus|Regular", 1],
      ["Abacus|Elementary", 2],
      ["Abacus|Grandmaster", 3],
    ]),
    levelOrderByKey: new Map([
      ["Abacus|Regular|Level 1", 1],
      ["Abacus|Regular|Level 2", 2],
      ["Abacus|Regular|Level 3", 3],
      ["Abacus|Regular|Level 4", 4],
    ]),
  };

  it("orders Regular levels by catalog displayOrder, not insert id", () => {
    const level3 = {
      id: 99,
      program: "Abacus",
      stream: "Regular",
      level: "Level 3",
      paper: "C",
    };
    const level2 = {
      id: 2,
      program: "Abacus",
      stream: "Regular",
      level: "Level 2",
      paper: "B",
    };

    expect(comparePracticePaperMappings(level3, level2, index)).toBeGreaterThan(0);
    expect(comparePracticePaperMappings(level2, level3, index)).toBeLessThan(0);
  });

  it("orders streams Regular → Elementary → Grandmaster", () => {
    const regular = {
      id: 1,
      program: "Abacus",
      stream: "Regular",
      level: "Level 1",
      paper: "A",
    };
    const elementary = {
      id: 2,
      program: "Abacus",
      stream: "Elementary",
      level: "Level 1",
      paper: "Z2 [ZEL]",
    };
    const grandmaster = {
      id: 3,
      program: "Abacus",
      stream: "Grandmaster",
      level: "Level 1",
      paper: "GL1",
    };

    expect(comparePracticePaperMappings(regular, elementary, index)).toBeLessThan(0);
    expect(comparePracticePaperMappings(elementary, grandmaster, index)).toBeLessThan(0);
    expect(comparePracticePaperMappings(regular, grandmaster, index)).toBeLessThan(0);
  });

  it("prefers competition stream order over catalog displayOrder", () => {
    const catalogElementaryFirst: PracticePaperMappingSortIndex = {
      programOrderByName: new Map([["Abacus", 1]]),
      streamOrderByKey: new Map([
        ["Abacus|Elementary", 1],
        ["Abacus|Regular", 2],
        ["Abacus|Grandmaster", 3],
      ]),
      levelOrderByKey: new Map(),
    };

    const regular = {
      id: 1,
      program: "Abacus",
      stream: "Regular",
      level: "Level 1",
      paper: "A",
    };
    const elementary = {
      id: 2,
      program: "Abacus",
      stream: "Elementary",
      level: "Level 1",
      paper: "Z2 [ZEL]",
    };

    expect(comparePracticePaperMappings(regular, elementary, catalogElementaryFirst)).toBeLessThan(
      0,
    );
  });
});
