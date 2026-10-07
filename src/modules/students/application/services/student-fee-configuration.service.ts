import { Injectable } from "@nestjs/common";
import { ErrorException } from "@shared/errors/error-exception";
import { SaveStudentFeeConfigurationDto } from "../dto/save-student-fee-configuration.dto";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentFeeConfigurationRepository } from "../../infrastructure/repositories/student-fee-configuration.repository";
import { StudentFeePaymentRepository } from "../../infrastructure/repositories/student-fee-payment.repository";
import { UpdateStudentFeeInstallmentDto } from "../dto/update-student-fee-installment.dto";
import {
  buildStudentFeeHistoryRows,
  getExpectedInstallmentsForConfig,
} from "./student-fee-installment-schedule";
import {
  StudentFeeConfiguration,
  StudentFeeRuleType,
} from "../../infrastructure/persistence/student-fee-configuration.model";

type FeeCalculationInput = {
  feeRule: StudentFeeRuleType;
  registrationFee: number;
  courseFee: number;
  durationMonths: number;
  installmentDays: number;
  startDate: string;
};

@Injectable()
export class StudentFeeConfigurationService {
  constructor(
    private readonly repo: StudentFeeConfigurationRepository,
    private readonly paymentRepo: StudentFeePaymentRepository,
    private readonly studentRepo: StudentRepository,
  ) {}

  computeTotals(input: FeeCalculationInput) {
    const registrationFee = this.roundMoney(Number(input.registrationFee) || 0);
    const courseFee = this.roundMoney(Number(input.courseFee) || 0);
    const durationMonths = Math.max(1, Number(input.durationMonths) || 1);
    const installmentDays = Math.max(1, Number(input.installmentDays) || 30);
    const monthlyFee =
      durationMonths > 0 ? this.roundMoney(courseFee / durationMonths) : courseFee;

    let totalPayable = 0;
    switch (input.feeRule) {
      case "REG_PLUS_FULL_COURSE":
      case "CUSTOM":
        totalPayable = registrationFee + courseFee;
        break;
      case "REG_PLUS_FIRST_MONTH":
        totalPayable = registrationFee + monthlyFee;
        break;
      case "REG_ONLY":
        totalPayable = registrationFee;
        break;
      default:
        totalPayable = registrationFee + courseFee;
    }

    const nextDueDate = this.addDays(input.startDate, installmentDays);
    let nextDueAmount = monthlyFee;
    if (input.feeRule === "REG_PLUS_FULL_COURSE" || input.feeRule === "CUSTOM") {
      nextDueAmount = totalPayable;
    } else if (input.feeRule === "REG_PLUS_FIRST_MONTH" || input.feeRule === "REG_ONLY") {
      nextDueAmount = monthlyFee;
    }

    return {
      totalPayable: this.roundMoney(totalPayable),
      monthlyFee: this.roundMoney(monthlyFee),
      nextDueDate,
      nextDueAmount: this.roundMoney(nextDueAmount),
    };
  }

  async getForFranchiseStudent(franchiseId: string, studentId: number) {
    await this.assertStudentInFranchise(studentId, franchiseId);
    const row = await this.repo.findByStudentId(studentId);
    if (!row) {
      return null;
    }
    return this.toResponse(row);
  }

