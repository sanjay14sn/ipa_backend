import { Injectable } from "@nestjs/common";
import { randomBytes } from "crypto";
import * as bcrypt from "bcrypt";
import { addMonths } from "date-fns";
import { Transaction } from "@sequelize/core";
import { TransactionService } from "@infra/database/transaction.service";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FranchiseeCredentialsIssuedEvent } from "@shared/events/domain-events.classes";
import { ErrorException } from "@shared/errors/error-exception";
import { AgreementType, PaymentType } from "@shared/enums/domain.enums";
import { uuidv7 } from "uuidv7";
import { buildFranchiseCode } from "@shared/ids/entity-codes";
import { resolveStateCode, resolveDistrictCode } from "@shared/ids/state-district-codes";
import { CounterRepository } from "@shared/ids/counter.repository";
import { AgreementEntity } from "@contracting/domain/entities/agreement.entity";
import { ProgramReadRepository } from "@franchise-network/infrastructure/repositories/program-read.repository";
import { AdminRepository } from "@platform-admin/infrastructure/repositories/admin.repository";
import { AdminFranchiseSetupRepository } from "../../infrastructure/repositories/admin-franchise-setup.repository";
import { applyGstToFranchiseFee } from "@billing/application/services/gst.util";
import {
  PriorPaymentDto,
  ProgramSetupDto,
  SetupExistingFranchiseDto,
  SetupExistingFranchiseResult,
} from "../dto/setup-existing-franchise.dto";

interface ResolvedFranchisee {
  id: number;
  name: string;
  email: string;
  isNew: boolean;
  plainPassword: string | null;
}

@Injectable()
export class AdminFranchiseSetupService {
  constructor(
    private readonly repo: AdminFranchiseSetupRepository,
    private readonly transactions: TransactionService,
    private readonly events: EventPublisher,
    private readonly programReads: ProgramReadRepository,
    private readonly adminRepo: AdminRepository,
    private readonly counters: CounterRepository,
  ) {}

  /** Lightweight list for dropdown pickers — id + name + email only. */
  async listFranchisees(): Promise<
    { id: number; name: string; email: string }[]
  > {
    return this.repo.listAllFranchisees();
  }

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
    const districtCode = resolveDistrictCode(dto.franchise.state, dto.franchise.city);

    let pendingCredentials: FranchiseeCredentialsIssuedEvent | null = null;

    const result = await this.transactions.run(async (t) => {
      const franchiseId = uuidv7();
      const fe = await this.resolveFranchisee(dto, t);

      const nameTaken = await this.repo.findFranchiseByName(
        dto.franchise.name.trim(),
        { transaction: t },
      );
      if (nameTaken) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Franchise name already exists",
        );
      }

      const districtRoll = await this.counters.allocate('franchise:district', `${stateCode}/${districtCode}`, t);
      const franchiseRoll = await this.counters.allocate('franchise:global', 'ALL', t);
      const franchiseCode = buildFranchiseCode({ stateCode, districtCode, districtRoll, franchiseRoll });

