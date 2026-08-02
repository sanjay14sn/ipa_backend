import { Injectable, Inject, Logger, forwardRef } from "@nestjs/common";
import { addMonths } from "date-fns";
import { TransactionService } from "@infra/database/transaction.service";
import {
  AgreementKind,
  PaymentType,
  UnpaidItemsPolicy,
} from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import {
  PaymentCapturedEvent,
  ReceivablesAgreementHoldAppliedEvent,
  ReceivablesAgreementHoldClearedEvent,
  ReceivablesInitialPayableCollectedEvent,
  ReceivablesInstallmentOverdueEvent,
  ReceivablesItemSettledEvent,
  ReceivablesInstallmentReminderRequestedEvent,
} from "@shared/events/domain-events.classes";
import { ContractingReadFacade } from "../../../contracting/application/services/contracting-read.facade";
import { BillingCommandFacade } from "../../../billing/application/facades/billing-command.facade";
import { calendarDayDiffInTimeZone } from "../../domain/value-objects/receivable-cycle-policy.value-object";
import {
  CarriedItemInput,
  ReceivablePlanAggregate,
  ReceivablePlanProps,
} from "../../domain/entities/receivable-plan.aggregate";
import { ReceivableItemProps } from "../../domain/entities/receivable-item.entity";
import { ReceivablePlanRepository } from "../../infrastructure/repositories/receivable-plan.repository";
import { ReceivableActionRepository } from "../../infrastructure/repositories/receivable-action.repository";
import {
  ReceivableCompactSummaryDto,
  ReceivableFranchiseeSummaryDto,
  ReceivableInstallmentSummaryDto,
  ReceivableSummaryItemDto,
} from "../dto/receivable-summary.dto";
import {
  ReceivableAccessForbiddenError,
  InvalidReceivablePlanStateError,
  ReceivableItemNotFoundError,
  ReceivableItemSequenceLockedError,
  ReceivablePlanFrozenError,
  ReceivablePlanNotFoundError,
  ReceivablePlanImmutableError,
  TrainingPlanImmutableError,
} from "../../receivables.errors";
import { ReceivablesEventEmitter } from "./receivables.emitter";
import type { Transaction } from "@sequelize/core";

/** The flat agreement record shape returned by the contracting facade. */
type AgreementRecord = Awaited<
  ReturnType<ContractingReadFacade["getAgreementById"]>
>;

type TrainingPlanRowInput = {
  order: number;
  label: string;
  levelFrom: number;
  levelTo: number;
  fee: number;
  trainingLevelIds?: {
    id: number;
    name: string;
    code: string;
    displayOrder: number;
  }[];
};

@Injectable()
export class ReceivablePlanService {
  private readonly logger = new Logger(ReceivablePlanService.name);

  constructor(
    private readonly plans: ReceivablePlanRepository,
    private readonly actions: ReceivableActionRepository,
    @Inject(forwardRef(() => ContractingReadFacade))
    private readonly contracting: ContractingReadFacade,
    @Inject(forwardRef(() => BillingCommandFacade))
    private readonly billing: BillingCommandFacade,
    private readonly events: ReceivablesEventEmitter,
    private readonly transactions: TransactionService,
  ) {}

  private money(amount: number) {
    return Number(Number(amount).toFixed(2));
  }

  /** Parties resolve through the agreement — the plan carries only agreementId. */
  private async agreementFor(agreementId: number): Promise<AgreementRecord> {
    return this.contracting.getAgreementById(agreementId);
  }

  private itemSettledEvent(
    plan: ReturnType<ReceivablePlanAggregate["toProps"]>,
    item: ReceivableItemProps,
    agreement: AgreementRecord,
    settlement: "paid" | "waived",
    paymentId: number | null,
    settledAt: Date,
  ) {
    return new ReceivablesItemSettledEvent(
      plan.id,
      item.id,
      plan.agreementId,
      agreement.kind,
      agreement.franchiseId,
      agreement.franchiseeId ?? null,
      agreement.courseInstructorId ?? null,
      item.kind,
      settlement,
      paymentId,
      item.sequenceNumber,
      item.sortOrder,
      item.metadata ?? null,
      settledAt,
    );
  }

  // ── summaries ──────────────────────────────────────────────────────────────

  private toSummaryItem(
    item: ReturnType<ReceivablePlanAggregate["toProps"]>["items"][number],
  ): ReceivableSummaryItemDto {
    return {
      receivableItemId: item.id,
      label: item.label,
      kind: item.kind,
      sequenceNumber: item.sequenceNumber,
      // `amount` kept on the wire = pre-GST principal (billing re-applies GST).
      amount: Number(item.principalAmount),
      principalAmount: Number(item.principalAmount),
      gstAmount: Number(item.gstAmount),
      payableAmount: Number(item.payableAmount),
      isGstInclusive: Boolean(item.isGstInclusive),
      status: item.status,
      dueAt: item.dueAt,
      paidAt: item.paidAt,
      paymentId: item.paymentId,
      waivedAt: item.waivedAt ?? null,
      waivedBy: item.waivedBy ?? null,
      waiveReason: item.waiveReason ?? null,
      isInitialPayable: item.isInitialPayable,
      sortOrder: item.sortOrder,
      metadata: item.metadata ?? null,
    };
  }

