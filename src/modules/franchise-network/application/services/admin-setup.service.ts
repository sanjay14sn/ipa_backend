import { forwardRef, Inject, Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { TransactionService } from "@infra/database/transaction.service";
import { EventPublisher } from "@shared/events/event-publisher";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CourseInstructorApprovedEvent,
  CourseInstructorCredentialsIssuedEvent,
  FranchiseeCredentialsIssuedEvent,
} from "@shared/events/domain-events.classes";
import { ErrorException } from "@shared/errors/error-exception";
import {
  AgreementKind,
  FranchiseStatus,
  PaymentType,
} from "@shared/enums/domain.enums";
import { uuidv7 } from "uuidv7";
import { buildFranchiseCode } from "@shared/ids/entity-codes";
import {
  resolveStateCode,
  resolveDistrictCode,
} from "@shared/ids/state-district-codes";
import { CounterRepository } from "@shared/ids/counter.repository";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { AgreementsService } from "@contracting/application/services/agreements.service";
import { CiTerms } from "@contracting/domain/value-objects/agreement-terms";
import { applyGstToFranchiseFee } from "@billing/application/services/gst.util";
import { BillingCommandFacade } from "@billing/application/facades/billing-command.facade";
import { ReceivablesReadFacade } from "@receivables/application/services/receivables-read.facade";
import { PartnerIdentityReadFacade } from "@partner-identity/application/services/partner-identity-read.facade";
import {
  FRANCHISEE_PROVISIONING,
  type FranchiseeProvisioningPort,
} from "@partner-identity/index-contracts";
import { CIService } from "@course-instructor/application/services/ci.service";
import { CITrainingService } from "@ci-training/application/services/ci-training.service";
import { AcademicCatalogReadFacade } from "@academic-catalog/application/services/academic-catalog-read.facade";
import { AdminRepository } from "@platform-admin/infrastructure/repositories/admin.repository";
import { FranchiseRepository } from "../../infrastructure/repositories/franchise.repository";
import { ProgramReadRepository } from "../../infrastructure/repositories/program-read.repository";
import {
  PriorPaymentDto,
  ProgramSetupDto,
  SetupExistingFranchiseDto,
  SetupExistingFranchiseResult,
} from "../dto/setup-existing-franchise.dto";
import {
  SetupExistingCIDto,
  SetupExistingCIResult,
} from "../dto/setup-existing-ci.dto";

interface ResolvedFranchisee {
  id: number;
  name: string;
  email: string;
  isNew: boolean;
  plainPassword: string | null;
}

/** Wire subset of the plan items captured inside the setup transaction. */
type CreatedPlanItem = {
  id: number;
  sortOrder: number;
  status: string;
  metadata: Record<string, unknown> | null;
};

/**
 * Admin back-fill wizards ("existing franchise" / "existing CI") consolidated
 * into franchise-network. Pure orchestration: every cross-context write goes
 * through the owning context's port — franchisee insert (partner-identity),
 * CI insert (course-instructor), agreements (contracting), receivable plans
 * (receivables), payment rows (billing). The franchise row itself is the one
 * aggregate this module owns.
 */
@Injectable()
export class AdminSetupService {
  constructor(
    private readonly franchiseRepo: FranchiseRepository,
    private readonly programReads: ProgramReadRepository,
    private readonly adminRepo: AdminRepository,
    private readonly partnerIdentityReads: PartnerIdentityReadFacade,
    @Inject(FRANCHISEE_PROVISIONING)
    private readonly franchisees: FranchiseeProvisioningPort,
    @Inject(forwardRef(() => AgreementsService))
    private readonly agreements: AgreementsService,
    @Inject(forwardRef(() => ReceivablesReadFacade))
    private readonly receivablesReads: ReceivablesReadFacade,
    @Inject(forwardRef(() => BillingCommandFacade))
    private readonly billingCommands: BillingCommandFacade,
    @Inject(forwardRef(() => CIService))
    private readonly ciService: CIService,
    @Inject(forwardRef(() => CITrainingService))
    private readonly ciTraining: CITrainingService,
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly transactions: TransactionService,
    private readonly events: EventPublisher,
    private readonly outbox: OutboxPublisherService,
    private readonly counters: CounterRepository,
  ) {}

