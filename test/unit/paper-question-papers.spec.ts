import {
  questionBelongsToQuestionPaper,
  resolvePaperConfigForUnlock,
  resolveQuestionPapers,
  resolveQuestionPapersForMapping,
} from "../../src/modules/competitions/application/services/paper-generation/paper-question-papers";

describe("paper-question-papers", () => {
  it("resolveQuestionPapers treats empty questionPapers as unset and uses shared sections", () => {
    expect(
      resolveQuestionPapers({
        sections: [{ id: "1", name: "A", type: "Mental/Zhusuan", questions: 5, rows: 3 }],
        questionPapers: [],
      }),
    ).toEqual([
      {
        id: "1",
        name: "Question Paper 1",
        sections: [{ id: "1", name: "A", type: "Mental/Zhusuan", questions: 5, rows: 3 }],
      },
    ]);
  });

  it("resolvePaperConfigForUnlock trusts unlock row when rule ids differ", () => {
    const config = resolvePaperConfigForUnlock(
      {
        id: 15,
        paper: "A",
        rules: {
          sections: [{ id: "1", name: "A", type: "Mental/Zhusuan", questions: 5, rows: 3 }],
          questionPapers: [],
        },
      },
      { questionPaperId: "15", questionPaperName: "Paper A" },
    );
    expect(config).toEqual({
      id: "15",
      name: "Paper A",
      sections: [{ id: "1", name: "A", type: "Mental/Zhusuan", questions: 5, rows: 3 }],
    });
  });

  it("resolveQuestionPapersForMapping falls back to mapping row when rules have no questionPapers", () => {
    expect(
      resolveQuestionPapersForMapping({
        id: 42,
        paper: "A",
        rules: null,
      }),
    ).toEqual([
      {
        id: "42",
        name: "Paper A",
        sections: [],
      },
    ]);
  });

  it("questionBelongsToQuestionPaper matches name and set prefix", () => {
    expect(
      questionBelongsToQuestionPaper(
        { questionPaperName: "Question Paper 2", set: "Question Paper 2 · Section A" },
        "Question Paper 2",
      ),
    ).toBe(true);
    expect(
      questionBelongsToQuestionPaper(
        { set: "Question Paper 2 · Section B" },
        "Question Paper 2",
      ),
    ).toBe(true);
    expect(
      questionBelongsToQuestionPaper(
        { questionPaperName: "Question Paper 1" },
        "Question Paper 2",
      ),
    ).toBe(false);
  });
});