  private buildAgreementPaymentSummary(
    plan: ReceivablePlanAggregate | null,
    party: { franchiseId: string; franchiseeId: number | null },
  ): ReceivableInstallmentSummaryDto | null {
    if (!plan) return null;
    const props = plan.toProps();
    const initial = plan.initialPayableItem();
    const items = props.items
      .slice()
      .filter((item) => item.status !== "cancelled")
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((item) => this.toSummaryItem(item));
    const paidItems = items.filter((item) => item.paidAt);
    const unpaidItems = items.filter(
      (item) => !item.paidAt && item.status !== "waived",
    );
    const overdueItems = unpaidItems.filter(
      (item) => item.status === "overdue",
    );
    const nextDue = unpaidItems
      .filter((item) => item.dueAt)
      .sort((left, right) => {
        const leftAt = left.dueAt?.getTime() ?? 0;
        const rightAt = right.dueAt?.getTime() ?? 0;
        return leftAt - rightAt;
      })[0];
    const downPayment =
      items.find((item) => item.kind === "down-payment") ?? null;
    const installments = items.filter(
      (item) => item.kind !== "down-payment",
    );
    const initialProps = initial?.toProps();
    const initialPayableItem =
      initialProps == null ? null : this.toSummaryItem(initialProps);
    const paidAmount = this.money(
      paidItems.reduce((sum, item) => sum + Number(item.amount), 0),
    );
    const outstandingAmount = this.money(
      unpaidItems.reduce((sum, item) => sum + Number(item.amount), 0),
    );
    const overdueAmount = this.money(
      overdueItems.reduce((sum, item) => sum + Number(item.amount), 0),
    );
    const downPaymentAmount = this.money(Number(downPayment?.amount ?? 0));
    const installmentPrincipal = this.money(
      installments.reduce((sum, item) => sum + Number(item.amount), 0),
    );
    const principal = this.money(downPaymentAmount + installmentPrincipal);

    const gstAmount = this.money(
      items.reduce((sum, item) => sum + Number(item.gstAmount ?? 0), 0),
    );
    const payableAmount = this.money(
      items.reduce(
        (sum, item) => sum + Number(item.payableAmount ?? item.amount),
        0,
      ),
    );
    const gstPaidAmount = this.money(
      paidItems.reduce((sum, item) => sum + Number(item.gstAmount ?? 0), 0),
    );
    const payablePaidAmount = this.money(
      paidItems.reduce(
        (sum, item) => sum + Number(item.payableAmount ?? item.amount),
        0,
      ),
    );
    const gstOutstandingAmount = this.money(
      unpaidItems.reduce((sum, item) => sum + Number(item.gstAmount ?? 0), 0),
    );
    const payableOutstandingAmount = this.money(
      unpaidItems.reduce(
        (sum, item) => sum + Number(item.payableAmount ?? item.amount),
        0,
      ),
    );
    const gstOverdueAmount = this.money(
      overdueItems.reduce((sum, item) => sum + Number(item.gstAmount ?? 0), 0),
    );
    const payableOverdueAmount = this.money(
      overdueItems.reduce(
        (sum, item) => sum + Number(item.payableAmount ?? item.amount),
        0,
      ),
    );

    return {
      planId: props.id,
      agreementId: props.agreementId,
      franchiseId: party.franchiseId,
      franchiseeId: party.franchiseeId,
      standing: props.standing,
      scheduleMode: props.scheduleMode,
      holdReason: props.holdReason,
      cycleDay: props.cycleDay,
      shortMonthThresholdDays: props.shortMonthThresholdDays,
      anchorPaidAt: props.anchorPaidAt,
      principal,
      totals: {
        principal,
        downPayment: downPaymentAmount,
        installmentPrincipal,
        paidAmount,
        outstandingAmount,
        overdueAmount,
        installmentCount: installments.length,
        paidItemCount: paidItems.length,
        outstandingItemCount: unpaidItems.length,
        gstAmount,
        payableAmount,
        gstPaidAmount,
        payablePaidAmount,
        gstOutstandingAmount,
        payableOutstandingAmount,
        gstOverdueAmount,
        payableOverdueAmount,
      },
      initialPayableItem,
      nextDueItem: nextDue ?? null,
      downPayment,
      installments,
      items,
    };
  }

  private buildCompactSummary(
    summary: ReceivableInstallmentSummaryDto | null,
  ): ReceivableCompactSummaryDto {
    if (!summary) {
      return {
        hasPlan: false,
        planId: null,
        agreementId: null,
        franchiseId: null,
        standing: null,
        holdReason: null,
        paidAmount: 0,
        outstandingAmount: 0,
        overdueAmount: 0,
        nextDueAt: null,
        nextDueAmount: null,
        initialPayableLabel: null,
        gstAmount: 0,
        payablePaidAmount: 0,
        payableOutstandingAmount: 0,
        installmentCount: 0,
        paidItemCount: 0,
      };
    }
    return {
      hasPlan: true,
      planId: summary.planId,
      agreementId: summary.agreementId,
      franchiseId: summary.franchiseId,
      standing: summary.standing,
      holdReason: summary.holdReason,
      paidAmount: summary.totals.paidAmount,
      outstandingAmount: summary.totals.outstandingAmount,
      overdueAmount: summary.totals.overdueAmount,
      nextDueAt: summary.nextDueItem?.dueAt ?? null,
      nextDueAmount: summary.nextDueItem?.amount ?? null,
      initialPayableLabel: summary.initialPayableItem?.label ?? null,
      gstAmount: summary.totals.gstAmount,
      payablePaidAmount: summary.totals.payablePaidAmount,
      payableOutstandingAmount: summary.totals.payableOutstandingAmount,
      installmentCount: summary.totals.installmentCount,
      paidItemCount: summary.totals.paidItemCount,
    };
  }

  private buildFranchiseeSummary(
    summary: ReceivableInstallmentSummaryDto | null,
  ): ReceivableFranchiseeSummaryDto {
    const compact = this.buildCompactSummary(summary);
    return {
      ...compact,
      initialPayableItem: summary?.initialPayableItem ?? null,
      nextDueItem: summary?.nextDueItem ?? null,
      paymentHistoryCount:
        summary?.items.filter((item) => item.paidAt != null).length ?? 0,
    };
  }

  // ── plan creation (terms-driven) ───────────────────────────────────────────

  /**
   * AGREEMENT_ISSUED -> plan. Every kind/origin: FRANCHISE/PROGRAM installment
   * terms build an anchored plan; CI trainingPlan terms build a sequential
   * plan. Backfill issuances skip (the admin-setup flow builds explicitly).
   * A RENEWAL issuance also resolves the predecessor's frozen plan per the
   * admin's carry/cancel policy (no SUPERSEDED event fires for an EXPIRED
   * predecessor — the policy rides the ISSUED event).
   */
  async ensurePlanForIssuedAgreement(event: {
    agreementId: number;
    backfill?: boolean;
    supersedesId?: number | null;
    unpaidItemsPolicy?: UnpaidItemsPolicy | null;
    cancelReason?: string | null;
  }) {
    if (event.backfill) return null;
    const existing = await this.plans.findByAgreementId(event.agreementId);
    if (existing) {
      return existing.toProps();
    }

    const agreement = await this.agreementFor(event.agreementId);
    const created = await this.createPlanFromTerms(agreement);

    if (event.supersedesId != null && event.unpaidItemsPolicy) {
      await this.resolvePredecessorPlan({
        predecessorAgreementId: event.supersedesId,
        policy: event.unpaidItemsPolicy,
        successorAgreementId: event.agreementId,
        reason: event.cancelReason ?? null,
      });
    }

    return created;
  }

  /**
   * Terms-driven plan construction — the ONE builder (issuance listener +
   * admin-setup backfill port). Joins the caller's transaction when given.
   */
  async createPlanFromTerms(
    agreement: AgreementRecord,
    opts?: { transaction?: Transaction },
  ) {
    const existing = await this.plans.findByAgreementId(agreement.id, opts);
    if (existing) return existing.toProps();

    let aggregate: ReceivablePlanAggregate | null = null;
    if (agreement.kind === AgreementKind.CI) {
      const rows = (agreement.trainingPlan ?? []) as TrainingPlanRowInput[];
      if (rows.length) {
        aggregate = ReceivablePlanAggregate.createSequentialFromTerms({
          agreementId: agreement.id,
          rows,
        });
      }
    } else if (
      agreement.installment === true &&
      agreement.franchiseFee != null &&
      agreement.installmentMonths != null &&
      Number(agreement.installmentMonths) >= 1
    ) {
      aggregate = ReceivablePlanAggregate.createAnchoredFromTerms({
        agreementId: agreement.id,
        principal: Number(agreement.franchiseFee),
        downPaymentAmount:
          agreement.downPayment != null ? Number(agreement.downPayment) : null,
        installmentMonths: Number(agreement.installmentMonths),
        installmentKind:
          agreement.origin === "RENEWAL" ? "renewal-fee" : "installment",
        gstInclusive: agreement.gstFranchiseFee ?? null,
      });
    }
    if (!aggregate) return null;

    const saved = await this.plans.createPlan(aggregate, opts);
    const props = saved.toProps();
    await this.actions.recordOnce({
      planId: props.id,
      itemId: null,
      actionType: "plan-created",
      actionKey: `plan-created:${props.id}`,
      metadata: { agreementId: agreement.id, scheduleMode: props.scheduleMode },
    });

    // Zero-fee training rows are born waived — emit their settlements so
    // ci-training unlocks the covered levels immediately.
    for (const item of props.items) {
      if (item.status === "waived") {
        await this.events.emitItemSettled(
          this.itemSettledEvent(
            props,
            item,
            agreement,
            "waived",
            null,
            item.waivedAt ?? new Date(),
          ),
        );
      }
    }
    return props;
  }