      await this.repo.createFranchise(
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
        { transaction: t },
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
          throw new ErrorException("BAD_REQUEST", `Program ${p.programId}: invalid paidAt`);
        }
        if (t > Date.now()) {
          throw new ErrorException("BAD_REQUEST", `Program ${p.programId}: paidAt cannot be in the future`);
        }
      }
      if (p.installmentEnabled && p.emi) {
        for (const pp of p.emi.priorPayments) {
          const t = new Date(pp.paidAt).getTime();
          if (Number.isNaN(t)) {
            throw new ErrorException("BAD_REQUEST", `Program ${p.programId}: invalid paidAt`);
          }
          if (t > Date.now()) {
            throw new ErrorException("BAD_REQUEST", `Program ${p.programId}: paidAt cannot be in the future`);
          }
        }
      }
      if (!p.installmentEnabled && p.lumpSum?.lumpSumPayment) {
        const t = new Date(p.lumpSum.lumpSumPayment.paidAt).getTime();
        if (Number.isNaN(t)) {
          throw new ErrorException("BAD_REQUEST", `Program ${p.programId}: invalid paidAt`);
        }
        if (t > Date.now()) {
          throw new ErrorException("BAD_REQUEST", `Program ${p.programId}: paidAt cannot be in the future`);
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
      const existing = await this.repo.findFranchiseeById(
        dto.franchisee.franchiseeId!,
        { transaction: t },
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

    const input = dto.franchisee.newFranchisee!;
    const email = input.email.trim().toLowerCase();
    const phone = input.phone.trim();

    const dupEmail = await this.repo.findFranchiseeByEmail(email, {
      transaction: t,
    });
    if (dupEmail) {
      throw new ErrorException(
        "BAD_REQUEST",
        "An account with this email already exists",
      );
    }
    const dupPhone = await this.repo.findFranchiseeByPhone(phone, {
      transaction: t,
    });
    if (dupPhone) {
      throw new ErrorException(
        "BAD_REQUEST",
        "An account with this phone already exists",
      );
    }

    const plainPassword = randomBytes(12).toString("hex");
    const passwordHash = await bcrypt.hash(plainPassword, 10);

    const row = await this.repo.createFranchisee(
      {
        name: input.name.trim(),
        dob: input.dob.slice(0, 10),
        bloodGroup: input.bloodGroup?.trim() || null,
        communicationAddress: input.communicationAddress.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        pincode: input.pincode.trim(),
        phone,
        email,
        education: input.education?.trim() || null,
        occupation: input.occupation?.trim() || null,
        reference: input.reference?.trim() || null,
        passwordHash,
      },
      { transaction: t },
    );

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      isNew: true,
      plainPassword,
    };
  }

  private grossPayment(netAmount: number, gstInclusive: boolean | null | undefined) {
    return applyGstToFranchiseFee(netAmount, gstInclusive);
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
    const agreementType = isPrimaryProgram
      ? AgreementType.NEW_FRANCHISE
      : AgreementType.NEW_PROGRAM;

    // Back-fill scenario: admin provides the historical signing date per
    // program. expiresAt is null at creation and derived in markSignedInternal
    // when useExistingSignature() is called with the historical signedAt.
    const signedAt = new Date(program.signedAt);

    // Domain-valid construction: Approved -> sign. Final transition to Valid
    // happens AFTER we know the payment id (lump-sum) or after the initial
    // receivable item is paid (installment), so we set it explicitly on the
    // entity before INSERT.
    const approved = AgreementEntity.createApproved({
      type: agreementType,
      franchiseId,
      franchiseeId,
      programId: program.programId,
      title: `Agreement for program ${program.programId}`,
      tenure: program.terms.tenure,
      expiresAt: null,
      franchiseFee: program.terms.franchiseFee,
      monthlyFee: program.terms.monthlyFee,
      materialCost: program.terms.materialCost,
      kitCost: program.terms.kitCost,
      royalty: program.terms.royalty,
      ciShare: program.terms.ciShare,
      franchiseShare: program.terms.franchiseShare,
      gstFranchiseFee: program.terms.gstFranchiseFee,
      gstRoyalty: program.terms.gstRoyalty,
      gstMaterialCost: program.terms.gstMaterialCost,
      installment,
      materialsDispatched,
      createdBy: adminId,
    });
    const signed = approved.useExistingSignature(
      franchiseeId,
      adminId,
      signedAt,
    );

    // Insert as Approved+signed=true; we'll update status to Valid below when
    // the payment(s) are linked. This keeps the entity transitions legal at
    // each step.
    const agreementRow = await this.repo.createAgreement(signed, {
      transaction: t,
    });
    const agreementId = agreementRow.id;

    // Record any "already received" payments (the new Paid section). These
    // FranchiseePayment rows are linked to the agreement but NOT matched to
    // any receivable item — the receivable plan below is sized to cover only
    // the unpaid remainder.
    //
    // `firstPaymentId` tracks the first FranchiseePayment row created in the
    // entire setupProgram() run (advance, lump, or prior). It becomes
    // `agreement.paymentId` at the end so the agreement always has a single
    // source-of-truth payment reference regardless of installment vs lump-sum.
    let advanceSum = 0;
    let firstPaymentId: number | null = null;
    for (const ap of program.advancePayments ?? []) {
      const apBreakdown = this.grossPayment(Number(ap.amount), program.terms.gstFranchiseFee);
      const payment = await this.repo.createFranchiseePayment(
        {
          franchiseeId,
          franchiseId,
          agreementId,
          type: PaymentType.FRANCHISE_FEE,
          amount: apBreakdown.payable,
          paidAt: new Date(ap.paidAt),
          method: ap.mode,
          reference: ap.reference ?? null,
          gst: apBreakdown.inclusive ? undefined : { enteredPrincipal: apBreakdown.base, gstAmount: apBreakdown.gst },
        },
        { transaction: t },
      );
      advanceSum += Number(ap.amount) || 0;
      if (firstPaymentId === null) firstPaymentId = payment.id;
    }

    if (!installment) {
      const lump = program.lumpSum?.lumpSumPayment;
      if (lump) {
        const lumpBreakdown = this.grossPayment(Number(lump.amount), program.terms.gstFranchiseFee);
        const payment = await this.repo.createFranchiseePayment(
          {
            franchiseeId,
            franchiseId,
            agreementId,
            type: PaymentType.FRANCHISE_FEE,
            amount: lumpBreakdown.payable,
            paidAt: new Date(lump.paidAt),
            method: lump.mode,
            reference: lump.reference ?? null,
            gst: lumpBreakdown.inclusive ? undefined : { enteredPrincipal: lumpBreakdown.base, gstAmount: lumpBreakdown.gst },
          },
          { transaction: t },
        );
        if (firstPaymentId === null) firstPaymentId = payment.id;
      }
      if (firstPaymentId !== null) {
        await this.repo.setAgreementPaymentId(agreementId, firstPaymentId, {
          transaction: t,
        });
        await this.repo.updateAgreementStatusToValid(agreementId, {
          transaction: t,
        });
      }
      return { agreementId, planId: null };
    }

    // Installment path: create template + plan + items, then apply prior payments.
    // Receivable plan principal covers ONLY the unpaid remainder — any advance
    // payments above have already been recorded against the agreement.
    const emi = program.emi!;
    const remainingPrincipal = Number(program.terms.franchiseFee) - advanceSum;
    const { plan, itemIds } = await this.repo.createReceivableTemplateAndPlan(
      {
        sourceDraftId: `admin-setup-${franchiseId}-${program.programId}`,
        franchiseId,
        franchiseeId,
        franchiseFeePrincipal: remainingPrincipal,
        downPaymentAmount:
          emi.downPaymentAmount > 0 ? emi.downPaymentAmount : null,
        installmentMonths: emi.installmentMonths,
        agreementId,
        sourceId: `agreement:${agreementId}`,
        gstInclusive: program.terms.gstFranchiseFee ?? null,
      },
      { transaction: t },
    );

    const planProps = plan.toProps();
    let anchorPaidAt: Date | null = planProps.anchorPaidAt;

    const itemsByMatch = new Map<string, number>();
    for (const itemProps of planProps.items) {
      const key = this.matchKey(
        itemProps.kind,
        itemProps.sequenceNumber ?? null,
      );
      const persistedId = itemIds.find(
        (i) => i.sortOrder === itemProps.sortOrder,
      )?.id;
      if (persistedId != null) itemsByMatch.set(key, persistedId);
    }

    const paidItemIds = new Set<number>();
    for (const pp of emi.priorPayments) {
      const key = this.matchKey(
        pp.matches.kind,
        pp.matches.sequenceNumber ?? null,
      );
      const itemId = itemsByMatch.get(key);
      if (!itemId) {
        throw new ErrorException(
          "BAD_REQUEST",
          `Program ${program.programId}: no receivable item matches ${key}`,
        );
      }

      const ppBreakdown = this.grossPayment(Number(pp.amount), program.terms.gstFranchiseFee);
      const paymentRow = await this.repo.createFranchiseePayment(
        {
          franchiseeId,
          franchiseId,
          agreementId,
          type: PaymentType.FRANCHISE_FEE,
          amount: ppBreakdown.payable,
          paidAt: new Date(pp.paidAt),
          method: pp.mode,
          reference: pp.reference ?? null,
          gst: ppBreakdown.inclusive ? undefined : { enteredPrincipal: ppBreakdown.base, gstAmount: ppBreakdown.gst },
        },
        { transaction: t },
      );
      if (firstPaymentId === null) firstPaymentId = paymentRow.id;

      await this.repo.linkPaymentToReceivableItem(paymentRow.id, itemId, {
        transaction: t,
      });

      await this.repo.updateReceivableItem(
        itemId,
        {
          status: "paid",
          paidAt: new Date(pp.paidAt),
          paymentId: paymentRow.id,
        },
        { transaction: t },
      );

      paidItemIds.add(itemId);

      const isInitial = planProps.initialPayableItemId === itemId;
      if (isInitial && !anchorPaidAt) anchorPaidAt = new Date(pp.paidAt);
    }

    // Optional explicit due-date schedule. When the admin provides a
    // firstDueDate, set every unpaid installment's dueAt to
    // firstDueDate + i months (i = 0 for the first installment) and
    // override anchorPaidAt to signedAt so the aggregate's auto-anchor on
    // first payment doesn't overwrite our explicit dates. Plan standing
    // stays "awaiting-initial-payment" until the first item is actually
    // paid (the aggregate's evaluate() gates standing on item status, not
    // on anchorPaidAt — see receivable-plan.aggregate.ts:285).
    if (emi.firstDueDate) {
      const firstDue = new Date(emi.firstDueDate);
      let installmentIndex = 0;
      for (const itemProps of planProps.items) {
        if (itemProps.kind !== "installment") continue;
        const itemId = itemIds.find(
          (i) => i.sortOrder === itemProps.sortOrder,
        )?.id;
        if (!itemId || paidItemIds.has(itemId)) continue;
        await this.repo.updateReceivableItem(
          itemId,
          { dueAt: addMonths(firstDue, installmentIndex) },
          { transaction: t },
        );
        installmentIndex += 1;
      }
      if (!anchorPaidAt) anchorPaidAt = signedAt;
    }

    const totalItems = itemIds.length;
    const allPaid = paidItemIds.size >= totalItems;
    let standing: string;
    let completedAt: Date | null = null;
    if (allPaid) {
      standing = "completed";
      completedAt = new Date();
    } else if (paidItemIds.size > 0) {
      // At least the initial item was paid via priorPayments → plan is current.
      standing = "current";
    } else {
      // No items paid yet (regardless of whether anchorPaidAt was pre-set for
      // explicit due dates) → franchisee remains restricted until first payment.
      standing = "awaiting-initial-payment";
    }
    await this.repo.updateReceivablePlanStanding(
      planProps.id,
      { standing, anchorPaidAt, completedAt },
      { transaction: t },
    );

    // Promote the agreement to Valid once the initial payable is paid OR
    // when advance payments arrived against the agreement (money has been
    // received even if no specific receivable item was matched yet).
    // In both cases, set `agreement.paymentId` to the first payment created
    // (advance OR prior) so the agreement carries a single primary-payment
    // reference for admin views and audit trails.
    const shouldActivate = anchorPaidAt != null || firstPaymentId !== null;
    if (shouldActivate) {
      if (firstPaymentId !== null) {
        await this.repo.setAgreementPaymentId(agreementId, firstPaymentId, {
          transaction: t,
        });
      }
      await this.repo.updateAgreementStatusToValid(agreementId, {
        transaction: t,
      });
    }

    return { agreementId, planId: planProps.id };
  }

  private matchKey(kind: string, sequenceNumber: number | null): string {
    if (kind === "installment") return `installment:${sequenceNumber ?? ""}`;
    return kind;
  }
}