  async saveForFranchiseStudent(
    franchiseId: string,
    studentId: number,
    dto: SaveStudentFeeConfigurationDto,
    actorId: number,
  ) {
    await this.assertStudentInFranchise(studentId, franchiseId);

    const installmentDays = dto.installmentDays ?? 30;
    const totals = this.computeTotals({
      feeRule: dto.feeRule,
      registrationFee: dto.registrationFee,
      courseFee: dto.courseFee,
      durationMonths: dto.durationMonths,
      installmentDays,
      startDate: dto.startDate,
    });

    const payload = {
      studentId,
      franchiseId,
      feeRule: dto.feeRule,
      registrationFee: dto.registrationFee,
      courseFee: dto.courseFee,
      totalPayable: totals.totalPayable,
      monthlyFee: totals.monthlyFee,
      startDate: dto.startDate,
      endDate: dto.endDate,
      isManualEndDate: dto.isManualEndDate,
      durationOption: dto.durationOption,
      durationMonths: dto.durationMonths,
      sessionsOption: dto.sessionsOption,
      sessionsPerMonth: dto.sessionsPerMonth,
      installmentDays,
      updatedBy: actorId,
    };

    const existing = await this.repo.findByStudentId(studentId);
    if (existing) {
      await this.repo.update({ studentId } as any, payload as any);
    } else {
      await this.repo.create({
        ...payload,
        nextDueDate: totals.nextDueDate,
        nextDueAmount: totals.nextDueAmount,
        createdBy: actorId,
      } as any);
    }

    let updated = await this.repo.findByStudentId(studentId);
    if (!updated) {
      throw new ErrorException("NOT_FOUND", "Fee configuration not found");
    }

    let payments: Awaited<
      ReturnType<StudentFeePaymentRepository["findByStudentId"]>
    > = [];
    try {
      payments = await this.paymentRepo.findByStudentId(studentId);
    } catch {
      payments = [];
    }

    const nextDue =
      payments.length > 0
        ? this.recomputeNextDueAfterPayments(updated, payments)
        : {
            nextDueDate: totals.nextDueDate,
            nextDueAmount: totals.nextDueAmount,
          };

    await this.repo.update({ studentId } as any, {
      nextDueDate: nextDue.nextDueDate,
      nextDueAmount: nextDue.nextDueAmount,
      updatedBy: actorId,
    } as any);

    updated = await this.repo.findByStudentId(studentId);
    return this.toResponse(updated!);
  }

  async markAsPaidForFranchiseStudent(
    franchiseId: string,
    studentId: number,
    actorId: number,
  ) {
    await this.assertStudentInFranchise(studentId, franchiseId);
    
    const row = await this.repo.findByStudentId(studentId);
    if (!row) throw new ErrorException("NOT_FOUND", "Fee configuration not found");

    // If already fully paid
    if (row.nextDueAmount === null || Number(row.nextDueAmount) <= 0) {
      const existing = await this.paymentRepo.findByStudentId(studentId);
      const stillUnpaid = this.findFirstUnpaidSequence(row, existing);
      if (stillUnpaid == null) {
        return this.toResponse(row);
      }
    }

    const paidAmount = Number(row.nextDueAmount);
    const existingPayments = await this.paymentRepo.findByStudentId(studentId);
    const installmentSequence =
      this.findFirstUnpaidSequence(row, existingPayments) ??
      existingPayments.length + 1;
    await this.paymentRepo.create({
      studentId,
      franchiseId,
      amount: paidAmount,
      dueDate: row.nextDueDate,
      installmentLabel: this.installmentLabelForRow(row, paidAmount),
      installmentSequence,
      paidAt: new Date(),
      createdBy: actorId,
    } as never);

    const refreshed = await this.paymentRepo.findByStudentId(studentId);
    const nextDue = this.recomputeNextDueAfterPayments(row, refreshed);

    await this.repo.update({ studentId } as any, {
      nextDueDate: nextDue.nextDueDate,
      nextDueAmount: nextDue.nextDueAmount,
      updatedBy: actorId,
    } as any);

    const updated = await this.repo.findByStudentId(studentId);
    return this.toResponse(updated!);
  }