  /**
   * Contracting port: an admin edited the details of an UNSIGNED agreement
   * (contracting enforces the signature gate) inside the caller's
   * transaction. The plan the issuance listener derived from the old terms is
   * rebuilt to match the new ones — created, re-derived, or removed when the
   * edit turned the installment plan off. Refuses once any item has settled;
   * payments are signature-gated, so a settled item here means drift.
   */
  async rebuildPlanForEditedTerms(
    agreement: AgreementRecord,
    opts: { adminId: number; transaction: Transaction },
  ) {
    const t = opts.transaction;
    const existing = await this.plans.findByAgreementIdForUpdate(
      agreement.id,
      t,
    );
    if (!existing) {
      // Lump-sum → installment (or DRAFT edits, which never had a plan).
      return this.createPlanFromTerms(agreement, { transaction: t });
    }

    const props = existing.toProps();
    const touched = props.items.some(
      (item) => item.status === "paid" || item.status === "waived",
    );
    if (touched) {
      throw new ReceivablePlanImmutableError();
    }

    await this.plans.deleteItemsForPlan(props.id, { transaction: t });

    const wantsPlan =
      agreement.installment === true &&
      agreement.franchiseFee != null &&
      agreement.installmentMonths != null &&
      Number(agreement.installmentMonths) >= 1;
    if (!wantsPlan) {
      // No plan-removed action row: receivable_actions.planId is NOT NULL
      // with ON DELETE CASCADE, so an audit row cannot outlive its plan. The
      // edit itself is traceable via the agreement's updatedBy + terms.
      await this.plans.deletePlan(props.id, { transaction: t });
      return null;
    }

    const rebuilt = ReceivablePlanAggregate.createAnchoredFromTerms({
      agreementId: agreement.id,
      principal: Number(agreement.franchiseFee),
      downPaymentAmount:
        agreement.downPayment != null ? Number(agreement.downPayment) : null,
      installmentMonths: Number(agreement.installmentMonths),
      installmentKind:
        agreement.origin === "RENEWAL" ? "renewal-fee" : "installment",
      gstInclusive: agreement.gstFranchiseFee ?? null,
    });
    await this.plans.insertItems(props.id, rebuilt.toProps().items, {
      transaction: t,
    });
    const reloaded = await this.plans.findByAgreementIdForUpdate(
      agreement.id,
      t,
    );
    if (reloaded) {
      // C2/A1: the items above were deleted and re-inserted with fresh ids, but
      // the plan header still carries the old `initialPayableItemId` — there is
      // no FK on that column, so the delete does not null it. Left stale, the
      // settlement gate never recognises the first payment as the initial
      // payable and the agreement can never activate. Repoint before saving.
      await this.plans.save(
        reloaded.ensureInitialPayableId().evaluate(new Date()),
        { transaction: t },
      );
    }
    await this.actions.recordOnce({
      planId: props.id,
      itemId: null,
      actionType: "plan-replaced",
      actionKey: `plan-replaced:${props.id}:${Date.now()}`,
      metadata: { adminId: opts.adminId, agreementId: agreement.id },
    });
    return reloaded?.toProps() ?? null;
  }

  /**
   * Admin back-fill port (franchise-setup wizard): build the anchored EMI
   * plan for the UNPAID remainder of a back-signed agreement inside the
   * caller's transaction, then apply the admin-declared historical payments —
   * billing owns each FranchiseePayment insert (recordManualReceivablePayment
   * joins the transaction), receivables settles the matched items and derives
   * plan standing exactly like the old admin-setup repository did:
   * all-paid → completed; some-paid → current; none → awaiting-initial-payment.
   *
   * Deliberately NO aggregate `applySettlement` and NO settlement events:
   * back-filled installments must not auto-schedule anchor-derived due dates
   * (an explicit `firstDueDate` is the only scheduler here) and the caller
   * activates the agreement itself via `activateBackfilled`.
   */
  async createBackfillPlan(
    input: {
      agreementId: number;
      franchiseId: string;
      franchiseeId: number;
      /** Only used to keep the wizard's per-program error messages. */
      programId: number;
      /** Historical signing date — anchor fallback for explicit schedules. */
      signedAt: Date;
      /** Unpaid remainder (franchiseFee - advance payments). */
      franchiseFeePrincipal: number;
      downPaymentAmount: number | null;
      installmentMonths: number;
      /** Mirror of the agreement's gst.franchiseFee flag for the GST-aware split. */
      gstInclusive: boolean | null;
      /**
       * Explicit due date (yyyy-mm-dd) of the first unpaid installment;
       * subsequent unpaid installments follow at monthly intervals. When
       * omitted, due dates stay unscheduled until the first payment lands.
       */
      firstDueDate: string | null;
      /** Historical payments matched to plan items (amounts already grossed). */
      priorPayments: {
        amount: number;
        paidAt: Date;
        mode: string;
        reference: string | null;
        matches: { kind: string; sequenceNumber: number | null };
      }[];
      adminId: number;
    },
    opts: { transaction: Transaction },
  ): Promise<{
    planId: number;
    anchorPaidAt: Date | null;
    standing: string;
    firstPaymentId: number | null;
  }> {
    const matchKey = (kind: string, sequenceNumber: number | null) =>
      kind === "installment" ? `installment:${sequenceNumber ?? ""}` : kind;

    const aggregate = ReceivablePlanAggregate.createAnchoredFromTerms({
      agreementId: input.agreementId,
      principal: Number(input.franchiseFeePrincipal),
      downPaymentAmount: input.downPaymentAmount,
      installmentMonths: input.installmentMonths,
      gstInclusive: input.gstInclusive,
    });
    const saved = await this.plans.createPlan(aggregate, opts);
    const props = saved.toProps();

    const items = props.items.map((item) => ({ ...item }));
    const itemsByMatch = new Map<string, (typeof items)[number]>();
    for (const item of items) {
      itemsByMatch.set(matchKey(item.kind, item.sequenceNumber ?? null), item);
    }

    let anchorPaidAt: Date | null = props.anchorPaidAt;
    let firstPaymentId: number | null = null;
    const paidItemIds = new Set<number>();

    for (const pp of input.priorPayments) {
      const key = matchKey(pp.matches.kind, pp.matches.sequenceNumber ?? null);
      const item = itemsByMatch.get(key);
      if (!item) {
        throw new ErrorException(
          "BAD_REQUEST",
          `Program ${input.programId}: no receivable item matches ${key}`,
        );
      }

      const paymentId = await this.billing.recordManualReceivablePayment(
        {
          receivableItemId: item.id,
          agreementId: input.agreementId,
          franchiseId: input.franchiseId,
          franchiseeId: input.franchiseeId,
          courseInstructorId: null,
          payerType: "FRANCHISEE",
          type: PaymentType.FRANCHISE_FEE,
          amount: pp.amount,
          paidAt: pp.paidAt,
          method: pp.mode,
          reference: pp.reference,
          adminId: input.adminId,
        },
        { transaction: opts.transaction },
      );
      if (firstPaymentId === null) firstPaymentId = paymentId;

      item.status = "paid";
      item.paidAt = pp.paidAt;
      item.paymentId = paymentId;
      paidItemIds.add(item.id);

      const isInitial = props.initialPayableItemId === item.id;
      if (isInitial && !anchorPaidAt) anchorPaidAt = pp.paidAt;
    }

    // Optional explicit due-date schedule. When the admin provides a
    // firstDueDate, set every unpaid installment's dueAt to
    // firstDueDate + i months (i = 0 for the first installment) and
    // override anchorPaidAt to signedAt so the aggregate's auto-anchor on
    // first payment doesn't overwrite our explicit dates. Plan standing
    // stays "awaiting-initial-payment" until the first item is actually
    // paid (the aggregate's evaluate() gates standing on item status, not
    // on anchorPaidAt).
    if (input.firstDueDate) {
      const firstDue = new Date(input.firstDueDate);
      let installmentIndex = 0;
      for (const item of items) {
        if (item.kind !== "installment") continue;
        if (paidItemIds.has(item.id)) continue;
        item.dueAt = addMonths(firstDue, installmentIndex);
        installmentIndex += 1;
      }
      if (!anchorPaidAt) anchorPaidAt = input.signedAt;
    }

    const totalItems = items.length;
    const allPaid = paidItemIds.size >= totalItems;
    let standing: ReceivablePlanProps["standing"];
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

    await this.plans.save(
      ReceivablePlanAggregate.reconstitute({
        ...props,
        items,
        anchorPaidAt,
        standing,
        completedAt,
      }),
      opts,
    );

    return { planId: props.id, anchorPaidAt, standing, firstPaymentId };
  }

