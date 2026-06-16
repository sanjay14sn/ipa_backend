import { ProgramAgreementTemplateEntity } from "../../src/modules/academic-catalog/domain/entities/program-agreement-template.entity";
import type { AgreementContent } from "../../src/shared-kernel/types/agreement-content";

const content: AgreementContent = {
  title: "T",
  description: "",
  sections: [{ id: "s", title: "S", order: 0, points: [] }],
};

describe("ProgramAgreementTemplateEntity", () => {
  it("creates version 1, current, with id 0 (unsaved)", () => {
    const e = ProgramAgreementTemplateEntity.create({
      programId: 1,
      kind: "INITIAL",
      content,
      createdBy: 9,
    });
    const p = e.toProps();
    expect(p.version).toBe(1);
    expect(p.isCurrent).toBe(true);
    expect(p.id).toBe(0);
    expect(p.programId).toBe(1);
    expect(p.kind).toBe("INITIAL");
    expect(p.createdBy).toBe(9);
  });

  it("nextVersion increments version, stays current, swaps content, resets id", () => {
    const v1 = ProgramAgreementTemplateEntity.reconstitute({
      id: 5,
      programId: null,
      kind: "RENEWAL",
      version: 3,
      content,
      isCurrent: true,
      createdBy: 1,
      updatedBy: 1,
    });
    const next = { ...content, title: "T2" };
    const v2 = v1.nextVersion(next, 2).toProps();
    expect(v2.version).toBe(4);
    expect(v2.isCurrent).toBe(true);
    expect(v2.id).toBe(0);
    expect(v2.content.title).toBe("T2");
    expect(v2.updatedBy).toBe(2);
  });

  it("rejects structurally invalid content", () => {
    expect(() =>
      ProgramAgreementTemplateEntity.create({
        programId: null,
        kind: "INITIAL",
        content: {} as any,
        createdBy: 1,
      }),
    ).toThrow();
  });
});