  async updateInstallmentForFranchiseStudent(
    franchiseId: string,
    studentId: number,
    sequence: number,
    dto: UpdateStudentFeeInstallmentDto,
    actorId: number,
  ) {
    await this.assertStudentInFranchise(studentId, franchiseId);
    const config = await this.repo.findByStudentId(studentId);
    if (!config) {
      throw new ErrorException("NOT_FOUND", "Fee configuration not found");
    }

    const expected = getExpectedInstallmentsForConfig(config);
    if (sequence < 1 || sequence > expected.length) {
      throw new ErrorException("NOT_FOUND", "Installment not found");
    }

    const installment = expected[sequence - 1];
    const amount = this.roundMoney(dto.amount);
    const dueDate = dto.dueDate.slice(0, 10);

    let payments: Awaited<
      ReturnType<StudentFeePaymentRepository["findByStudentId"]>
    > = [];
    try {
      payments = await this.paymentRepo.findByStudentId(studentId);
    } catch {
      payments = [];
    }

    const markAsPaid = Boolean(
      dto.paidAt != null && String(dto.paidAt).trim() !== "",
    );

    if (!markAsPaid) {
      await this.deletePaymentForSequence(studentId, sequence, payments);
      const refreshed = await this.paymentRepo.findByStudentId(studentId);
      const firstUnpaid = this.findFirstUnpaidSequence(config, refreshed);
      const nextDue =
        firstUnpaid === sequence
          ? { nextDueDate: dueDate, nextDueAmount: amount }
          : this.recomputeNextDueAfterPayments(config, refreshed);
      await this.repo.update({ studentId } as any, {
        ...nextDue,
        updatedBy: actorId,
      } as any);
      return this.getFeeHistoryForFranchiseStudent(franchiseId, studentId);
    }

    if (dto.paidAt == null || String(dto.paidAt).trim() === "") {
      throw new ErrorException(
        "BAD_REQUEST",
        "Paid date is required when marking an installment as paid.",
      );
    }
    const paidAt = new Date(String(dto.paidAt));
    if (Number.isNaN(paidAt.getTime())) {
      throw new ErrorException("BAD_REQUEST", "Invalid paid date");
    }

    let payment = await this.paymentRepo.findByStudentAndSequence(
      studentId,
      sequence,
    );
    if (!payment) {
      payment = payments[sequence - 1] ?? null;
    }

    if (payment) {
      await this.paymentRepo.update({ id: payment.id } as any, {
        amount,
        dueDate,
        paidAt,
        installmentLabel: installment.label,
        installmentSequence: sequence,
      } as any);
    } else {
      await this.paymentRepo.create({
        studentId,
        franchiseId,
        amount,
        dueDate,
        paidAt,
        installmentLabel: installment.label,
        installmentSequence: sequence,
        createdBy: actorId,
      } as never);
    }

    const refreshed = await this.paymentRepo.findByStudentId(studentId);
    const nextDue = this.recomputeNextDueAfterPayments(config, refreshed);
    await this.repo.update({ studentId } as any, {
      ...nextDue,
      updatedBy: actorId,
    } as any);

    return this.getFeeHistoryForFranchiseStudent(franchiseId, studentId);
  }

  async getFeeHistoryForFranchiseStudent(
    franchiseId: string,
    studentId: number,
  ) {
    await this.assertStudentInFranchise(studentId, franchiseId);
    const student = await this.studentRepo.findById(studentId);
    if (!student) {
      throw new ErrorException("NOT_FOUND", "Student not found");
    }

    let config = await this.repo.findByStudentId(studentId);
    if (!config) {
      return {
        student: {
          id: studentId,
          name: student.name,
          rollNo: student.rollNo,
        },
        configured: false,
        summary: null,
        rows: [] as ReturnType<typeof buildStudentFeeHistoryRows>,
      };
    }

    let payments: Awaited<
      ReturnType<StudentFeePaymentRepository["findByStudentId"]>
    > = [];
    try {
      payments = await this.paymentRepo.findByStudentId(studentId);
    } catch {
      payments = [];
    }

    const configMarkedClosed =
      config.nextDueDate == null || Number(config.nextDueAmount) <= 0;
    const firstUnpaid = this.findFirstUnpaidSequence(config, payments);
    if (configMarkedClosed && firstUnpaid != null) {
      const repaired = this.recomputeNextDueAfterPayments(config, payments);
      await this.repo.update({ studentId } as any, {
        nextDueDate: repaired.nextDueDate,
        nextDueAmount: repaired.nextDueAmount,
      } as any);
      const reloaded = await this.repo.findByStudentId(studentId);
      if (reloaded) {
        config = reloaded;
      }
    }

    const registrationFee = Number(config.registrationFee);
    const courseFee = Number(config.courseFee);
    const rows = buildStudentFeeHistoryRows(config, payments);
    const open = rows.find((row) => row.status !== "PAID");
    const aligned = this.resolveNextDueForOpenInstallment(config, open);
    await this.persistNextDueIfChanged(studentId, config, aligned);
    const nextDueDate = aligned.nextDueDate;
    const nextDueAmount = aligned.nextDueAmount;

    return {
      student: {
        id: studentId,
        name: student.name,
        rollNo: student.rollNo,
      },
      configured: true,
      summary: {
        feeRule: config.feeRule,
        planTotal: this.roundMoney(registrationFee + courseFee),
        startDate: config.startDate,
        endDate: config.endDate,
        monthlyInstallment: Number(config.monthlyFee),
        nextDueDate,
        nextDueAmount,
      },
      rows,
    };
  }

