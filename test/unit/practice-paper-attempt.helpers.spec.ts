import {
  questionBelongsToQuestionPaper,
  questionPaperIdMatches,
} from "../../src/modules/competitions/application/services/paper-generation/paper-question-papers";

describe("practice paper attempt helpers", () => {
  it("matches question paper by id", () => {
    expect(questionPaperIdMatches("1", "1")).toBe(true);
    expect(questionPaperIdMatches(1, "1")).toBe(true);
    expect(questionPaperIdMatches("2", "1")).toBe(false);
  });

  it("matches question paper by name or set prefix", () => {
    expect(
      questionBelongsToQuestionPaper(
        { questionPaperName: "QP 1", set: "QP 1 · Mental" },
        "QP 1",
      ),
    ).toBe(true);
    expect(
      questionBelongsToQuestionPaper({ set: "QP 2 · Mental" }, "QP 1"),
    ).toBe(false);
  });
});
