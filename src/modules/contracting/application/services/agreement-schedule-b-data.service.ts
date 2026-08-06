import { Inject, Injectable, forwardRef } from "@nestjs/common";
import type { AgreementRecord } from "@contracting/infrastructure/mappers/agreement.mapper";
import type { AgreementScheduleBView } from "../dto/agreement-schedule-b-view.dto";
import { FranchiseNetworkReadFacade } from "../../../franchise-network/application/services/franchise-network-read.facade";
import { PartnerIdentityReadFacade } from "../../../partner-identity/application/services/partner-identity-read.facade";
import { AcademicCatalogReadFacade } from "@academic-catalog/application/services/academic-catalog-read.facade";

const FRANCHISOR_SIGNATORY_NAME = "Ms. SHAARADA K SRIRAM";
const FRANCHISOR_PRESENCE_WITNESS_NAME = "Ms. TARUNA";
const FRANCHISOR_PRESENCE_WITNESS_ADDRESS =
  "OLD NO. 12, NEW NO. 14, THIRU VI KA STREET, MYLAPORE, CHENNAI-600004";

const DEFAULT_L1_MONTHS = 4;
const DEFAULT_L2_MONTHS = 3;

type FranchiseLike = {
  name?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
};

type FranchiseeLike = {
  name?: string | null;
  communicationAddress?: string | null;
};

function formatEffectiveDate(date: string | Date | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

@Injectable()
export class AgreementScheduleBDataService {
  constructor(
    @Inject(forwardRef(() => FranchiseNetworkReadFacade))
    private readonly franchises: FranchiseNetworkReadFacade,
    @Inject(forwardRef(() => PartnerIdentityReadFacade))
    private readonly franchisees: PartnerIdentityReadFacade,
    @Inject(forwardRef(() => AcademicCatalogReadFacade))
    private readonly catalog: AcademicCatalogReadFacade,
  ) {}

  private async getRoyaltyDurationsMonths(
    programId: number | null,
  ): Promise<{ l1: number; l2: number }> {
    if (programId == null) {
      return { l1: DEFAULT_L1_MONTHS, l2: DEFAULT_L2_MONTHS };
    }

    const streams = await this.catalog.findStreamsByProgram(programId);
    if (!streams.length) {
      return { l1: DEFAULT_L1_MONTHS, l2: DEFAULT_L2_MONTHS };
    }

    let l1: number | null = null;
    let l2: number | null = null;

    for (const stream of streams) {
      const levels = (await this.catalog.findLevelsByStream(stream.id)).sort(
        (a, b) => a.displayOrder - b.displayOrder,
      );
      if (l1 == null) {
        const row = levels.find((lv) => lv.displayOrder === 1);
        if (row) {
          l1 = Number(row.durationInMonths);
        }
      }
      if (l2 == null) {
        const row =
          levels.find((lv) => lv.displayOrder === 2) ??
          levels.find((lv) => lv.displayOrder > 1);
        if (row) {
          l2 = Number(row.durationInMonths);
        }
      }
      if (l1 != null && l2 != null) {
        break;
      }
    }

    return {
      l1: l1 ?? DEFAULT_L1_MONTHS,
      l2: l2 ?? DEFAULT_L2_MONTHS,
    };
  }

  async build(agreement: AgreementRecord): Promise<AgreementScheduleBView> {
    const [franchise, franchisee, durations] = await Promise.all([
      this.franchises.findById(
        agreement.franchiseId,
      ) as Promise<FranchiseLike | null>,
      this.franchisees.getFranchiseeProfile(
        agreement.franchiseeId,
      ) as Promise<FranchiseeLike | null>,
      this.getRoyaltyDurationsMonths(agreement.programId),
    ]);

    const perMonthTerm = Number(agreement.monthlyFee ?? 0);
    const perMonthFr = Number(agreement.franchiseShare ?? 0);
    const perMonthCi = Number(agreement.ciShare ?? 0);
    const perMonthIpa = Number(agreement.royalty ?? 0);

    const centreName = franchise?.name?.trim() || "-";
    const centreAddress =
      [franchise?.address, franchise?.city, franchise?.state]
        .filter((value) => value != null && String(value).trim() !== "")
        .join(", ")
        .trim() || "-";

    return {
      effectiveDate: formatEffectiveDate(
        agreement.dateOfSigning ?? agreement.createdAt ?? null,
      ),
      franchiseeName: franchisee?.name?.trim() || "-",
      franchiseeAddress:
        franchisee?.communicationAddress?.trim() || centreAddress,
      centreName,
      centreAddress,
      franchiseFee: Number(agreement.franchiseFee ?? 0),
      gstFranchiseFee: !!agreement.gstFranchiseFee,
      tenureMonths: Math.max(1, Number(agreement.tenure ?? 12)),
      kitCost: Number(agreement.kitCost ?? 0),
      materialCost: Number(agreement.materialCost ?? 0),
      gstMaterialCost: !!agreement.gstMaterialCost,
      gstRoyaltyInclusive: !!(
        agreement.gstRoyalty ?? agreement.gstFranchiseFee
      ),
      level1: {
        months: durations.l1,
        termFees: perMonthTerm * durations.l1,
        franchiseShare: perMonthFr * durations.l1,
        ciShare: perMonthCi * durations.l1,
        ipaShare: perMonthIpa * durations.l1,
      },
      level2: {
        months: durations.l2,
        termFees: perMonthTerm * durations.l2,
        franchiseShare: perMonthFr * durations.l2,
        ciShare: perMonthCi * durations.l2,
        ipaShare: perMonthIpa * durations.l2,
      },
      franchisorSignatory: FRANCHISOR_SIGNATORY_NAME,
      presenceWitnessName: FRANCHISOR_PRESENCE_WITNESS_NAME,
      presenceWitnessAddress: FRANCHISOR_PRESENCE_WITNESS_ADDRESS,
    };
  }
}