  // ── agreement lifecycle coupling ───────────────────────────────────────────

  /**
   * Shared resolution for a replaced/voided agreement's leftovers — invoked by
   * the SUPERSEDED listener (live predecessor), the VOIDED listener, and the
   * RENEWAL branch of issuance (EXPIRED predecessor; policy rides ISSUED).
   */
  async resolvePredecessorPlan(input: {
    predecessorAgreementId: number;
    policy: UnpaidItemsPolicy;
    successorAgreementId: number | null;
    reason: string | null;
  }) {
    await this.transactions.run(async (t) => {
      const predecessor = await this.plans.findByAgreementIdForUpdate(
        input.predecessorAgreementId,
        t,
      );
      if (!predecessor || predecessor.standing === "closed") {
        await this.actions.recordOnce({
          planId: predecessor?.id ?? null,
          itemId: null,
          actionType: "predecessor-resolution",
          actionKey: `predecessor-resolution:${input.predecessorAgreementId}`,
          metadata: {
            policy: input.policy,
            outcome: predecessor ? "already-closed" : "no-plan",
          },
        });
        return;
      }

      const unsettled = predecessor.unsettledItems();
      const now = new Date();

      if (
        input.policy === "carry" &&
        input.successorAgreementId != null &&
        unsettled.length
      ) {
        let successor = await this.plans.findByAgreementIdForUpdate(
          input.successorAgreementId,
          t,
        );
        if (!successor) {
          // Successor has no plan-generating terms (e.g. lump-sum renewal):
          // create a bare host plan for the carried debt.
          const bare = await this.plans.createPlan(
            ReceivablePlanAggregate.reconstitute({
              id: 0,
              agreementId: input.successorAgreementId,
              scheduleMode: predecessor.scheduleMode,
              standing: "current",
              initialPayableItemId: null,
              cycleDay: predecessor.toProps().cycleDay,
              shortMonthThresholdDays:
                predecessor.toProps().shortMonthThresholdDays,
              anchorPaidAt: now,
              holdReason: null,
              completedAt: null,
              items: [],
            }),
            { transaction: t },
          );
          successor = ReceivablePlanAggregate.reconstitute(bare.toProps());
        }

        const carried: CarriedItemInput[] = unsettled.map((item) => ({
          ...item.toProps(),
          carriedFromAgreementId: input.predecessorAgreementId,
        }));
        const withCarried = successor.prependCarriedItems(carried, now);
        // New rows have id 0 — insert them, then persist the recomputed state.
        const newItemProps = withCarried
          .toProps()
          .items.filter((item) => item.id === 0);
        const inserted = await this.plans.insertItems(
          successor.id,
          newItemProps,
          { transaction: t },
        );
        const reloaded = await this.plans.findByAgreementIdForUpdate(
          input.successorAgreementId,
          t,
        );
        if (reloaded) {
          await this.plans.save(reloaded.evaluate(now), { transaction: t });
        }
        for (const item of inserted) {
          await this.actions.recordOnce({
            planId: successor.id,
            itemId: item.id,
            actionType: "item-carried",
            actionKey: `item-carried:${item.id}`,
            metadata: {
              fromAgreementId: input.predecessorAgreementId,
              fromItemId: item.metadata?.carriedFromItemId ?? null,
            },
          });
        }
      }

      const { plan: cancelled, cancelledItems } = predecessor.cancelUnpaid(now);
      const closed = cancelled.close(now);
      await this.plans.save(closed, { transaction: t });
      for (const item of cancelledItems) {
        await this.actions.recordOnce({
          planId: predecessor.id,
          itemId: item.id,
          actionType:
            input.policy === "carry" ? "item-carried-out" : "item-cancelled",
          actionKey: `item-resolved:${item.id}`,
          metadata: {
            policy: input.policy,
            ...(input.reason ? { reason: input.reason } : {}),
            ...(input.successorAgreementId
              ? { successorAgreementId: input.successorAgreementId }
              : {}),
          },
        });
      }
    });
  }

  /** AGREEMENT_EXPIRED (no successor yet): the plan goes inert. */
  async freezePlanForAgreement(agreementId: number) {
    await this.transactions.run(async (t) => {
      const plan = await this.plans.findByAgreementIdForUpdate(agreementId, t);
      if (!plan) return;
      const frozen = plan.freeze();
      if (frozen.standing !== plan.standing) {
        await this.plans.save(frozen, { transaction: t });
        await this.actions.recordOnce({
          planId: plan.id,
          itemId: null,
          actionType: "plan-frozen",
          actionKey: `plan-frozen:${plan.id}`,
          metadata: { agreementId },
        });
      }
    });
  }

  // ── settlement ─────────────────────────────────────────────────────────────