  /** Lightweight list for dropdown pickers — id + name + email only. */
  async listFranchisees(): Promise<
    { id: number; name: string; email: string }[]
  > {
    return this.partnerIdentityReads.listFranchiseeOptions();
  }

  // ═══════════════════════ existing-franchise wizard ═══════════════════════

  async setupExistingFranchise(
    dto: SetupExistingFranchiseDto,
    adminId: number,
  ): Promise<SetupExistingFranchiseResult> {
    this.assertDtoShape(dto);
    await this.assertProgramsExist(dto.programs.map((p) => p.programId));

    const assignedAdminId = await this.resolveAssignedAdminId(
      dto.franchise.state,
    );

    const stateCode = resolveStateCode(dto.franchise.state);
    const districtCode = resolveDistrictCode(
      dto.franchise.state,
      dto.franchise.city,
    );

    let pendingCredentials: FranchiseeCredentialsIssuedEvent | null = null;

    const result = await this.transactions.run(async (t) => {
      const franchiseId = uuidv7();
      const fe = await this.resolveFranchisee(dto, t);

      const nameTaken = await this.franchiseRepo.findByName(
        dto.franchise.name.trim(),
        { transaction: t },
      );
      if (nameTaken) {
        throw new ErrorException("DUPLICATE_VALUE", {
          message: "Franchise name already exists",
          details: {
            fields: { franchiseName: "Franchise name already exists" },
          },
        });
      }

      const districtRoll = await this.counters.allocate(
        "franchise:district",
        `${stateCode}/${districtCode}`,
        t,
      );
      const franchiseRoll = await this.counters.allocate(
        "franchise:global",
        "ALL",
        t,
      );
      const franchiseCode = buildFranchiseCode({
        stateCode,
        districtCode,
        districtRoll,
        franchiseRoll,
      });

      await this.createFranchiseRow(
        {
          id: franchiseId,
          name: dto.franchise.name.trim(),
          type: dto.franchise.type,
          city: dto.franchise.city.trim(),
          state: dto.franchise.state.trim(),
          address: dto.franchise.address?.trim() || null,
          pincode: dto.franchise.pincode?.trim() || null,
          franchiseeId: fe.id,
          assignedAdminId,
          approvedByAdminId: adminId,
          code: franchiseCode,
          stateCode,
          districtCode,
          districtRoll,
          franchiseRoll,
        },
        t,
      );

      const agreementIds: number[] = [];
      const planIds: number[] = [];

      for (let i = 0; i < dto.programs.length; i++) {
        const program = dto.programs[i];
        const isPrimaryProgram = i === 0;

        const { agreementId, planId } = await this.setupProgram({
          program,
          franchiseeId: fe.id,
          franchiseId,
          adminId,
          isPrimaryProgram,
          // The kit-dispatched tag lives on the primary NEW_FRANCHISE agreement.
          // Existing franchises default to already-dispatched; admin can opt out.
          materialsDispatched: isPrimaryProgram
            ? (dto.franchise.materialsDispatched ?? true)
            : false,
          t,
        });
        agreementIds.push(agreementId);
        if (planId != null) planIds.push(planId);
      }

      if (fe.isNew && fe.plainPassword) {
        pendingCredentials = new FranchiseeCredentialsIssuedEvent(
          franchiseId,
          fe.id,
          fe.name,
          fe.email,
          fe.plainPassword,
          true,
        );
      }

      return {
        franchiseeId: fe.id,
        franchiseId,
        franchiseCode,
        agreementIds,
        receivablePlanIds: planIds,
      };
    });

    if (pendingCredentials) {
      await this.events.publish(
        DomainEvent.FRANCHISEE_CREDENTIALS_ISSUED,
        pendingCredentials,
      );
    }

    return result;
  }

  /* ---------- validation ---------- */

