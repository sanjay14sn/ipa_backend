import { Injectable, Inject, forwardRef } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import { AgreementKind } from "@shared/enums/domain.enums";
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
import { calendarDayDiffInTimeZone } from "../../domain/value-objects/receivable-cycle-policy.value-object";
import { ReceivablePlanAggregate } from "../../domain/entities/receivable-plan.aggregate";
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
  ReceivablePlanNotFoundError,
} from "../../receivables.errors";
import { ReceivablesEventEmitter } from "./receivables.emitter";
import { ReceivableTemplateService } from "./receivable-template.service";

@Injectable()
export class ReceivablePlanService {
  constructor(
    private readonly plans: ReceivablePlanRepository,
    private readonly actions: ReceivableActionRepository,
    private readonly templates: ReceivableTemplateService,
    @Inject(forwardRef(() => ContractingReadFacade))
    private readonly contracting: ContractingReadFacade,
    private readonly events: ReceivablesEventEmitter,
    private readonly transactions: TransactionService,
  ) {}

  private money(amount: number) {
    return Number(Number(amount).toFixed(2));
  }

  private toSummaryItem(
    item: ReturnType<ReceivablePlanAggregate["toProps"]>["items"][number],
  ): ReceivableSummaryItemDto {
    return {
      receivableItemId: item.id,
      label: item.label,
      kind: item.kind,
      sequenceNumber: item.sequenceNumber,
      amount: Number(item.amount),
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
    };
  }

  private buildAgreementPaymentSummary(
    plan: Awaited<ReturnType<ReceivablePlanRepository["findByAgreementId"]>>,
  ): ReceivableInstallmentSummaryDto | null {
    if (!plan) return null;
    const props = plan.toProps();
    const initial = plan.initialPayableItem();
    const items = props.items
      .slice()
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((item) => this.toSummaryItem(item));
    const paidItems = items.filter((item) => item.paidAt);
    const unpaidItems = items.filter((item) => !item.paidAt);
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
    const installments = items.filter((item) => item.kind === "installment");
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
      franchiseId: props.franchiseId,
      franchiseeId: props.franchiseeId,
      standing: props.standing,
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

  async ensurePlanForIssuedAgreement(agreementId: number) {
    const existing = await this.plans.findByAgreementId(agreementId);
    if (existing) {
      return existing.toProps();
    }

    const agreement = await this.contracting.getAgreementById(agreementId);
    // Both onboarding and program agreements can carry installment plans.
    // The template lookup key differs: NEW_FRANCHISE is keyed by `franchiseId`
    // (one onboarding plan per franchise), NEW_PROGRAM is scoped further to
    // `(franchiseId, programId)` because a single franchise can hold multiple
    // program agreements concurrently.
    const isFranchiseOnboarding = agreement.kind === AgreementKind.FRANCHISE;
    const isProgramAgreement = agreement.kind === AgreementKind.PROGRAM;
    if (
      (!isFranchiseOnboarding && !isProgramAgreement) ||
      agreement.installment !== true ||
      agreement.franchiseFee == null
    ) {
      return null;
    }
    if (isProgramAgreement && agreement.programId == null) {
      return null;
    }

    const templateKey = isFranchiseOnboarding
      ? agreement.franchiseId
      : `program:${agreement.franchiseId}:${agreement.programId}`;

    const readiness = await this.templates.getApprovalReadiness({
      sourceDraftId: templateKey,
      franchiseeId: agreement.franchiseeId,
      franchiseFeePrincipal: Number(agreement.franchiseFee),
    });
    if (!readiness.ready || readiness.templateId == null) {
      return null;
    }

    const template = await this.templates.getOnboardingTemplate(templateKey);
    if (!template) return null;

    const plan = await this.plans.createPlan(
      ReceivablePlanAggregate.createFromTemplate({
        templateId: template.id,
        sourceId: String(agreement.id),
        agreementId: agreement.id,
        franchiseId: agreement.franchiseId,
        franchiseeId: agreement.franchiseeId,
        franchiseFeePrincipal: Number(template.franchiseFeePrincipal),
        downPaymentAmount: template.downPaymentAmount,
        installmentMonths: template.installmentMonths,
        cycleDay: template.cycleDay,
        shortMonthThresholdDays: template.shortMonthThresholdDays,
        gstInclusive: agreement.gstFranchiseFee ?? null,
      }),
    );
    return plan.toProps();
  }

  async getAgreementPaymentSummary(agreementId: number, franchiseeId: number) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    return this.buildFranchiseeSummary(this.buildAgreementPaymentSummary(plan));
  }

