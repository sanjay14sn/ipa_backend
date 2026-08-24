import { Injectable } from "@nestjs/common";
import { ErrorException } from "@shared/errors/error-exception";
import { SaveStudentFeeConfigurationDto } from "../dto/save-student-fee-configuration.dto";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentFeeConfigurationRepository } from "../../infrastructure/repositories/student-fee-configuration.repository";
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
    } else if (input.feeRule === "REG_PLUS_FIRST_MONTH") {
      nextDueAmount = totalPayable;
    } else if (input.feeRule === "REG_ONLY") {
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
      nextDueDate: totals.nextDueDate,
      nextDueAmount: totals.nextDueAmount,
      updatedBy: actorId,
    };

    const existing = await this.repo.findByStudentId(studentId);
    if (existing) {
      await this.repo.update({ studentId } as any, payload as any);
      const updated = await this.repo.findByStudentId(studentId);
      return this.toResponse(updated!);
    }

    const created = await this.repo.create({
      ...payload,
      createdBy: actorId,
    } as any);
    return this.toResponse(created);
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

    return {
      configured: true,
      amountDue: display.amountDue,
      nextInstallmentAmount: Number(row.nextDueAmount ?? row.monthlyFee ?? 0),
      nextDueAt: row.nextDueDate,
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
    };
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

  async attachSummaries<T extends { id: number }>(students: T[]) {
    if (students.length === 0) return students;
    const configs = await this.repo.findByStudentIds(students.map((s) => s.id));
    const byStudentId = new Map<number, StudentFeeConfiguration>(
      configs.map((c) => [c.studentId, c]),
    );
    for (const student of students) {
      (student as any).feeConfiguration = this.toListSummary(
        byStudentId.get(student.id) ?? null,
      );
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
      };
    }
    return {
      configured: true,
      nextDueDate: row.nextDueDate,
      nextDueAmount: Number(row.nextDueAmount ?? row.monthlyFee ?? 0),
      totalPayable: Number(row.totalPayable),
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