  private assertDtoShape(dto: SetupExistingFranchiseDto) {
    if (dto.franchisee.mode === "existing") {
      if (!dto.franchisee.franchiseeId) {
        throw new ErrorException(
          "BAD_REQUEST",
          "franchisee.franchiseeId is required when mode=existing",
        );
      }
    } else {
      if (!dto.franchisee.newFranchisee) {
        throw new ErrorException(
          "BAD_REQUEST",
          "franchisee.newFranchisee payload is required when mode=new",
        );
      }
    }

    const seen = new Set<number>();
    for (const p of dto.programs) {
      if (seen.has(p.programId)) {
        throw new ErrorException(
          "BAD_REQUEST",
          `Duplicate programId ${p.programId} in setup`,
        );
      }
      seen.add(p.programId);

      const advanceSum = (p.advancePayments ?? []).reduce(
        (acc, ap) => acc + Number(ap.amount),
        0,
      );
      const franchiseFee = Number(p.terms.franchiseFee);

      if (p.installmentEnabled) {
        if (!p.emi) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: emi block required when installmentEnabled=true`,
          );
        }
        if (p.emi.downPaymentAmount > franchiseFee) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: down payment exceeds franchise fee`,
          );
        }
        if (advanceSum + p.emi.downPaymentAmount > franchiseFee + 0.001) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: advance payments (${advanceSum}) + down payment (${p.emi.downPaymentAmount}) exceed franchise fee (${franchiseFee})`,
          );
        }
        if (advanceSum >= franchiseFee - 0.001) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: nothing unpaid — use installmentEnabled=false`,
          );
        }
        const principal = franchiseFee;
        const paidSum = p.emi.priorPayments.reduce(
          (acc, pp) => acc + Number(pp.amount),
          0,
        );
        if (paidSum > principal + 0.001) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: prior payments (${paidSum}) exceed franchise fee (${principal})`,
          );
        }
        for (const pp of p.emi.priorPayments) {
          this.assertMatchInRange(p.programId, pp, p.emi);
        }
      } else {
        if (!p.lumpSum) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: lumpSum block required when installmentEnabled=false`,
          );
        }
        if (advanceSum > franchiseFee + 0.001) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: advance payments (${advanceSum}) exceed franchise fee (${franchiseFee})`,
          );
        }
        if (!p.lumpSum.lumpSumPayment && advanceSum < franchiseFee - 0.001) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: lump-sum agreement must be fully paid via advancePayments or lumpSumPayment`,
          );
        }
      }

      for (const ap of p.advancePayments ?? []) {
        const t = new Date(ap.paidAt).getTime();
        if (Number.isNaN(t)) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: invalid paidAt`,
          );
        }
        if (t > Date.now()) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: paidAt cannot be in the future`,
          );
        }
      }
      if (p.installmentEnabled && p.emi) {
        for (const pp of p.emi.priorPayments) {
          const t = new Date(pp.paidAt).getTime();
          if (Number.isNaN(t)) {
            throw new ErrorException(
              "BAD_REQUEST",
              `Program ${p.programId}: invalid paidAt`,
            );
          }
          if (t > Date.now()) {
            throw new ErrorException(
              "BAD_REQUEST",
              `Program ${p.programId}: paidAt cannot be in the future`,
            );
          }
        }
      }
      if (!p.installmentEnabled && p.lumpSum?.lumpSumPayment) {
        const t = new Date(p.lumpSum.lumpSumPayment.paidAt).getTime();
        if (Number.isNaN(t)) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: invalid paidAt`,
          );
        }
        if (t > Date.now()) {
          throw new ErrorException(
            "BAD_REQUEST",
            `Program ${p.programId}: paidAt cannot be in the future`,
          );
        }
      }
    }
  }

  private assertMatchInRange(
    programId: number,
    pp: PriorPaymentDto,
    emi: { downPaymentAmount: number; installmentMonths: number },
  ) {
    if (pp.matches.kind === "agreement-fee") {
      throw new ErrorException(
        "BAD_REQUEST",
        `Program ${programId}: agreement-fee match is only valid on lump-sum agreements`,
      );
    }
    if (pp.matches.kind === "down-payment") {
      if (emi.downPaymentAmount <= 0) {
        throw new ErrorException(
          "BAD_REQUEST",
          `Program ${programId}: down-payment match but no down payment configured`,
        );
      }
      return;
    }
    if (!pp.matches.sequenceNumber) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Program ${programId}: installment match requires sequenceNumber`,
      );
    }
    if (
      pp.matches.sequenceNumber < 1 ||
      pp.matches.sequenceNumber > emi.installmentMonths
    ) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Program ${programId}: installment sequenceNumber ${pp.matches.sequenceNumber} out of range 1..${emi.installmentMonths}`,
      );
    }
  }

  private async assertProgramsExist(ids: number[]) {
    const programs = await this.programReads.findByIds(ids);
    if (programs.length !== ids.length) {
      const found = new Set(programs.map((p) => p.id));
      const missing = ids.filter((id) => !found.has(id));
      throw new ErrorException(
        "BAD_REQUEST",
        `Unknown programId(s): ${missing.join(", ")}`,
      );
    }
  }

  /* ---------- helpers ---------- */

  private async resolveAssignedAdminId(state: string): Promise<number | null> {
    const regional = await this.adminRepo.findActiveStaffByState(state);
    if (regional) return regional.id;
    const superAdmin = await this.adminRepo.findActiveSuperAdmin();
    return superAdmin?.id ?? null;
  }

  private async resolveFranchisee(
    dto: SetupExistingFranchiseDto,
    t: Transaction,
  ): Promise<ResolvedFranchisee> {
    if (dto.franchisee.mode === "existing") {
      const existing = await this.partnerIdentityReads.getFranchiseeContact(
        dto.franchisee.franchiseeId!,
      );
      if (!existing) {
        throw new ErrorException("FRANCHISEE_NOT_FOUND");
      }
      return {
        id: existing.id,
        name: existing.name,
        email: existing.email,
        isNew: false,
        plainPassword: null,
      };
    }

    // Partner-identity owns the insert (dup checks, temp password, hashing).
    const input = dto.franchisee.newFranchisee!;
    const created = await this.franchisees.createProvisionedFranchisee(
      {
        name: input.name,
        dob: input.dob,
        bloodGroup: input.bloodGroup ?? null,
        communicationAddress: input.communicationAddress,
        city: input.city,
        state: input.state,
        pincode: input.pincode,
        phone: input.phone,
        email: input.email,
        education: input.education ?? null,
        occupation: input.occupation ?? null,
        reference: input.reference ?? null,
      },
      { transaction: t },
    );

    return {
      id: created.id,
      name: created.name,
      email: created.email,
      isNew: true,
      plainPassword: created.plainPassword,
    };
  }

  /** Franchise row insert — this module owns the franchises table. */
  private async createFranchiseRow(
    input: {
      id: string;
      name: string;
      type: SetupExistingFranchiseDto["franchise"]["type"];
      city: string;
      state: string;
      address: string | null;
      pincode: string | null;
      franchiseeId: number;
      assignedAdminId: number | null;
      approvedByAdminId: number;
      code: string;
      stateCode: string;
      districtCode: string;
      districtRoll: number;
      franchiseRoll: number;
    },
    t: Transaction,
  ) {
    try {
      return await this.franchiseRepo.create(
        {
          id: input.id,
          name: input.name,
          type: input.type,
          // Review state only; operational standing is derived from the Valid
          // franchise agreement this setup flow back-creates.
          status: FranchiseStatus.Approved,
          address: input.address,
          city: input.city,
          state: input.state,
          pincode: input.pincode,
          code: input.code,
          stateCode: input.stateCode,
          districtCode: input.districtCode,
          districtRoll: input.districtRoll,
          franchiseRoll: input.franchiseRoll,
          franchiseeId: input.franchiseeId,
          approvedBy: input.approvedByAdminId,
          approvedAt: new Date(),
          rejectedBy: null,
          rejectedAt: null,
          rejectionReason: null,
          assignedAdminId: input.assignedAdminId,
          assignedAt: input.assignedAdminId ? new Date() : null,
          assignedByAdminId: input.assignedAdminId
            ? input.approvedByAdminId
            : null,
        } as any,
        { transaction: t },
      );
    } catch (e: any) {
      if (e?.name === "SequelizeUniqueConstraintError") {
        throw new ErrorException("DUPLICATE_VALUE", {
          message: "Franchise name must be unique",
          details: {
            fields: { franchiseName: "Franchise name must be unique" },
          },
        });
      }
      throw e;
    }
  }

  private grossPayment(
    netAmount: number,
    gstInclusive: boolean | null | undefined,
  ) {
    return applyGstToFranchiseFee(netAmount, gstInclusive);
  }

  /** Billing owns the payment row; agreement-level rows carry no item link. */
  private recordAgreementPayment(
    input: {
      franchiseeId: number;
      franchiseId: string;
      agreementId: number;
      amount: number;
      paidAt: Date;
      mode: string;
      reference: string | null;
      adminId: number;
    },
    t: Transaction,
  ): Promise<number> {
    return this.billingCommands.recordManualReceivablePayment(
      {
        receivableItemId: null as unknown as number,
        agreementId: input.agreementId,
        franchiseId: input.franchiseId,
        franchiseeId: input.franchiseeId,
        courseInstructorId: null,
        payerType: "FRANCHISEE",
        type: PaymentType.FRANCHISE_FEE,
        amount: input.amount,
        paidAt: input.paidAt,
        method: input.mode,
        reference: input.reference,
        adminId: input.adminId,
      },
      { transaction: t },
    );
  }

  /* ---------- per-program orchestration ---------- */

  private async setupProgram(args: {
    program: ProgramSetupDto;
    franchiseeId: number;
    franchiseId: string;
    adminId: number;
    isPrimaryProgram: boolean;
    materialsDispatched: boolean;
    t: Transaction;
  }): Promise<{ agreementId: number; planId: number | null }> {
    const {
      program,
      franchiseeId,
      franchiseId,
      adminId,
      isPrimaryProgram,
      materialsDispatched,
      t,
    } = args;

    const installment = program.installmentEnabled;
    const agreementKind = isPrimaryProgram
      ? AgreementKind.FRANCHISE
      : AgreementKind.PROGRAM;

    // Back-fill scenario: admin provides the historical signing date per
    // program. expiresAt is null at creation and derived in markSignedInternal
    // when useExistingSignature() is called with the historical signedAt.
    const signedAt = new Date(program.signedAt);

    // Contracting owns agreement construction: genuine APPROVED row signed at
    // the historical date via the real entity transitions (backfill port).
    // Final transition to ACTIVE happens AFTER we know money was received
    // (lump-sum) or after the receivables back-fill reports payments.
    const agreementProps = await this.agreements.createBackSignedAgreement(
      {
        kind: agreementKind,
        franchiseId,
        franchiseeId,
        programId: program.programId,
        title: `Agreement for program ${program.programId}`,
        terms: {
          version: 1,
          franchiseFee: program.terms.franchiseFee,
          monthlyFee: program.terms.monthlyFee,
          materialCost: program.terms.materialCost,
          kitCost: program.terms.kitCost,
          royalty: program.terms.royalty,
          ciShare: program.terms.ciShare,
          franchiseShare: program.terms.franchiseShare,
          installment,
          installmentMonths: program.emi?.installmentMonths ?? null,
          downPayment: program.emi?.downPaymentAmount ?? null,
          gst: {
            franchiseFee: program.terms.gstFranchiseFee,
            royalty: program.terms.gstRoyalty,
            materialCost: program.terms.gstMaterialCost,
          },
        },
        tenure: program.terms.tenure,
        signedAt,
        materialsDispatched,
        createdBy: adminId,
      },
      t,
    );
    const agreementId = agreementProps.id;

    // Record any "already received" payments (the Paid section). These
    // billing rows are linked to the agreement but NOT matched to any
    // receivable item — the receivable plan below is sized to cover only
    // the unpaid remainder.
    //
    // `firstPaymentId` tracks the first payment row created in the entire
    // setupProgram() run (advance, lump, or prior) so activation still fires
    // whenever any money was received.
    let advanceSum = 0;
    let firstPaymentId: number | null = null;
    for (const ap of program.advancePayments ?? []) {
      const apBreakdown = this.grossPayment(
        Number(ap.amount),
        program.terms.gstFranchiseFee,
      );
      const paymentId = await this.recordAgreementPayment(
        {
          franchiseeId,
          franchiseId,
          agreementId,
          amount: apBreakdown.payable,
          paidAt: new Date(ap.paidAt),
          mode: ap.mode,
          reference: ap.reference ?? null,
          adminId,
        },
        t,
      );
      advanceSum += Number(ap.amount) || 0;
      if (firstPaymentId === null) firstPaymentId = paymentId;
    }

    if (!installment) {
      const lump = program.lumpSum?.lumpSumPayment;
      if (lump) {
        const lumpBreakdown = this.grossPayment(
          Number(lump.amount),
          program.terms.gstFranchiseFee,
        );
        const paymentId = await this.recordAgreementPayment(
          {
            franchiseeId,
            franchiseId,
            agreementId,
            amount: lumpBreakdown.payable,
            paidAt: new Date(lump.paidAt),
            mode: lump.mode,
            reference: lump.reference ?? null,
            adminId,
          },
          t,
        );
        if (firstPaymentId === null) firstPaymentId = paymentId;
      }
      if (firstPaymentId !== null) {
        await this.agreements.activateBackfilled(agreementId, t, signedAt);
      }
      return { agreementId, planId: null };
    }

    // Installment path: receivables owns the terms-driven plan + items AND
    // the prior-payment settlement (billing rows + item status + standing) —
    // one back-fill port call, same transaction.
    const emi = program.emi!;
    const remainingPrincipal = Number(program.terms.franchiseFee) - advanceSum;
    const backfill = await this.receivablesReads.createBackfillPlan(
      {
        agreementId,
        franchiseId,
        franchiseeId,
        programId: program.programId,
        signedAt,
        franchiseFeePrincipal: remainingPrincipal,
        downPaymentAmount:
          emi.downPaymentAmount > 0 ? emi.downPaymentAmount : null,
        installmentMonths: emi.installmentMonths,
        gstInclusive: program.terms.gstFranchiseFee ?? null,
        firstDueDate: emi.firstDueDate ?? null,
        priorPayments: emi.priorPayments.map((pp) => {
          const ppBreakdown = this.grossPayment(
            Number(pp.amount),
            program.terms.gstFranchiseFee,
          );
          return {
            amount: ppBreakdown.payable,
            paidAt: new Date(pp.paidAt),
            mode: pp.mode,
            reference: pp.reference ?? null,
            matches: {
              kind: pp.matches.kind,
              sequenceNumber: pp.matches.sequenceNumber ?? null,
            },
          };
        }),
        adminId,
      },
      { transaction: t },
    );
    if (firstPaymentId === null) firstPaymentId = backfill.firstPaymentId;

    // Promote the agreement to ACTIVE once the initial payable is paid OR
    // when any payment arrived against the agreement (money has been received
    // even if no specific receivable item was matched yet).
    const shouldActivate =
      backfill.anchorPaidAt != null || firstPaymentId !== null;
    if (shouldActivate) {
      await this.agreements.activateBackfilled(agreementId, t, signedAt);
    }

    return { agreementId, planId: backfill.planId };
  }

  // ═══════════════════════════ existing-CI wizard ═══════════════════════════

  async setupExistingCI(
    dto: SetupExistingCIDto,
    admin: AdminJwtPayload,
  ): Promise<SetupExistingCIResult> {
    // ----- Pre-transaction validation -----
    const franchise = await this.franchiseRepo.findById(dto.franchiseId);
    if (!franchise) {
      throw new ErrorException("NOT_FOUND", "Franchise not found");
    }

    const program = await this.catalog.findProgramById(dto.programId);
    if (!program.code?.trim()) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Program ${dto.programId} has no code — set Program.code first`,
      );
    }
    const programCode = program.code.trim();

    const today = new Date().toISOString().slice(0, 10);
    if (dto.agreementSignedAt > today) {
      throw new ErrorException(
        "BAD_REQUEST",
        "agreementSignedAt cannot be in the future",
      );
    }

    if (dto.completedThrough != null) {
      const programLevels = await this.catalog.findTrainingLevelsByProgram(
        dto.programId,
      );
      if (!programLevels.length) {
        throw new ErrorException("BAD_REQUEST", "Program has no training levels");
      }
      const maxDisplayOrder = Math.max(
        ...programLevels.map((l: any) => l.displayOrder),
      );
      if (dto.completedThrough < 1 || dto.completedThrough > maxDisplayOrder) {
        throw new ErrorException(
          "BAD_REQUEST",
          `completedThrough (${dto.completedThrough}) is outside the program's level range 1..${maxDisplayOrder}`,
        );
      }
    }

    const franchiseeId = (franchise as any).franchiseeId as number | undefined;
    if (franchiseeId == null) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Selected franchise has no franchisee assigned",
      );
    }

    const email = dto.ci.email.trim().toLowerCase();

    // ----- Transaction -----
    let pendingCredentialsEvent: CourseInstructorCredentialsIssuedEvent | null =
      null;
    let pendingApprovedEvent: CourseInstructorApprovedEvent | null = null;
    let createdPlanItems: CreatedPlanItem[] = [];

    const result = await this.transactions.run(async (t) => {
      // 1. Create the CI directly in Approved state with credentials issued —
      //    course-instructor owns the insert (roll allocation, code, hashing).
      const franchiseStateCode = (franchise as any).stateCode as string | null;
      const stateCode =
        franchiseStateCode ??
        resolveStateCode((franchise as any).state as string);

      const created = await this.ciService.createApprovedExisting(
        {
          franchiseId: dto.franchiseId,
          programId: dto.programId,
          programCode,
          stateCode,
          name: dto.ci.name.trim(),
          dob: dto.ci.dob,
          phone: dto.ci.phone.trim(),
          email,
          address: dto.ci.address.trim(),
          city: dto.ci.city.trim(),
          bloodGroup: dto.ci.bloodGroup,
          education: dto.ci.education.trim(),
          occupation: dto.ci.occupation.trim(),
          reference: dto.ci.reference.trim(),
          createdBy: admin.sub,
        },
        { transaction: t },
      );
      const instructorId = created.id;
      const instructorCode = created.instructorCode;

      // 2. Back-sign the CI agreement via entity transitions (creates APPROVED,
      //    signs both parties at the historical date), then promote to ACTIVE.
      const agreement = await this.agreements.createBackSignedAgreement(
        {
          kind: AgreementKind.CI,
          franchiseId: dto.franchiseId,
          franchiseeId,
          programId: dto.programId,
          courseInstructorId: instructorId,
          title: `Course Instructor Agreement ${instructorCode}`,
          terms: {
            version: 1,
            ciShare: null,
            trainingPlan: (dto.receivables ?? []).map((r, i) => ({
              order: i + 1,
              label: r.label?.trim() || `Receivable ${i + 1}`,
              levelFrom: r.levelFrom,
              levelTo: r.levelTo,
              fee: r.fee,
              trainingLevelIds: [],
            })),
          },
          tenure: dto.tenure,
          signedAt: new Date(dto.agreementSignedAt),
          createdBy: admin.sub,
        },
        t,
      );
      await this.agreements.activateBackfilled(
        agreement.id,
        t,
        new Date(dto.agreementSignedAt),
      );

      // 2b. Build the receivable plan from the agreement's trainingPlan terms
      //     inside the same transaction (the ISSUED event carries backfill=true,
      //     so no plan is auto-created by the issuance listener). The agreement
      //     row is uncommitted, so hand createPlanFromTerms the flat record
      //     shape inline instead of re-reading it.
      const ciTerms = agreement.terms as CiTerms;
      if (ciTerms.trainingPlan?.length) {
        const plan = await this.receivablesReads.createPlanFromTerms(
          {
            id: agreement.id,
            kind: agreement.kind,
            origin: agreement.origin,
            status: agreement.status,
            franchiseId: agreement.franchiseId,
            franchiseeId: agreement.franchiseeId,
            programId: agreement.programId,
            courseInstructorId: agreement.courseInstructorId,
            trainingPlan: ciTerms.trainingPlan,
            installment: null,
            franchiseFee: null,
            installmentMonths: null,
            downPayment: null,
            gstFranchiseFee: null,
          } as Parameters<ReceivablesReadFacade["createPlanFromTerms"]>[0],
          { transaction: t },
        );
        createdPlanItems = (plan?.items ?? []).map((item) => ({
          id: item.id,
          sortOrder: item.sortOrder,
          status: item.status,
          metadata: item.metadata ?? null,
        }));
      }

      // 3. Credentials were issued inside createApprovedExisting; the email
      //    rides the bare event pipeline post-commit (plaintext never
      //    persists in an outbox row).
      pendingCredentialsEvent = new CourseInstructorCredentialsIssuedEvent(
        instructorId,
        instructorCode,
        email,
        created.plainPassword,
        true,
      );

      pendingApprovedEvent = new CourseInstructorApprovedEvent(
        instructorId,
        instructorCode,
        dto.ci.name.trim(),
        email,
        dto.franchiseId,
        franchiseeId,
        dto.programId,
        dto.tenure,
      );

      return {
        courseInstructorId: instructorId,
        instructorCode,
        agreementId: agreement.id,
      };
    });

    // ----- Post-commit event publishing -----
    if (pendingCredentialsEvent) {
      await this.events.publish(
        DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
        pendingCredentialsEvent,
      );
    }
    if (pendingApprovedEvent) {
      await this.outbox.publish({
        eventName: DomainEvent.COURSE_INSTRUCTOR_APPROVED,
        aggregateName: "course-instructor",
        aggregateId: result.courseInstructorId,
        payload: pendingApprovedEvent as unknown as Record<string, unknown>,
      });
    }

    // ----- Post-commit receivable settlement (historical back-fill) -----
    // The plan itself was created inside the transaction; settlements run here
    // because recordManualPayment opens its own transaction and its
    // ITEM_SETTLED emission drives the ci-training unlock listener, which
    // needs the committed CI row. dto.receivables[i] maps to the plan item
    // with sortOrder === i + 1.
    if (dto.receivables?.length && createdPlanItems.length) {
      for (let i = 0; i < dto.receivables.length; i++) {
        const item = createdPlanItems.find((it) => it.sortOrder === i + 1);
        if (!item) continue;
        if (item.status === "waived") {
          // Zero-fee rows are born waived; their ITEM_SETTLED fired inside the
          // transaction, before the CI row was visible to the unlock listener.
          // Unlock directly instead (idempotent) — mid-transaction outbox
          // dispatch limitation.
          await this.ciTraining.unlockLevelsFromSettlement({
            courseInstructorId: result.courseInstructorId,
            receivableItemId: item.id,
            metadata: item.metadata as {
              levelFrom?: number;
              levelTo?: number;
            } | null,
          });
          continue;
        }
        if (dto.receivables[i].paid) {
          // Real money trail: billing payment row + item settlement +
          // ITEM_SETTLED (unlocks the covered levels via the listener).
          await this.receivablesReads.recordManualPayment({
            itemId: item.id,
            paidAt: new Date(dto.agreementSignedAt),
            mode: "admin-backfill",
            reference: null,
            adminId: admin.sub,
          });
        }
      }
    }

    if (dto.completedThrough != null) {
      await this.ciTraining.adminForceSetCompletion({
        instructorId: result.courseInstructorId,
        admin,
        completedThrough: dto.completedThrough,
      });
    }

    return result;
  }
}
