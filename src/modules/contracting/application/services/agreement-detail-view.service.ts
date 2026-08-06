import { Inject, Injectable, forwardRef } from "@nestjs/common";
import { AgreementsService } from "@contracting/application/services/agreements.service";
import type { AgreementRecord } from "@contracting/infrastructure/mappers/agreement.mapper";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { BillingReadFacade } from "../../../billing/application/services/billing-read.facade";
import { FranchiseNetworkReadFacade } from "../../../franchise-network/application/services/franchise-network-read.facade";
import { PartnerIdentityReadFacade } from "../../../partner-identity/application/services/partner-identity-read.facade";
import { AcademicCatalogReadFacade } from "@academic-catalog/application/services/academic-catalog-read.facade";
import { ReceivablesReadFacade } from "../../../receivables/application/services/receivables-read.facade";
import { AgreementScheduleBDataService } from "./agreement-schedule-b-data.service";

@Injectable()
export class AgreementDetailViewService {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly scheduleB: AgreementScheduleBDataService,
    @Inject(forwardRef(() => BillingReadFacade))
    private readonly billing: BillingReadFacade,
    @Inject(forwardRef(() => FranchiseNetworkReadFacade))
    private readonly franchises: FranchiseNetworkReadFacade,
    @Inject(forwardRef(() => PartnerIdentityReadFacade))
    private readonly franchisees: PartnerIdentityReadFacade,
    @Inject(forwardRef(() => AcademicCatalogReadFacade))
    private readonly catalog: AcademicCatalogReadFacade,
    @Inject(forwardRef(() => ReceivablesReadFacade))
    private readonly receivables: ReceivablesReadFacade,
  ) {}

  async getForAdmin(id: number, admin?: AdminJwtPayload) {
    const agreement = await this.agreements.getAgreementForAdmin(id, admin);
    return this.buildView(agreement, "admin");
  }

  async getForFranchisee(id: number, franchiseeId: number) {
    const agreement = await this.agreements.getAgreementForFranchisee(
      id,
      franchiseeId,
    );
    return this.buildView(agreement, "franchisee");
  }

  async listForAdmin(
    query: Parameters<AgreementsService["listForAdmin"]>[0],
    admin?: AdminJwtPayload,
  ) {
    const page = await this.agreements.listForAdmin(query, admin);
    return this.attachCompactReceivables(page);
  }

  async listForFranchisee(
    franchiseeId: number,
    query: Parameters<AgreementsService["listForFranchisee"]>[1],
  ) {
    const page = await this.agreements.listForFranchisee(franchiseeId, query);
    return this.attachCompactReceivables(page);
  }

  private async attachCompactReceivables<T extends { rows: AgreementRecord[] }>(
    page: T,
  ) {
    const agreementIds = page.rows.map((row) => row.id);
    const programIds = page.rows
      .map((row) => row.programId)
      .filter((id): id is number => id != null);

    const [summaries, programs] = await Promise.all([
      this.receivables.getCompactSummariesForAgreementIds(agreementIds),
      this.catalog.findProgramsByIds(programIds),
    ]);

    const programMap = new Map(programs.map((p) => [p.id, p]));

    return {
      ...page,
      rows: page.rows.map((agreement) => {
        const program =
          agreement.programId != null
            ? (programMap.get(agreement.programId) ?? null)
            : null;
        return {
          ...agreement,
          program:
            program != null ? { id: program.id, name: program.name } : null,
          programName: program?.name ?? null,
          receivables: {
            installmentSummary: summaries.get(agreement.id) ?? {
              hasPlan: false,
              planId: null,
              agreementId: agreement.id,
              franchiseId: agreement.franchiseId,
              standing: null,
              holdReason: null,
              paidAmount: 0,
              outstandingAmount: 0,
              overdueAmount: 0,
              nextDueAt: null,
              nextDueAmount: null,
              initialPayableLabel: null,
            },
          },
        };
      }),
    };
  }

  private async buildProgram(programId: number | null) {
    if (programId == null) return null;

    const base = await this.catalog.findProgramById(programId);
    const streams = await this.catalog.findStreamsByProgram(programId);

    const streamsWithLevels = await Promise.all(
      streams
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        .map(async (stream) => ({
          ...stream,
          levels: (await this.catalog.findLevelsByStream(stream.id)).sort(
            (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0),
          ),
        })),
    );

    return {
      ...base,
      streams: streamsWithLevels,
    };
  }

  private async buildView(
    agreement: AgreementRecord,
    viewer: "admin" | "franchisee",
  ) {
    const [
      franchise,
      franchisee,
      program,
      payment,
      payments,
      scheduleB,
      paymentSummary,
      operationalStanding,
    ] = await Promise.all([
      this.franchises.findById(agreement.franchiseId),
      // Sanitized profile DTO (name/contact/address fields) — the raw
      // franchisee row never leaves partner-identity.
      this.franchisees.getFranchiseeProfile(agreement.franchiseeId),
      this.buildProgram(agreement.programId),
      // paymentId died with the unification: the activating payment (if any)
      // is the newest completed row already linked to this agreement.
      this.billing
        .findPaymentsForAgreement(agreement.id)
        .then((rows) => rows?.[0] ?? null),
      this.billing.findPaymentsForAgreement(agreement.id),
      this.scheduleB.build(agreement),
      viewer === "admin"
        ? this.receivables.getAgreementPaymentSummaryForAdmin(agreement.id)
        : this.receivables.getAgreementPaymentSummaryFull(
            agreement.id,
            agreement.franchiseeId,
          ),
      this.receivables.getOperationalStandingForFranchise({
        franchiseId: agreement.franchiseId,
        franchiseeId: agreement.franchiseeId,
      }),
    ]);

    const programName =
      program?.name ??
      (agreement.programId != null ? `Program #${agreement.programId}` : null);

    return {
      ...agreement,
      programName,
      program,
      programs:
        program != null
          ? [
              {
                id: program.id,
                name: program.name,
                AgreementProgram: { displayOrder: 1 },
              },
            ]
          : [],
      franchise,
      franchisee,
      payment,
      payments,
      receivables: {
        installmentSummary: paymentSummary,
        paymentSummary,
        operationalStanding,
      },
      scheduleB,
    };
  }
}