  /** Full installment ledger + totals for the parent mobile app. */
  async getMobileFeeHistory(studentId: number) {
    const row = await this.repo.findByStudentId(studentId);
    if (!row) {
      return {
        configured: false,
        history: null,
      };
    }
    const history = await this.buildMobileFeeHistory(row);
    return { configured: true, history };
  }

  async getMobileSummary(studentId: number) {
    const row = await this.repo.findByStudentId(studentId);
    if (!row) {
      return {
        configured: false,
        amountDue: 0,
        nextInstallmentAmount: 0,
        nextDueAt: null as string | null,
        paymentStructure: "monthly" as const,
        planLabel: "Not configured",
        feeRule: null,
        feeRuleLabel: "Not configured",
        displayLines: [] as Array<{
          label: string;
          amount: number;
          highlight?: boolean;
        }>,
        breakdown: {
          monthlyFee: 0,
          registrationFee: 0,
          courseFee: 0,
          totalPayable: 0,
          items: [] as string[],
        },
        courseTimeline: null as {
          startDate: string;
          endDate: string;
          durationMonths: number;
          sessionsPerMonth: number;
        } | null,
      };
    }

    const display = this.buildMobileFeeDisplay(row);
    const history = await this.buildMobileFeeHistory(row);

    return {
      configured: true,
      amountDue: history.nextDueAmount ?? 0,
      nextInstallmentAmount: history.nextDueAmount ?? 0,
      nextDueAt: history.nextDueDate,
      paymentStructure: display.paymentStructure,
      planLabel: display.planLabel,
      feeRule: row.feeRule,
      feeRuleLabel: display.feeRuleLabel,
      displayLines: display.displayLines,
      breakdown: {
        monthlyFee: Number(row.monthlyFee),
        registrationFee: Number(row.registrationFee),
        courseFee: Number(row.courseFee),
        totalPayable: Number(row.totalPayable),
        items: ["Books", "Abacus Tool", "T-Shirt", "Bag"],
      },
      courseTimeline: {
        startDate: row.startDate,
        endDate: row.endDate,
        durationMonths: row.durationMonths,
        sessionsPerMonth: row.sessionsPerMonth,
      },
      history,
    };
  }