  async handlePaymentCaptured(event: PaymentCapturedEvent) {
    if (event.receivableItemId == null) return null;

    const result = await this.transactions.run(async (t) => {
      const plan = await this.plans.findByItemIdForUpdate(
        event.receivableItemId!,
        t,
      );
      if (!plan) throw new ReceivablePlanNotFoundError();
      const item = plan.findItemById(event.receivableItemId!);
      if (!item) throw new ReceivableItemNotFoundError();
      if (item.isTerminal) {
        return {
          saved: null,
          savedItem: null,
          beforeStanding: plan.standing,
          paidAt: new Date(),
        };
      }
      const paidAt = event.paidAt ?? new Date();
      const updated = plan.applySettlement({
        itemId: event.receivableItemId!,
        type: "paid",
        paymentId: event.paymentId,
        paidAt,
      });
      const saved = await this.plans.save(updated, { transaction: t });
      if (!saved) throw new ReceivablePlanNotFoundError();
      const savedItem = saved.findItemById(event.receivableItemId!);
      if (!savedItem) throw new ReceivableItemNotFoundError();
      return {
        saved: saved.toProps(),
        savedItem: savedItem.toProps(),
        beforeStanding: plan.standing,
        paidAt,
      };
    });

    const { saved: savedPlan, savedItem, beforeStanding, paidAt } = result;
    if (!savedPlan || !savedItem) return savedPlan;

    const agreement = await this.agreementFor(savedPlan.agreementId);
    await this.events.emitItemSettled(
      this.itemSettledEvent(
        savedPlan,
        savedItem,
        agreement,
        "paid",
        event.paymentId,
        savedItem.paidAt ?? paidAt,
      ),
    );
    await this.emitInitialAndHoldTransitions(
      savedPlan,
      savedItem,
      agreement,
      beforeStanding,
      event.paymentId,
      "paid",
    );

    return savedPlan;
  }

  async waiveReceivableItem(input: {
    itemId: number;
    reason: string;
    adminId: number;
  }) {
    const { savedPlan, savedItem, beforeStanding } =
      await this.transactions.run(async (t) => {
        const plan = await this.plans.findByItemIdForUpdate(input.itemId, t);
        if (!plan) throw new ReceivablePlanNotFoundError();
        const item = plan.findItemById(input.itemId);
        if (!item) throw new ReceivableItemNotFoundError();

        const updated = plan.applySettlement({
          itemId: input.itemId,
          type: "waived",
          waivedBy: input.adminId,
          waivedAt: new Date(),
          waiveReason: input.reason,
        });
        const saved = await this.plans.save(updated, { transaction: t });
        if (!saved) throw new ReceivablePlanNotFoundError();
        const savedItem = saved.findItemById(input.itemId);
        if (!savedItem) throw new ReceivableItemNotFoundError();

        await this.actions.recordOnce({
          planId: saved.id,
          itemId: input.itemId,
          actionType: "waived",
          actionKey: `waived:${input.itemId}`,
          metadata: { reason: input.reason, waivedBy: input.adminId },
        });

        return {
          savedPlan: saved.toProps(),
          savedItem: savedItem.toProps(),
          beforeStanding: plan.standing,
        };
      });

    const agreement = await this.agreementFor(savedPlan.agreementId);
    await this.events.emitItemSettled(
      this.itemSettledEvent(
        savedPlan,
        savedItem,
        agreement,
        "waived",
        null,
        savedItem.waivedAt ?? new Date(),
      ),
    );
    // A waived initial payable activates the agreement too (parity with the
    // admin back-fill flow) — flagged intentional behavior change.
    await this.emitInitialAndHoldTransitions(
      savedPlan,
      savedItem,
      agreement,
      beforeStanding,
      null,
      "waived",
    );

    return savedPlan;
  }

  private async emitInitialAndHoldTransitions(
    savedPlan: ReturnType<ReceivablePlanAggregate["toProps"]>,
    savedItem: ReceivableItemProps,
    agreement: AgreementRecord,
    beforeStanding: string,
    paymentId: number | null,
    settlement: "paid" | "waived",
  ) {
    // C2/A1 defence in depth: a pointer that does not resolve to a live item in
    // this plan is stale, not authoritative — trusting it is what made an
    // edited agreement permanently unactivatable. Treat it as absent and fall
    // back to the item's own flag, so a stale pointer degrades to "still works"
    // instead of "franchisee has paid and is locked out with no recovery path".
    const pointer = savedPlan.initialPayableItemId;
    const pointerResolves =
      pointer != null && savedPlan.items.some((item) => item.id === pointer);
    const itemIsInitialPayable = pointerResolves
      ? pointer === savedItem.id
      : savedItem.isInitialPayable;
    if (itemIsInitialPayable && agreement.franchiseeId != null) {
      await this.events.emitInitialPayableCollected(
        new ReceivablesInitialPayableCollectedEvent(
          savedPlan.id,
          savedPlan.agreementId,
          agreement.franchiseId,
          agreement.franchiseeId,
          savedItem.id,
          paymentId,
          savedItem.paidAt ?? savedItem.waivedAt ?? new Date(),
          settlement,
        ),
      );
    }

    if (
      beforeStanding === "on-hold" &&
      savedPlan.standing !== "on-hold" &&
      agreement.franchiseeId != null
    ) {
      await this.events.emitAgreementHoldCleared(
        new ReceivablesAgreementHoldClearedEvent(
          savedPlan.id,
          savedPlan.agreementId,
          agreement.franchiseId,
          agreement.franchiseeId,
          new Date(),
        ),
      );
    }
  }

  async rescheduleReceivableItemDueDate(input: {
    itemId: number;
    dueAt: Date;
    adminId: number;
  }) {
    return this.transactions.run(async (t) => {
      const plan = await this.plans.findByItemIdForUpdate(input.itemId, t);
      if (!plan) throw new ReceivablePlanNotFoundError();
      const item = plan.findItemById(input.itemId);
      if (!item) throw new ReceivableItemNotFoundError();
      const oldDueAt = item.toProps().dueAt;
      const updated = plan.rescheduleItemDueAt(
        input.itemId,
        input.dueAt,
        new Date(),
      );
      const saved = await this.plans.save(updated, { transaction: t });
      if (!saved) throw new ReceivablePlanNotFoundError();
      await this.actions.recordOnce({
        planId: saved.id,
        itemId: input.itemId,
        actionType: "due-date-changed",
        actionKey: `due-date-changed:${input.itemId}:${Date.now()}`,
        metadata: {
          oldDueAt: oldDueAt?.toISOString() ?? null,
          newDueAt: input.dueAt.toISOString(),
          adminId: input.adminId,
        },
      });
      return saved.toProps();
    });
  }

