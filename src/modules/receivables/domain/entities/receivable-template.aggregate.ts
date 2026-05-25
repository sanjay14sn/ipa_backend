import { assertValidReceivableTemplateInput } from "../validators/receivable-template.validator";
import {
  RECEIVABLE_CYCLE_DAY,
  RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
} from "../value-objects/receivable-cycle-policy.value-object";
import { RECEIVABLE_SOURCE_DRAFT_TYPE } from "../value-objects/receivable-standing.value-object";

export interface ReceivableTemplateProps {
  id: number;
  sourceDraftType: string;
  sourceDraftId: string;
  franchiseId: string;
  franchiseeId: number;
  franchiseFeePrincipal: number;
  downPaymentAmount: number | null;
  installmentMonths: number;
  cycleDay: number;
  shortMonthThresholdDays: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export class ReceivableTemplateAggregate {
  private constructor(private readonly props: ReceivableTemplateProps) {}

  static create(input: {
    sourceDraftId: string;
    franchiseId: string;
    franchiseeId: number;
    franchiseFeePrincipal: number;
    downPaymentAmount?: number | null;
    installmentMonths: number;
  }) {
    assertValidReceivableTemplateInput(input);
    return new ReceivableTemplateAggregate({
      id: 0,
      sourceDraftType: RECEIVABLE_SOURCE_DRAFT_TYPE,
      sourceDraftId: input.sourceDraftId,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      franchiseFeePrincipal: Number(input.franchiseFeePrincipal),
      downPaymentAmount:
        input.downPaymentAmount == null || Number(input.downPaymentAmount) <= 0
          ? null
          : Number(input.downPaymentAmount),
      installmentMonths: input.installmentMonths,
      cycleDay: RECEIVABLE_CYCLE_DAY,
      shortMonthThresholdDays: RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
    });
  }

  static reconstitute(props: ReceivableTemplateProps) {
    return new ReceivableTemplateAggregate(props);
  }

  matchesApprovalInput(input: {
    franchiseeId: number;
    franchiseFeePrincipal: number;
  }) {
    return (
      this.props.franchiseeId === input.franchiseeId &&
      Number(this.props.franchiseFeePrincipal) ===
        Number(input.franchiseFeePrincipal)
    );
  }

  toProps(): ReceivableTemplateProps {
    return { ...this.props };
  }
}
