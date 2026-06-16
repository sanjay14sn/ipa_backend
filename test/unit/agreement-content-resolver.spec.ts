import { AgreementContentResolverService } from "../../src/modules/contracting/application/services/agreement-content-resolver.service";
import type { AgreementContent } from "../../src/shared-kernel/types/agreement-content";

function makeView(over: Record<string, unknown> = {}) {
  return {
    effectiveDate: "28-02-2024",
    franchiseeName: "Pavithra R",
    franchiseeAddress: "Thiru Vi Ka Street",
    centreName: "IPA AMBATTUR",
    centreAddress: "Chennai",
    franchiseFee: 19000,
    gstFranchiseFee: true,
    tenureMonths: 36,
    kitCost: 0,
    materialCost: 500,
    gstMaterialCost: false,
    gstRoyaltyInclusive: true,
    level1: { months: 4, termFees: 104, franchiseShare: 52, ciShare: 52, ipaShare: 76 },
    level2: { months: 3, termFees: 66, franchiseShare: 42, ciShare: 42, ipaShare: 57 },
    franchisorSignatory: "Ms. SHAARADA K SRIRAM",
    presenceWitnessName: "Ms. TARUNA",
    presenceWitnessAddress: "addr",
    ...over,
  };
}

function makeResolver(view: Record<string, unknown>) {
  const scheduleB = { build: jest.fn().mockResolvedValue(view) };
  return new AgreementContentResolverService(scheduleB as any);
}

// Local-time date construction avoids timezone flakiness in formatDate.
const agreement: any = {
  type: "RENEWAL",
  programId: 3,
  dateOfSigning: new Date(2024, 1, 28),
  expiresAt: new Date(2027, 1, 27),
  tenure: 36,
  franchiseFee: 19000,
  gstFranchiseFee: true,
  royalty: 19,
};

describe("AgreementContentResolverService", () => {
  it("replaces known tokens, keeps static text, and leaves unknown tokens intact", async () => {
    const resolver = makeResolver(makeView());
    const template: AgreementContent = {
      title: "AGREEMENT for {franchiseeName}",
      description: "Centre {centreName}, valid till {validTill}",
      sections: [
        {
          id: "s1",
          title: "1. FEES",
          order: 0,
          points: [
            { id: "p1", text: "Fee is Rs {franchiseFee} {gstClause}", dynamic: true },
            { id: "p2", text: "L1 royalty {l1IpaShare}, L2 {l2IpaShare}", dynamic: true },
            { id: "p3", text: "Static clause unchanged." },
            { id: "p4", text: "Unknown {somethingUnmapped} stays." },
          ],
        },
      ],
    };

    const out = await resolver.resolve(template, agreement);

    expect(out.title).toBe("AGREEMENT for Pavithra R");
    expect(out.description).toContain("IPA AMBATTUR");
    expect(out.description).toContain("27-02-2027"); // validTill from expiresAt
    const pts = out.sections[0].points;
    expect(pts[0].text).toContain("19,000");
    expect(pts[0].text).toContain("inclusive of 18% GST"); // gstFranchiseFee=true => inclusive
    expect(pts[1].text).toBe("L1 royalty 76, L2 57");
    expect(pts[2].text).toBe("Static clause unchanged.");
    expect(pts[3].text).toBe("Unknown {somethingUnmapped} stays.");
  });

  it("renders the exclusive-GST clause when fee is not GST-inclusive", async () => {
    const resolver = makeResolver(makeView({ gstFranchiseFee: false, franchiseFee: 10000 }));
    const template: AgreementContent = {
      title: "t",
      description: "",
      sections: [
        {
          id: "s",
          title: "S",
          order: 0,
          points: [{ id: "p", text: "{gstClause}", dynamic: true }],
        },
      ],
    };
    const out = await resolver.resolve(template, agreement);
    expect(out.sections[0].points[0].text).toContain("plus 18% GST");
    expect(out.sections[0].points[0].text).toContain("1,800"); // 18% of 10,000
  });

  it("sorts sections by order", async () => {
    const resolver = makeResolver(makeView());
    const template: AgreementContent = {
      title: "t",
      description: "d",
      sections: [
        { id: "b", title: "B", order: 1, points: [] },
        { id: "a", title: "A", order: 0, points: [] },
      ],
    };
    const out = await resolver.resolve(template, agreement);
    expect(out.sections.map((s) => s.id)).toEqual(["a", "b"]);
  });
});