  /**
   * Admin records an offline payment. Billing owns the FranchiseePayment
   * insert (payer/type derived from the agreement kind + item kind); the
   * receivables side settles the item against the returned payment id.
   */
  async recordManualPayment(input: {
    itemId: number;
    paidAt: Date;
    mode: string;
    reference: string | null;
    adminId: number;
  }) {
    const { savedPlan, savedItem, beforeStanding, paymentId, agreement } =
      await this.transactions.run(async (t) => {
        const plan = await this.plans.findByItemIdForUpdate(input.itemId, t);
        if (!plan) throw new ReceivablePlanNotFoundError();
        const item = plan.findItemById(input.itemId);
        if (!item) throw new ReceivableItemNotFoundError();
        const itemProps = item.toProps();
        if (item.isTerminal) {
          throw new InvalidReceivablePlanStateError(
            `Item is already ${itemProps.status}`,
          );
        }
        if (input.paidAt > new Date()) {
          throw new InvalidReceivablePlanStateError(
            "paidAt cannot be in the future",
          );
        }

        const agreement = await this.agreementFor(plan.agreementId);
        const isCi = agreement.kind === AgreementKind.CI;
        const paymentId = await this.billing.recordManualReceivablePayment(
          {
            receivableItemId: itemProps.id,
            agreementId: plan.agreementId,
            franchiseId: agreement.franchiseId,
            franchiseeId: agreement.franchiseeId ?? null,
            courseInstructorId: agreement.courseInstructorId ?? null,
            payerType: isCi ? "COURSE_INSTRUCTOR" : "FRANCHISEE",
            type: isCi
              ? PaymentType.CI_TRAINING_FEE
              : itemProps.kind === "renewal-fee"
                ? PaymentType.RENEWAL_FEE
                : PaymentType.FRANCHISE_FEE,
            amount: itemProps.payableAmount,
            paidAt: input.paidAt,
            method: input.mode,
            reference: input.reference,
            adminId: input.adminId,
          },
          { transaction: t },
        );

        const updated = plan.applySettlement({
          itemId: input.itemId,
          type: "paid",
          paymentId,
          paidAt: input.paidAt,
        });
        const saved = await this.plans.save(updated, { transaction: t });
        if (!saved) throw new ReceivablePlanNotFoundError();
        const savedItem = saved.findItemById(input.itemId);
        if (!savedItem) throw new ReceivableItemNotFoundError();

        await this.actions.recordOnce({
          planId: saved.id,
          itemId: input.itemId,
          actionType: "manual-payment",
          actionKey: `manual-payment:${input.itemId}:${Date.now()}`,
          metadata: {
            paymentId,
            paidAt: input.paidAt.toISOString(),
            mode: input.mode,
            adminId: input.adminId,
          },
        });

        return {
          savedPlan: saved.toProps(),
          savedItem: savedItem.toProps(),
          beforeStanding: plan.standing,
          paymentId,
          agreement,
        };
      });

    await this.events.emitItemSettled(
      this.itemSettledEvent(
        savedPlan,
        savedItem,
        agreement,
        "paid",
        paymentId,
        savedItem.paidAt ?? input.paidAt,
      ),
    );
    await this.emitInitialAndHoldTransitions(
      savedPlan,
      savedItem,
      agreement,
      beforeStanding,
      paymentId,
      "paid",
    );

    return savedPlan;
  }

  // ── reads ──────────────────────────────────────────────────────────────────