  async getAgreementPaymentSummaryFull(
    agreementId: number,
    franchiseeId: number,
  ) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    return this.buildAgreementPaymentSummary(plan);
  }

  async getAgreementPaymentSummaryForAdmin(agreementId: number) {
    const plan = await this.plans.findByAgreementId(agreementId);
    return this.buildAgreementPaymentSummary(plan);
  }

  async getCompactSummaryForAgreement(
    agreementId: number,
    franchiseeId: number,
  ) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    return this.buildCompactSummary(this.buildAgreementPaymentSummary(plan));
  }

  async getCompactSummariesForAgreementIds(agreementIds: number[]) {
    const plans = await this.plans.findByAgreementIds(agreementIds);
    const entries = plans.map((plan) => {
      const summary = this.buildAgreementPaymentSummary(plan);
      return [plan.agreementId, this.buildCompactSummary(summary)] as const;
    });
    return new Map(entries);
  }

  async getSummariesForAgreementIds(agreementIds: number[]) {
    const plans = await this.plans.findByAgreementIds(agreementIds);
    const entries = plans.map(
      (plan) =>
        [plan.agreementId, this.buildAgreementPaymentSummary(plan)] as const,
    );
    return new Map(entries);
  }

  async getCompactSummariesForFranchiseIds(franchiseIds: string[]) {
    const plans = await this.plans.findByFranchiseIds(franchiseIds);
    const entries = plans.map((plan) => {
      const summary = this.buildAgreementPaymentSummary(plan);
      return [plan.franchiseId, this.buildCompactSummary(summary)] as const;
    });
    return new Map(entries);
  }

  async getAgreementInitialPayableItem(input: {
    agreementId: number;
    franchiseeId: number;
  }) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      input.agreementId,
      input.franchiseeId,
    );
    const summary = this.buildAgreementPaymentSummary(plan);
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
    const plan = await this.plans.findByFranchiseeAndAgreement(
      input.agreementId,
      input.franchiseeId,
    );
    const summary = this.buildAgreementPaymentSummary(plan);
    if (!summary) return null;

    const payableItem =
      summary.initialPayableItem &&
      !summary.initialPayableItem.paidAt &&
      summary.initialPayableItem.status !== "waived"
        ? summary.initialPayableItem
        : (summary.items
            .filter(
              (item) =>
                item.kind === "installment" &&
                item.paidAt == null &&
                item.status !== "waived",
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
    if (plan.franchiseeId !== input.franchiseeId) {
      throw new ReceivableAccessForbiddenError();
    }
    const item = plan.findItemById(input.receivableItemId);
    const itemProps = item?.toProps();
    if (!item || itemProps!.paidAt || itemProps!.status === "waived") return null;
    return {
      receivableItemId: itemProps!.id,
      amount: itemProps!.amount,
      label: itemProps!.label,
      kind: itemProps!.kind,
      agreementId: plan.agreementId,
      franchiseId: plan.franchiseId,
    };
  }

  async getPlanForAgreement(agreementId: number, franchiseeId: number) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    if (!plan) return null;
    return this.buildAgreementPaymentSummary(plan);
  }

  async getPaymentHistory(agreementId: number, franchiseeId: number) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    if (!plan) return [];
    return plan
      .toProps()
      .items.filter((item) => item.paidAt)
      .sort((left, right) => {
        const leftAt = left.paidAt?.getTime() ?? 0;
        const rightAt = right.paidAt?.getTime() ?? 0;
        return rightAt - leftAt;
      });
  }

  async getOperationalStandingForFranchise(input: {
    franchiseId: string;
    franchiseeId: number;
  }) {
    const plan = await this.plans.findByFranchiseId(input.franchiseId);
    if (!plan || plan.toProps().franchiseeId !== input.franchiseeId) {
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

  async handlePaymentCaptured(event: PaymentCapturedEvent) {
    if (event.receivableItemId == null) return null;

    const {
      saved: savedPlan,
      savedItem,
      beforeStanding,
      paidAt,
    } = await this.transactions.run(async (t) => {
      const plan = await this.plans.findByItemIdForUpdate(
        event.receivableItemId!,
        t,
      );
      if (!plan) throw new ReceivablePlanNotFoundError();
      const item = plan.findItemById(event.receivableItemId!);
      if (!item) throw new ReceivableItemNotFoundError();
      const itemProps = item.toProps();
      if (itemProps.paidAt || itemProps.status === "waived")
        return {
          saved: null,
          savedItem: null,
          beforeStanding: plan.standing,
          paidAt: new Date(),
        };
      const paidAt = event.paidAt ?? new Date();
      const updated = plan.applyCapturedPayment({
        itemId: event.receivableItemId!,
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

    if (!savedPlan || !savedItem) return savedPlan;

    await this.events.emitItemSettled(
      new ReceivablesItemSettledEvent(
        savedPlan.id!,
        savedItem.id!,
        savedPlan.agreementId,
        // Pre-absorption every receivables plan is franchise-side money.
        AgreementKind.FRANCHISE,
        savedPlan.franchiseId,
        savedPlan.franchiseeId,
        null,
        savedItem.kind,
        "paid",
        event.paymentId,
        savedItem.sequenceNumber,
        savedItem.sortOrder,
        null,
        savedItem.paidAt ?? paidAt,
      ),
    );

    const itemIsInitialPayable =
      savedPlan.initialPayableItemId != null
        ? savedPlan.initialPayableItemId === savedItem.id
        : savedItem.isInitialPayable;
    if (itemIsInitialPayable) {
      await this.events.emitInitialPayableCollected(
        new ReceivablesInitialPayableCollectedEvent(
          savedPlan.id!,
          savedPlan.agreementId,
          savedPlan.franchiseId,
          savedPlan.franchiseeId,
          savedItem.id!,
          event.paymentId,
          savedItem.paidAt ?? paidAt,
        ),
      );
    }

    if (beforeStanding === "on-hold" && savedPlan.standing !== "on-hold") {
      await this.events.emitAgreementHoldCleared(
        new ReceivablesAgreementHoldClearedEvent(
          savedPlan.id!,
          savedPlan.agreementId,
          savedPlan.franchiseId,
          savedPlan.franchiseeId,
          new Date(),
        ),
      );
    }

    return savedPlan;
  }

  async waiveReceivableItem(input: {
    itemId: number;
    reason: string;
    adminId: number;
  }) {
    const { savedPlan, savedItem } = await this.transactions.run(async (t) => {
      const plan = await this.plans.findByItemIdForUpdate(input.itemId, t);
      if (!plan) throw new ReceivablePlanNotFoundError();
      const item = plan.findItemById(input.itemId);
      if (!item) throw new ReceivableItemNotFoundError();

      const updated = plan.waiveItem(input.itemId, new Date(), {
        waivedBy: input.adminId,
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

      return { savedPlan: saved.toProps(), savedItem: savedItem.toProps() };
    });

    await this.events.emitItemSettled(
      new ReceivablesItemSettledEvent(
        savedPlan.id!,
        savedItem.id!,
        savedPlan.agreementId,
        AgreementKind.FRANCHISE,
        savedPlan.franchiseId,
        savedPlan.franchiseeId,
        null,
        savedItem.kind,
        "waived",
        null,
        savedItem.sequenceNumber,
        savedItem.sortOrder,
        null,
        savedItem.waivedAt ?? new Date(),
      ),
    );

    return savedPlan;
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
      const updated = plan.rescheduleItemDueAt(input.itemId, input.dueAt, new Date());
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

  async recordManualPayment(input: {
    itemId: number;
    paidAt: Date;
    mode: string;
    reference: string | null;
    adminId: number;
  }) {
    const {
      savedPlan,
      savedItem,
      beforeStanding,
      paymentId,
    } = await this.transactions.run(async (t) => {
      const plan = await this.plans.findByItemIdForUpdate(input.itemId, t);
      if (!plan) throw new ReceivablePlanNotFoundError();
      const item = plan.findItemById(input.itemId);
      if (!item) throw new ReceivableItemNotFoundError();
      const itemProps = item.toProps();
      if (itemProps.paidAt || itemProps.status === "paid") {
        throw new InvalidReceivablePlanStateError("Item is already paid");
      }
      if (itemProps.status === "waived") {
        throw new InvalidReceivablePlanStateError(
          "Cannot record payment for a waived item",
        );
      }
      if (input.paidAt > new Date()) {
        throw new InvalidReceivablePlanStateError(
          "paidAt cannot be in the future",
        );
      }

      const planProps = plan.toProps();
      const paymentId = await this.plans.createManualPayment(
        {
          franchiseeId: planProps.franchiseeId,
          franchiseId: planProps.franchiseId,
          agreementId: planProps.agreementId,
          amount: itemProps.payableAmount,
          paidAt: input.paidAt,
          method: input.mode,
          reference: input.reference,
          adminId: input.adminId,
        },
        { transaction: t },
      );

      const updated = plan.applyCapturedPayment({
        itemId: input.itemId,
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
      };
    });

    await this.events.emitItemSettled(
      new ReceivablesItemSettledEvent(
        savedPlan.id!,
        savedItem.id!,
        savedPlan.agreementId,
        AgreementKind.FRANCHISE,
        savedPlan.franchiseId,
        savedPlan.franchiseeId,
        null,
        savedItem.kind,
        "paid",
        paymentId,
        savedItem.sequenceNumber,
        savedItem.sortOrder,
        null,
        savedItem.paidAt ?? input.paidAt,
      ),
    );

    const itemIsInitialPayable =
      savedPlan.initialPayableItemId != null
        ? savedPlan.initialPayableItemId === savedItem.id
        : savedItem.isInitialPayable;
    if (itemIsInitialPayable) {
      await this.events.emitInitialPayableCollected(
        new ReceivablesInitialPayableCollectedEvent(
          savedPlan.id!,
          savedPlan.agreementId,
          savedPlan.franchiseId,
          savedPlan.franchiseeId,
          savedItem.id!,
          paymentId,
          savedItem.paidAt ?? input.paidAt,
        ),
      );
    }

    if (beforeStanding === "on-hold" && savedPlan.standing !== "on-hold") {
      await this.events.emitAgreementHoldCleared(
        new ReceivablesAgreementHoldClearedEvent(
          savedPlan.id!,
          savedPlan.agreementId,
          savedPlan.franchiseId,
          savedPlan.franchiseeId,
          new Date(),
        ),
      );
    }

    return savedPlan;
  }

  async sendManualReminder(input: { itemId: number; adminId: number }) {
    const plan = await this.plans.findByItemId(input.itemId);
    if (!plan) throw new ReceivablePlanNotFoundError();
    const item = plan.findItemById(input.itemId);
    if (!item) throw new ReceivableItemNotFoundError();
    const itemProps = item.toProps();
    if (itemProps.paidAt || itemProps.status === "paid" || itemProps.status === "waived") {
      throw new InvalidReceivablePlanStateError("Cannot remind for a paid or waived item");
    }
    if (!itemProps.dueAt) {
      throw new InvalidReceivablePlanStateError("Item has no due date scheduled yet");
    }

    const now = new Date();
    const daysPastDue = calendarDayDiffInTimeZone(now, itemProps.dueAt);
    if (daysPastDue < 0) {
      throw new InvalidReceivablePlanStateError("Can only send reminders for items that are due or overdue");
    }

    const reminderType: "due-today" | "overdue" = daysPastDue === 0 ? "due-today" : "overdue";
    const planProps = plan.toProps();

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
        planProps.franchiseId,
        planProps.franchiseeId,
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
    for (const plan of plans) {
      const before = plan.toProps();
      const after = plan.evaluate(now);
      const saved = await this.transactions.run((t) =>
        this.plans.save(after, { transaction: t }),
      );
      if (!saved) continue;

      for (const item of saved.toProps().items) {
        if (item.paidAt || !item.dueAt) continue;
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
                saved.franchiseId,
                saved.franchiseeId,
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
                saved.franchiseId,
                saved.franchiseeId,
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
                saved.franchiseId,
                saved.franchiseeId,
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
                  saved.franchiseId,
                  saved.franchiseeId,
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
    if (plan.franchiseeId !== franchiseeId) {
      throw new ReceivableAccessForbiddenError();
    }
    return plan;
  }
}