  private async buildMobileFeeHistory(row: StudentFeeConfiguration) {
    let config = row;
    let payments: Awaited<
      ReturnType<StudentFeePaymentRepository["findByStudentId"]>
    > = [];
    try {
      payments = await this.paymentRepo.findByStudentId(row.studentId);
    } catch {
      payments = [];
    }

    const configMarkedClosed =
      config.nextDueDate == null || Number(config.nextDueAmount) <= 0;
    const firstUnpaid = this.findFirstUnpaidSequence(config, payments);
    if (configMarkedClosed && firstUnpaid != null) {
      const repaired = this.recomputeNextDueAfterPayments(config, payments);
      await this.repo.update({ studentId: row.studentId } as any, {
        nextDueDate: repaired.nextDueDate,
        nextDueAmount: repaired.nextDueAmount,
      } as any);
      const reloaded = await this.repo.findByStudentId(row.studentId);
      if (reloaded) {
        config = reloaded;
      }
    }

    const ledger = buildStudentFeeHistoryRows(config, payments);
    const registrationFee = Number(config.registrationFee);
    const courseFee = Number(config.courseFee);
    const planTotal = this.roundMoney(registrationFee + courseFee);
    const isMonthly = (label: string) => {
      const normalized = label.trim().toLowerCase();
      return (
        normalized !== "registration fee" &&
        normalized !== "registration + first month"
      );
    };
    const paidRows = ledger.filter((item) => item.status === "PAID");
    const pendingRows = ledger.filter((item) => item.status !== "PAID");
    const monthlyRows = ledger.filter((item) => isMonthly(item.label));
    const paidMonthlies = monthlyRows.filter((item) => item.status === "PAID");
    const totalPaid = this.roundMoney(
      paidRows.reduce((sum, item) => sum + Number(item.amount), 0),
    );
    const totalPending = this.roundMoney(
      pendingRows.reduce((sum, item) => sum + Number(item.amount), 0),
    );
    const open = pendingRows[0] ?? null;
    const upfrontPlan =
      config.feeRule === "REG_PLUS_FULL_COURSE" || config.feeRule === "CUSTOM";

    const aligned = this.resolveNextDueForOpenInstallment(config, open ?? undefined);
    await this.persistNextDueIfChanged(row.studentId, config, aligned);
    const nextDueDate = upfrontPlan ? null : aligned.nextDueDate;
    const nextDueAmount = upfrontPlan
      ? null
      : aligned.nextDueAmount > 0
        ? aligned.nextDueAmount
        : 0;

    const collectionParts: string[] = [];
    const combinedFirst = ledger.find(
      (item) => item.label.trim().toLowerCase() === "registration + first month",
    );
    const registration = ledger.find(
      (item) => item.label.trim().toLowerCase() === "registration fee",
    );
    if (combinedFirst?.status === "PAID") {
      collectionParts.push("Reg + 1st month paid");
    } else if (registration?.status === "PAID") {
      collectionParts.push("Registration paid");
    }
    if (monthlyRows.length > 0) {
      collectionParts.push(
        `${paidMonthlies.length} of ${monthlyRows.length} monthly installment${monthlyRows.length === 1 ? "" : "s"} cleared`,
      );
    }

    const pendingInstallmentCount = pendingRows.filter((item) =>
      isMonthly(item.label),
    ).length;

    return {
      planTotal,
      totalPaid,
      totalPending,
      paidInstallmentCount: paidMonthlies.length,
      pendingInstallmentCount,
      progressPercent:
        planTotal > 0
          ? Math.min(100, Math.round((totalPaid / planTotal) * 100))
          : paidRows.length > 0
            ? 100
            : 0,
      collectionSummary:
        collectionParts.length > 0
          ? collectionParts.join(" · ")
          : "No payments recorded",
      pendingSummary:
        pendingInstallmentCount > 0
          ? `${pendingInstallmentCount} monthly installment${pendingInstallmentCount === 1 ? "" : "s"} remaining`
          : "Nothing outstanding",
      nextDueDate,
      nextDueAmount,
      feeRule: config.feeRule,
      startDate: config.startDate,
      endDate: config.endDate,
      rows: ledger.map((item) => ({
        sequence: item.sequence,
        label: this.formatMobileFeeLabel(item.label, item.sequence, ledger),
        amount: Number(item.amount),
        dueDate: item.dueDate,
        paidAt: item.paidAt,
        status: item.status,
      })),
    };
  }

  private formatMobileFeeLabel(
    label: string,
    sequence: number,
    rows: Array<{ label: string; sequence: number }>,
  ) {
    const normalized = label.trim().toLowerCase();
    if (
      normalized === "registration fee" ||
      normalized === "registration + first month"
    ) {
      return label;
    }
    const monthly = rows.filter((item) => {
      const name = item.label.trim().toLowerCase();
      return (
        name !== "registration fee" && name !== "registration + first month"
      );
    });
    const index = monthly.findIndex((item) => item.sequence === sequence) + 1;
    return index > 0 ? `#${index} · ${label}` : label;
  }

  private buildMobileFeeDisplay(row: StudentFeeConfiguration) {
    const registrationFee = Number(row.registrationFee);
    const courseFee = Number(row.courseFee);
    const totalPayable = Number(row.totalPayable);
    const monthlyFee = Number(row.monthlyFee);
    const amountDue = totalPayable;

    switch (row.feeRule) {
      case "REG_PLUS_FIRST_MONTH":
        return {
          paymentStructure: "monthly" as const,
          feeRuleLabel: "Registration + 1st Month",
          planLabel: `Monthly plan · ${row.durationMonths} months`,
          amountDue,
          displayLines: [
            { label: "Registration fee", amount: registrationFee },
            { label: "Monthly installment", amount: monthlyFee },
            {
              label: "Due now (Reg + 1st month)",
              amount: amountDue,
              highlight: true,
            },
          ],
        };
      case "REG_ONLY":
        return {
          paymentStructure: "monthly" as const,
          feeRuleLabel: "Registration Only",
          planLabel: "Registration now · monthly installments later",
          amountDue,
          displayLines: [
            {
              label: "Registration fee (due now)",
              amount: registrationFee,
              highlight: true,
            },
            {
              label: "Monthly installment (after due date)",
              amount: monthlyFee,
            },
          ],
        };
      case "CUSTOM":
        return {
          paymentStructure: "full" as const,
          feeRuleLabel: "Custom Plan",
          planLabel: `Custom full payment · ${row.durationMonths} months`,
          amountDue,
          displayLines: [
            { label: "Registration fee", amount: registrationFee },
            { label: "Course fee", amount: courseFee },
            { label: "Total payable", amount: totalPayable, highlight: true },
          ],
        };
      case "REG_PLUS_FULL_COURSE":
      default:
        return {
          paymentStructure: "full" as const,
          feeRuleLabel: "Registration + Full Course",
          planLabel: `Full course · ${row.durationMonths} months`,
          amountDue,
          displayLines: [
            { label: "Registration fee", amount: registrationFee },
            { label: "Course fee (full)", amount: courseFee },
            { label: "Total payable", amount: totalPayable, highlight: true },
          ],
        };
    }
  }