  async getAgreementPaymentSummary(agreementId: number, franchiseeId: number) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    if (!plan) return this.buildFranchiseeSummary(null);
    const agreement = await this.agreementFor(agreementId);
    return this.buildFranchiseeSummary(
      this.buildAgreementPaymentSummary(plan, {
        franchiseId: agreement.franchiseId,
        franchiseeId: agreement.franchiseeId ?? null,
      }),
    );
  }

  async getAgreementPaymentSummaryFull(
    agreementId: number,
    franchiseeId: number,
  ) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    if (!plan) return null;
    const agreement = await this.agreementFor(agreementId);
    return this.buildAgreementPaymentSummary(plan, {
      franchiseId: agreement.franchiseId,
      franchiseeId: agreement.franchiseeId ?? null,
    });
  }

  async getAgreementPaymentSummaryForAdmin(agreementId: number) {
    const plan = await this.plans.findByAgreementId(agreementId);
    if (!plan) return null;
    const agreement = await this.agreementFor(agreementId);
    return this.buildAgreementPaymentSummary(plan, {
      franchiseId: agreement.franchiseId,
      franchiseeId: agreement.franchiseeId ?? null,
    });
  }

  async getCompactSummaryForAgreement(
    agreementId: number,
    franchiseeId: number,
  ) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    if (!plan) return this.buildCompactSummary(null);
    const agreement = await this.agreementFor(agreementId);
    return this.buildCompactSummary(
      this.buildAgreementPaymentSummary(plan, {
        franchiseId: agreement.franchiseId,
        franchiseeId: agreement.franchiseeId ?? null,
      }),
    );
  }

  private async summariesByAgreement(plans: ReceivablePlanAggregate[]) {
    const parties = await this.contracting.getAgreementRecordsByIds(
      plans.map((plan) => plan.agreementId),
    );
    return plans.map((plan) => {
      const agreement = parties.get(plan.agreementId);
      return {
        plan,
        agreement,
        summary: this.buildAgreementPaymentSummary(plan, {
          franchiseId: agreement?.franchiseId ?? "",
          franchiseeId: agreement?.franchiseeId ?? null,
        }),
      };
    });
  }

  async getCompactSummariesForAgreementIds(agreementIds: number[]) {
    const plans = await this.plans.findByAgreementIds(agreementIds);
    const summaries = await this.summariesByAgreement(
      plans.filter((p): p is ReceivablePlanAggregate => p != null),
    );
    return new Map(
      summaries.map(({ plan, summary }) => [
        plan.agreementId,
        this.buildCompactSummary(summary),
      ]),
    );
  }

  async getSummariesForAgreementIds(agreementIds: number[]) {
    const plans = await this.plans.findByAgreementIds(agreementIds);
    const summaries = await this.summariesByAgreement(
      plans.filter((p): p is ReceivablePlanAggregate => p != null),
    );
    return new Map(
      summaries.map(({ plan, summary }) => [plan.agreementId, summary]),
    );
  }

  async getCompactSummariesForFranchiseIds(franchiseIds: string[]) {
    const plans = await this.plans.findByFranchiseIds(franchiseIds);
    const summaries = await this.summariesByAgreement(
      plans.filter((p): p is ReceivablePlanAggregate => p != null),
    );
    return new Map(
      summaries
        .filter(({ agreement }) => agreement != null)
        .map(({ agreement, summary }) => [
          agreement!.franchiseId,
          this.buildCompactSummary(summary),
        ]),
    );
  }

  async getAgreementInitialPayableItem(input: {
    agreementId: number;
    franchiseeId: number;
  }) {
    const summary = await this.getAgreementPaymentSummaryFull(
      input.agreementId,
      input.franchiseeId,
    );
    if (!summary?.initialPayableItem) return null;
    return {
      receivableItemId: summary.initialPayableItem.receivableItemId,
      amount: summary.initialPayableItem.amount,
      label: summary.initialPayableItem.label,
      kind: summary.initialPayableItem.kind,
      agreementId: summary.agreementId,
      franchiseId: summary.franchiseId,
    };
  }

  async getNextPayableItemForAgreement(input: {
    agreementId: number;
    franchiseeId: number;
  }) {
    const summary = await this.getAgreementPaymentSummaryFull(
      input.agreementId,
      input.franchiseeId,
    );
    if (!summary) return null;

    const payableItem =
      summary.initialPayableItem &&
      !summary.initialPayableItem.paidAt &&
      summary.initialPayableItem.status !== "waived"
        ? summary.initialPayableItem
        : (summary.items
            .filter(
              (item) =>
                item.kind !== "down-payment" &&
                item.paidAt == null &&
                item.status !== "waived" &&
                item.status !== "cancelled",
            )
            .sort((left, right) => {
              const leftAt = left.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
              const rightAt = right.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
              if (leftAt !== rightAt) return leftAt - rightAt;
              return left.sortOrder - right.sortOrder;
            })[0] ?? null);

    if (!payableItem) return null;

    return {
      receivableItemId: payableItem.receivableItemId,
      amount: payableItem.amount,
      label: payableItem.label,
      kind: payableItem.kind,
      agreementId: summary.agreementId,
      franchiseId: summary.franchiseId,
    };
  }

  async getPayableItemById(input: {
    receivableItemId: number;
    franchiseeId: number;
  }) {
    const plan = await this.plans.findByItemId(input.receivableItemId);
    if (!plan) return null;
    const agreement = await this.agreementFor(plan.agreementId);
    if (agreement.franchiseeId !== input.franchiseeId) {
      throw new ReceivableAccessForbiddenError();
    }
    const item = plan.findItemById(input.receivableItemId);
    if (!item || item.isTerminal) return null;
    const itemProps = item.toProps();
    return {
      receivableItemId: itemProps.id,
      amount: itemProps.principalAmount,
      label: itemProps.label,
      kind: itemProps.kind,
      agreementId: plan.agreementId,
      franchiseId: agreement.franchiseId,
    };
  }

  async getPlanForAgreement(agreementId: number, franchiseeId: number) {
    return this.getAgreementPaymentSummaryFull(agreementId, franchiseeId);
  }

  /**
   * Portal-gating standing — resolves through the agreements join, so a plan
   * on a dead (EXPIRED/VOID/SUPERSEDED) agreement can never lock the portal.
   */
  async getOperationalStandingForFranchise(input: {
    franchiseId: string;
    franchiseeId: number;
  }) {
    const plan = await this.plans.findLivePlanForFranchise(input.franchiseId);
    if (!plan) {
      return {
        standing: null,
        holdReason: null,
        restrictedToPaymentPortal: false,
      };
    }
    const agreement = await this.agreementFor(plan.agreementId);
    if (agreement.franchiseeId !== input.franchiseeId) {
      return {
        standing: null,
        holdReason: null,
        restrictedToPaymentPortal: false,
      };
    }
    const standing = plan.toProps().standing;
    return {
      standing,
      holdReason: plan.toProps().holdReason,
      restrictedToPaymentPortal:
        standing === "awaiting-initial-payment" || standing === "on-hold",
    };
  }

  // ── CI training-fee surface ────────────────────────────────────────────────

  /**
   * Billing port for CI checkout: asserts CI ownership, plan liveness and the
   * sequential unlock order; returns the flat charge facts.
   */
  async getPayableTrainingFeeItem(input: {
    receivableItemId: number;
    courseInstructorId: number;
  }) {
    const plan = await this.plans.findByItemId(input.receivableItemId);
    if (!plan) throw new ReceivableItemNotFoundError();
    const agreement = await this.agreementFor(plan.agreementId);
    if (
      agreement.kind !== AgreementKind.CI ||
      agreement.courseInstructorId !== input.courseInstructorId
    ) {
      throw new ReceivableAccessForbiddenError();
    }
    if (plan.standing === "frozen" || plan.standing === "closed") {
      throw new ReceivablePlanFrozenError();
    }
    const item = plan.findItemById(input.receivableItemId);
    if (!item || item.kind !== "training-fee") {
      throw new ReceivableItemNotFoundError();
    }
    if (item.isTerminal) {
      throw new InvalidReceivablePlanStateError(
        `Training fee is already ${item.status}`,
      );
    }
    const blocked = plan
      .toProps()
      .items.some(
        (other) =>
          other.sortOrder < item.sortOrder &&
          other.status !== "cancelled" &&
          other.status !== "paid" &&
          other.status !== "waived",
      );
    if (blocked) {
      throw new ReceivableItemSequenceLockedError();
    }
    return {
      receivableItemId: item.id,
      amount: item.toProps().payableAmount,
      label: item.toProps().label,
      agreementId: plan.agreementId,
      franchiseId: agreement.franchiseId,
      ownerFranchiseeId: agreement.franchiseeId ?? null,
    };
  }

  /** The instructor's training-fee plan (CI portal + admin list; CI-view shape). */
  async getTrainingPlanForInstructor(courseInstructorId: number) {
    const agreement =
      await this.contracting.getCurrentCiAgreementForInstructor(
        courseInstructorId,
      );
    if (!agreement) return [];
    const plan = await this.plans.findByAgreementId(agreement.id);
    if (!plan) return [];
    return plan
      .toProps()
      .items.filter(
        (item) => item.kind === "training-fee" && item.status !== "cancelled",
      )
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        id: item.id,
        receivableOrder: item.sequenceNumber ?? item.sortOrder,
        label: item.label,
        levelFrom: (item.metadata?.levelFrom as number) ?? 0,
        levelTo: (item.metadata?.levelTo as number) ?? 0,
        trainingLevelIds: (item.metadata?.trainingLevelIds ?? []) as {
          id: number;
          name: string;
          code: string;
          displayOrder: number;
        }[],
        fee: item.payableAmount,
        status: item.status as "pending" | "paid" | "waived" | string,
        paidAt: item.paidAt,
        waivedAt: item.waivedAt,
      }));
  }

  /**
   * Admin creates/replaces the training-fee plan (repair hatch — issuance
   * normally builds it from terms). Immutable once any item settled.
   */
  async replaceTrainingPlan(input: {
    agreementId: number;
    rows: TrainingPlanRowInput[];
    adminId: number;
  }) {
    const agreement = await this.agreementFor(input.agreementId);
    return this.transactions.run(async (t) => {
      const existing = await this.plans.findByAgreementIdForUpdate(
        input.agreementId,
        t,
      );
      if (existing) {
        const touched = existing
          .toProps()
          .items.some((item) => item.status === "paid" || item.status === "waived");
        if (touched) {
          throw new TrainingPlanImmutableError();
        }
        await this.plans.deleteItemsForPlan(existing.id, { transaction: t });
        const rebuilt = ReceivablePlanAggregate.createSequentialFromTerms({
          agreementId: input.agreementId,
          rows: input.rows,
        });
        const items = await this.plans.insertItems(
          existing.id,
          rebuilt.toProps().items,
          { transaction: t },
        );
        const reloaded = await this.plans.findByAgreementIdForUpdate(
          input.agreementId,
          t,
        );
        if (reloaded) {
          await this.plans.save(reloaded.evaluate(new Date()), {
            transaction: t,
          });
        }
        await this.actions.recordOnce({
          planId: existing.id,
          itemId: null,
          actionType: "plan-replaced",
          actionKey: `plan-replaced:${existing.id}:${Date.now()}`,
          metadata: { adminId: input.adminId, rows: input.rows.length },
        });
        return items;
      }

      const created = await this.plans.createPlan(
        ReceivablePlanAggregate.createSequentialFromTerms({
          agreementId: input.agreementId,
          rows: input.rows,
        }),
        { transaction: t },
      );
      await this.actions.recordOnce({
        planId: created.toProps().id,
        itemId: null,
        actionType: "plan-created",
        actionKey: `plan-created:${created.toProps().id}`,
        metadata: { adminId: input.adminId, agreementId: agreement.id },
      });
      return created.toProps().items;
    });
  }

  /** adminForceSetCompletion port: waive unsettled fees through a level. */
  async bulkWaiveTrainingFeesThroughLevel(input: {
    courseInstructorId: number;
    throughLevel: number;
    adminId: number;
    reason: string;
  }) {
    const agreement =
      await this.contracting.getCurrentCiAgreementForInstructor(
        input.courseInstructorId,
      );
    if (!agreement) return [];
    const plan = await this.plans.findByAgreementId(agreement.id);
    if (!plan) return [];
    const targets = plan
      .toProps()
      .items.filter(
        (item) =>
          item.kind === "training-fee" &&
          !["paid", "waived", "cancelled"].includes(item.status) &&
          ((item.metadata?.levelFrom as number) ?? 0) <= input.throughLevel,
      );
    const waived: number[] = [];
    for (const target of targets) {
      await this.waiveReceivableItem({
        itemId: target.id,
        reason: input.reason,
        adminId: input.adminId,
      });
      waived.push(target.id);
    }
    return waived;
  }

  // ── reminders + daily evaluation ───────────────────────────────────────────

  async sendManualReminder(input: { itemId: number; adminId: number }) {
    const plan = await this.plans.findByItemId(input.itemId);
    if (!plan) throw new ReceivablePlanNotFoundError();
    if (plan.standing === "frozen" || plan.standing === "closed") {
      throw new ReceivablePlanFrozenError();
    }
    const item = plan.findItemById(input.itemId);
    if (!item) throw new ReceivableItemNotFoundError();
    const itemProps = item.toProps();
    if (item.isTerminal) {
      throw new InvalidReceivablePlanStateError(
        "Cannot remind for a settled item",
      );
    }
    if (!itemProps.dueAt) {
      throw new InvalidReceivablePlanStateError(
        "Item has no due date scheduled yet",
      );
    }

    const now = new Date();
    const daysPastDue = calendarDayDiffInTimeZone(now, itemProps.dueAt);
    if (daysPastDue < 0) {
      throw new InvalidReceivablePlanStateError(
        "Can only send reminders for items that are due or overdue",
      );
    }

    const reminderType: "due-today" | "overdue" =
      daysPastDue === 0 ? "due-today" : "overdue";
    const planProps = plan.toProps();
    const agreement = await this.agreementFor(planProps.agreementId);

    await this.actions.recordOnce({
      planId: planProps.id,
      itemId: input.itemId,
      actionType: "manual-reminder",
      actionKey: `manual-reminder:${input.itemId}:${Date.now()}`,
      metadata: { reminderType, adminId: input.adminId },
    });

    await this.events.emitInstallmentReminderRequested(
      new ReceivablesInstallmentReminderRequestedEvent(
        planProps.id,
        planProps.agreementId,
        agreement.franchiseId,
        agreement.franchiseeId as number,
        itemProps.id,
        itemProps.label,
        reminderType,
        itemProps.dueAt,
      ),
    );

    return { sent: true, reminderType };
  }

  async processDaily(now = new Date()) {
    const plans = await this.plans.listOpenPlans();
    const parties = await this.contracting.getAgreementRecordsByIds(
      plans
        .filter((p): p is ReceivablePlanAggregate => p != null)
        .map((p) => p.agreementId),
    );
    for (const plan of plans) {
      if (!plan) continue;
      const agreement = parties.get(plan.agreementId);
      if (!agreement || agreement.franchiseeId == null) continue;
      const before = plan.toProps();
      const after = plan.evaluate(now);
      const saved = await this.transactions.run((t) =>
        this.plans.save(after, { transaction: t }),
      );
      if (!saved) continue;

      for (const item of saved.toProps().items) {
        if (item.paidAt || item.status === "waived" || item.status === "cancelled")
          continue;
        if (!item.dueAt) continue;
        const daysPastDue = calendarDayDiffInTimeZone(now, item.dueAt);
        if (daysPastDue === 0) {
          const created = await this.actions.recordOnce({
            planId: saved.id,
            itemId: item.id,
            actionType: "reminder",
            actionKey: `due-today:${item.id}`,
            metadata: { dueAt: item.dueAt.toISOString() },
          });
          if (created) {
            await this.events.emitInstallmentReminderRequested(
              new ReceivablesInstallmentReminderRequestedEvent(
                saved.id,
                saved.agreementId,
                agreement.franchiseId,
                agreement.franchiseeId,
                item.id,
                item.label,
                "due-today",
                item.dueAt,
              ),
            );
          }
        }

        if (daysPastDue > 0) {
          const overdueCreated = await this.actions.recordOnce({
            planId: saved.id,
            itemId: item.id,
            actionType: "overdue",
            actionKey: `overdue:${item.id}`,
            metadata: { daysPastDue },
          });
          if (overdueCreated) {
            await this.events.emitInstallmentOverdue(
              new ReceivablesInstallmentOverdueEvent(
                saved.id,
                saved.agreementId,
                agreement.franchiseId,
                agreement.franchiseeId,
                item.id,
                item.label,
                item.dueAt,
                daysPastDue,
              ),
            );
          }

          const reminderCreated = await this.actions.recordOnce({
            planId: saved.id,
            itemId: item.id,
            actionType: "overdue-reminder",
            actionKey: `overdue-reminder:${item.id}`,
            metadata: { daysPastDue },
          });
          if (reminderCreated) {
            await this.events.emitInstallmentReminderRequested(
              new ReceivablesInstallmentReminderRequestedEvent(
                saved.id,
                saved.agreementId,
                agreement.franchiseId,
                agreement.franchiseeId,
                item.id,
                item.label,
                "overdue",
                item.dueAt,
              ),
            );
          }

          if (
            saved.standing === "on-hold" &&
            before.standing !== "on-hold" &&
            daysPastDue > before.shortMonthThresholdDays
          ) {
            const holdCreated = await this.actions.recordOnce({
              planId: saved.id,
              itemId: item.id,
              actionType: "hold-applied",
              actionKey: `hold-applied:${item.id}`,
              metadata: { holdReason: saved.holdReason },
            });
            if (holdCreated) {
              await this.events.emitAgreementHoldApplied(
                new ReceivablesAgreementHoldAppliedEvent(
                  saved.id,
                  saved.agreementId,
                  agreement.franchiseId,
                  agreement.franchiseeId,
                  item.id,
                  saved.holdReason ?? "Agreement hold applied",
                  now,
                ),
              );
            }
          }
        }
      }
    }
  }

  async assertPlanOwnership(agreementId: number, franchiseeId: number) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    if (!plan) throw new ReceivablePlanNotFoundError();
    return plan;
  }
}
