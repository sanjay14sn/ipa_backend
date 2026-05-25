import { Injectable } from "@nestjs/common";
import {
  InvalidReceivableTemplateError,
  ReceivableTemplateNotFoundError,
} from "../../receivables.errors";
import { ReceivableTemplateAggregate } from "../../domain/entities/receivable-template.aggregate";
import { ReceivableTemplateRepository } from "../../infrastructure/repositories/receivable-template.repository";

@Injectable()
export class ReceivableTemplateService {
  constructor(private readonly templates: ReceivableTemplateRepository) {}

  async upsertOnboardingTemplate(input: {
    sourceDraftId: string;
    franchiseId: string;
    franchiseeId: number;
    franchiseFeePrincipal: number;
    downPaymentAmount?: number | null;
    installmentMonths: number;
  }) {
    const template = ReceivableTemplateAggregate.create(input);
    return this.templates.upsert(template).then((saved) => saved.toProps());
  }

  async clearOnboardingTemplate(sourceDraftId: string) {
    await this.templates.deleteBySourceDraft(sourceDraftId);
    return { cleared: true };
  }

  async getOnboardingTemplate(sourceDraftId: string) {
    const template = await this.templates.findBySourceDraft(sourceDraftId);
    return template?.toProps() ?? null;
  }

  async getApprovalReadiness(input: {
    sourceDraftId: string;
    franchiseeId: number;
    franchiseFeePrincipal: number;
  }) {
    const template = await this.templates.findBySourceDraft(
      input.sourceDraftId,
    );
    if (!template) {
      return {
        ready: false,
        templateId: null,
        reason: "Receivable template is missing",
      };
    }
    if (!template.matchesApprovalInput(input)) {
      return {
        ready: false,
        templateId: template.toProps().id,
        reason: "Receivable template does not match the approval terms",
      };
    }
    return {
      ready: true,
      templateId: template.toProps().id,
      reason: null,
    };
  }

  async assertReadyForApproval(input: {
    sourceDraftId: string;
    franchiseeId: number;
    franchiseFeePrincipal: number;
  }) {
    const readiness = await this.getApprovalReadiness(input);
    if (!readiness.ready) {
      throw new InvalidReceivableTemplateError(
        readiness.reason ?? "Receivable template is not ready for approval",
      );
    }
    if (readiness.templateId == null) {
      throw new ReceivableTemplateNotFoundError();
    }
    return readiness;
  }
}
