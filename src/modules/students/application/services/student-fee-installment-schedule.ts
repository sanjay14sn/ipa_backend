import type { StudentFeeConfiguration } from "../../infrastructure/persistence/student-fee-configuration.model";
import type { StudentFeePayment } from "../../infrastructure/persistence/student-fee-payment.model";

export type InstallmentStatus = "PAID" | "UPCOMING" | "OVERDUE" | "SCHEDULED";

export interface InstallmentHistoryRow {
  sequence: number;
  label: string;
  amount: number;
  dueDate: string | null;
  paidAt: string | null;
  status: InstallmentStatus;
  paymentId: number | null;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function sortPaymentsForAllocation(
  payments: StudentFeePayment[],
): StudentFeePayment[] {
  return [...payments].sort((a, b) => {
    const seqA = a.installmentSequence;
    const seqB = b.installmentSequence;
    if (seqA != null && seqB != null && seqA !== seqB) {
      return Number(seqA) - Number(seqB);
    }
    if (seqA != null && seqB == null) return -1;
    if (seqA == null && seqB != null) return 1;
    return new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime();
  });
}

function resolveSlotAmountDue(
  config: StudentFeeConfiguration,
  item: ExpectedInstallment,
  index: number,
): number {
  if (index === 0 && config.feeRule === "REG_PLUS_FIRST_MONTH") {
    return roundMoney(
      Number(config.registrationFee) + Number(config.monthlyFee),
    );
  }
  return roundMoney(item.amount);
}

export function getExpectedInstallmentsForConfig(
  config: StudentFeeConfiguration,
): ExpectedInstallment[] {
  return buildExpectedInstallments(config);
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    const today = new Date();
    today.setDate(today.getDate() + days);
    return today.toISOString().slice(0, 10);
  }
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function compareDatesOnly(a: string, b: string): number {
  return new Date(a).getTime() - new Date(b).getTime();
}

function todayIso(): string {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

type ExpectedInstallment = {
  label: string;
  amount: number;
  dueDate: string;
};

function addMonths(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  const anchorDay = day;
  const target = new Date(year, month - 1 + months, 1);
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  target.setDate(Math.min(anchorDay, lastDay));
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, "0");
  const dd = String(target.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function appendMonthlyInstallments(
  items: ExpectedInstallment[],
  firstDue: string,
  count: number,
  monthlyFee: number,
): void {
  let due = firstDue;
  for (let i = 0; i < count; i++) {
    items.push({
      label: "Monthly installment",
      amount: monthlyFee,
      dueDate: due,
    });
    due = addMonths(due, 1);
  }
}

function buildExpectedInstallments(
  row: StudentFeeConfiguration,
): ExpectedInstallment[] {
  const installmentDays = Math.max(1, Number(row.installmentDays) || 30);
  const durationMonths = Math.max(1, Number(row.durationMonths) || 1);
  const monthlyFee = Number(row.monthlyFee);
  const registrationFee = Number(row.registrationFee);
  const totalPayable = Number(row.totalPayable);
  const items: ExpectedInstallment[] = [];

  let due = addDays(String(row.startDate), installmentDays);

  switch (row.feeRule) {
    case "REG_PLUS_FULL_COURSE":
    case "CUSTOM":
      items.push({
        label:
          row.feeRule === "CUSTOM"
            ? "Custom plan — full payment"
            : "Registration + full course fee",
        amount: totalPayable,
        dueDate: due,
      });
      return items;
    case "REG_PLUS_FIRST_MONTH":
      items.push({
        label: "Registration + first month",
        amount: roundMoney(registrationFee + monthlyFee),
        dueDate: String(row.startDate).slice(0, 10),
      });
      appendMonthlyInstallments(
        items,
        due,
        Math.max(0, durationMonths - 1),
        monthlyFee,
      );
      return items;
    case "REG_ONLY":
      items.push({
        label: "Registration fee",
        amount: registrationFee,
        dueDate: String(row.startDate).slice(0, 10),
      });
      appendMonthlyInstallments(items, due, durationMonths, monthlyFee);
      return items;
    default:
      items.push({
        label: "Registration + full course fee",
        amount: totalPayable,
        dueDate: due,
      });
      return items;
  }
}

function dueDateToPaidAtIso(dueDate: string): string {
  return `${dueDate.slice(0, 10)}T12:00:00.000Z`;
}

function resolveOpenStatus(dueDate: string): InstallmentStatus {
  const cmp = compareDatesOnly(dueDate, todayIso());
  if (cmp < 0) return "OVERDUE";
  if (cmp === 0) return "UPCOMING";
  return "SCHEDULED";
}

export function buildStudentFeeHistoryRows(
  config: StudentFeeConfiguration,
  payments: StudentFeePayment[],
): InstallmentHistoryRow[] {
  const expected = buildExpectedInstallments(config);
  const configMarkedClosed =
    config.nextDueDate == null ||
    config.nextDueAmount == null ||
    Number(config.nextDueAmount) <= 0;

  const paidRecords = sortPaymentsForAllocation(payments);

  if (configMarkedClosed && paidRecords.length === 0) {
    return expected.map((item, index) => ({
      sequence: index + 1,
      label: item.label,
      amount: resolveSlotAmountDue(config, item, index),
      dueDate: item.dueDate,
      paidAt: dueDateToPaidAtIso(item.dueDate),
      status: "PAID" as const,
      paymentId: null,
    }));
  }

  const nextDueDate = config.nextDueDate
    ? String(config.nextDueDate)
    : null;

  let paymentIndex = 0;
  let carryAmount = 0;
  let carryPaidAt: string | null = null;
  let carryPaymentId: number | null = null;

  return expected.map((item, index) => {
    const sequence = index + 1;
    const amountDue = resolveSlotAmountDue(config, item, index);

    if (
      (config.feeRule === "REG_ONLY" && item.label === "Registration fee") ||
      (config.feeRule === "REG_PLUS_FIRST_MONTH" &&
        item.label === "Registration + first month")
    ) {
      return {
        sequence,
        label: item.label,
        amount: amountDue,
        dueDate: item.dueDate,
        paidAt: dueDateToPaidAtIso(item.dueDate),
        status: "PAID" as const,
        paymentId: null,
      };
    }
    let remaining = amountDue;
    let paidAt: string | null = null;
    let paymentId: number | null = null;

    if (carryAmount > 0) {
      if (carryAmount >= remaining - 0.009) {
        paidAt = carryPaidAt;
        paymentId = carryPaymentId;
        carryAmount = roundMoney(carryAmount - remaining);
        remaining = 0;
      } else {
        remaining = roundMoney(remaining - carryAmount);
        carryAmount = 0;
      }
    }

    while (remaining > 0.009 && paymentIndex < paidRecords.length) {
      const payment = paidRecords[paymentIndex];
      const paymentAmount = roundMoney(Number(payment.amount));
      paymentIndex += 1;

      if (paymentAmount <= remaining + 0.009) {
        remaining = roundMoney(remaining - paymentAmount);
        paidAt = new Date(payment.paidAt).toISOString();
        paymentId = payment.id;
      } else {
        carryAmount = roundMoney(paymentAmount - remaining);
        carryPaidAt = new Date(payment.paidAt).toISOString();
        carryPaymentId = payment.id;
        paidAt = carryPaidAt;
        paymentId = carryPaymentId;
        remaining = 0;
      }
    }

    if (remaining <= 0.009) {
      return {
        sequence,
        label: item.label,
        amount: amountDue,
        dueDate: item.dueDate,
        paidAt,
        status: "PAID" as const,
        paymentId,
      };
    }

    const isCurrent =
      nextDueDate != null && item.dueDate === nextDueDate;

    if (isCurrent) {
      const storedAmount = Number(config.nextDueAmount ?? amountDue);
      const upfrontAmount =
        config.feeRule === "REG_ONLY"
          ? Number(config.registrationFee)
          : config.feeRule === "REG_PLUS_FIRST_MONTH"
            ? Number(config.registrationFee) + Number(config.monthlyFee)
            : null;
      const storedIsUpfront =
        upfrontAmount != null &&
        Math.abs(storedAmount - upfrontAmount) < 0.01 &&
        Math.abs(amountDue - upfrontAmount) > 0.01;
      return {
        sequence,
        label: item.label,
        amount: storedIsUpfront ? amountDue : storedAmount,
        dueDate: item.dueDate,
        paidAt: null,
        status: resolveOpenStatus(item.dueDate),
        paymentId: null,
      };
    }

    const status =
      compareDatesOnly(item.dueDate, todayIso()) < 0 ? "OVERDUE" : "SCHEDULED";

    return {
      sequence,
      label: item.label,
      amount: amountDue,
      dueDate: item.dueDate,
      paidAt: null,
      status,
      paymentId: null,
    };
  });
}