  /** All fee summaries for a franchise — used by Fee Dues and dashboards. */
  async listSummariesForFranchise(franchiseId: string) {
    const configs = await this.repo.findAll({
      where: { franchiseId } as never,
    });
    return configs.map((row) => ({
      studentId: row.studentId,
      ...this.toListSummary(row),
    }));
  }

  async attachSummaries<T extends { id: number }>(students: T[]) {
    if (students.length === 0) return students;
    const configs = await this.repo.findByStudentIds(students.map((s) => s.id));
    const byStudentId = new Map<number, StudentFeeConfiguration>(
      configs.map((c) => [c.studentId, c]),
    );
    for (const student of students) {
      const summary = this.toListSummary(byStudentId.get(student.id) ?? null);
      if (typeof (student as { set?: unknown }).set === "function") {
        (
          student as unknown as {
            set: (key: string, value: unknown) => void;
          }
        ).set("feeConfiguration", summary);
      } else {
        (student as { feeConfiguration?: unknown }).feeConfiguration = summary;
      }
    }
    return students;
  }

  private toListSummary(row: StudentFeeConfiguration | null) {
    if (!row) {
      return {
        configured: false,
        nextDueDate: null,
        nextDueAmount: null,
        totalPayable: null,
        planTotal: null,
        monthlyInstallment: null,
      };
    }
    const registrationFee = Number(row.registrationFee);
    const courseFee = Number(row.courseFee);
    const monthlyFee = Number(row.monthlyFee);
    return {
      configured: true,
      nextDueDate: row.nextDueDate,
      nextDueAmount: Number(row.nextDueAmount ?? 0),
      /** Lump due for full-pay rules; for installment rules, use nextDueAmount. */
      totalPayable: Number(row.totalPayable),
      /** Full plan value: registration + entire course fee. */
      planTotal: this.roundMoney(registrationFee + courseFee),
      monthlyInstallment: this.roundMoney(monthlyFee),
      feeRule: row.feeRule,
    };
  }

  private toResponse(row: StudentFeeConfiguration) {
    return {
      id: row.id,
      studentId: row.studentId,
      franchiseId: row.franchiseId,
      feeRule: row.feeRule,
      registrationFee: Number(row.registrationFee),
      courseFee: Number(row.courseFee),
      totalPayable: Number(row.totalPayable),
      monthlyFee: Number(row.monthlyFee),
      startDate: row.startDate,
      endDate: row.endDate,
      isManualEndDate: row.isManualEndDate,
      durationOption: row.durationOption,
      durationMonths: row.durationMonths,
      sessionsOption: row.sessionsOption,
      sessionsPerMonth: row.sessionsPerMonth,
      installmentDays: row.installmentDays,
      nextDueDate: row.nextDueDate,
      nextDueAmount: row.nextDueAmount != null ? Number(row.nextDueAmount) : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private installmentLabelForRow(
    row: StudentFeeConfiguration,
    paidAmount: number,
  ) {
    const monthly = Number(row.monthlyFee);
    const reg = Number(row.registrationFee);
    const total = Number(row.totalPayable);
    if (row.feeRule === "REG_PLUS_FULL_COURSE" || row.feeRule === "CUSTOM") {
      return row.feeRule === "CUSTOM"
        ? "Custom plan — full payment"
        : "Registration + full course fee";
    }
    if (row.feeRule === "REG_PLUS_FIRST_MONTH" && paidAmount === total) {
      return "Registration + first month";
    }
    if (row.feeRule === "REG_ONLY" && paidAmount === reg) {
      return "Registration fee";
    }
    if (paidAmount === monthly) {
      return "Monthly installment";
    }
    return "Fee installment";
  }

  private isInstallmentPaidInLedger(
    payments: Awaited<
      ReturnType<StudentFeePaymentRepository["findByStudentId"]>
    >,
    sequence: number,
  ): boolean {
    if (
      payments.some((payment) => Number(payment.installmentSequence) === sequence)
    ) {
      return true;
    }
    const sorted = [...payments].sort(
      (a, b) => new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime(),
    );
    const atIndex = sorted[sequence - 1];
    return Boolean(
      atIndex &&
        (atIndex.installmentSequence == null ||
          Number(atIndex.installmentSequence) === sequence),
    );
  }

  private findFirstUnpaidSequence(
    config: StudentFeeConfiguration,
    payments: Awaited<
      ReturnType<StudentFeePaymentRepository["findByStudentId"]>
    >,
  ): number | null {
    const rows = buildStudentFeeHistoryRows(config, payments);
    const open = rows.find((row) => row.status !== "PAID");
    return open?.sequence ?? null;
  }

  private resolveNextDueForOpenInstallment(
    config: StudentFeeConfiguration,
    open: ReturnType<typeof buildStudentFeeHistoryRows>[number] | undefined,
  ): { nextDueDate: string | null; nextDueAmount: number } {
    const upfrontPlan =
      config.feeRule === "REG_PLUS_FULL_COURSE" || config.feeRule === "CUSTOM";
    if (upfrontPlan || !open) {
      return { nextDueDate: null, nextDueAmount: 0 };
    }
    return {
      nextDueDate: open.dueDate,
      nextDueAmount: this.roundMoney(Number(open.amount)),
    };
  }

  private async persistNextDueIfChanged(
    studentId: number,
    config: StudentFeeConfiguration,
    next: { nextDueDate: string | null; nextDueAmount: number },
  ) {
    const prevAmount =
      config.nextDueAmount != null ? Number(config.nextDueAmount) : null;
    const sameDate = (config.nextDueDate ?? null) === next.nextDueDate;
    const sameAmount =
      prevAmount != null &&
      Math.abs(prevAmount - next.nextDueAmount) < 0.01 &&
      next.nextDueAmount > 0;
    const bothClosed =
      (config.nextDueDate == null || Number(config.nextDueAmount) <= 0) &&
      next.nextDueAmount <= 0;
    if ((sameDate && sameAmount) || bothClosed) {
      return;
    }
    await this.repo.update({ studentId } as any, {
      nextDueDate: next.nextDueDate,
      nextDueAmount: next.nextDueAmount,
    } as any);
  }

  private recomputeNextDueAfterPayments(
    config: StudentFeeConfiguration,
    payments: Awaited<
      ReturnType<StudentFeePaymentRepository["findByStudentId"]>
    >,
  ): { nextDueDate: string | null; nextDueAmount: number } {
    const rows = buildStudentFeeHistoryRows(config, payments);
    const open = rows.find((row) => row.status !== "PAID");
    if (!open) {
      return { nextDueDate: null, nextDueAmount: 0 };
    }
    return {
      nextDueDate: open.dueDate,
      nextDueAmount: this.roundMoney(Number(open.amount)),
    };
  }

  private async deletePaymentForSequence(
    studentId: number,
    sequence: number,
    payments: Awaited<
      ReturnType<StudentFeePaymentRepository["findByStudentId"]>
    >,
  ) {
    let payment = await this.paymentRepo.findByStudentAndSequence(
      studentId,
      sequence,
    );
    if (!payment) {
      payment = payments[sequence - 1] ?? null;
    }
    if (payment) {
      await this.paymentRepo.destroy({ id: payment.id } as never);
    }
  }

  private async assertStudentInFranchise(studentId: number, franchiseId: string) {
    const student = await this.studentRepo.findById(studentId);
    if (!student || student.franchiseId !== franchiseId) {
      throw new ErrorException("NOT_FOUND", "Student not found");
    }
  }

  private addDays(isoDate: string, days: number) {
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) {
      const today = new Date();
      today.setDate(today.getDate() + days);
      return today.toISOString().slice(0, 10);
    }
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  }

  private roundMoney(value: number) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }
}
