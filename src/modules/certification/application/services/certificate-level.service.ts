import { Injectable } from "@nestjs/common";
import { CertificateTemplateLevelRepository } from "../../infrastructure/repositories/certificate-template-level.repository";
import { CertificateTemplateRepository } from "../../infrastructure/repositories/certificate-template.repository";

/**
 * Attaching certificate templates (the program pool) to levels — the mirror of
 * inventory's level-materials binding. Idempotent attach, best-effort bulk assign
 * (Promise.allSettled), and detach. When a student completes a level, every
 * template listed here is issued.
 */
@Injectable()
export class CertificateLevelService {
  constructor(
    private readonly levelTemplates: CertificateTemplateLevelRepository,
    private readonly templates: CertificateTemplateRepository,
  ) {}

  /** Templates attached to a level, in attachment order, as pool summaries. */
  async listForLevel(levelId: number) {
    const attached = await this.levelTemplates.findByLevelId(levelId);
    if (!attached.length) return [];
    const templates = await this.templates.findByIds(
      attached.map((a) => a.certificateTemplateId),
    );
    const byId = new Map(templates.map((t) => [t.id, t]));
    return attached
      .map((a) => {
        const t = byId.get(a.certificateTemplateId);
        if (!t) return null;
        const p = t.get({ plain: true }) as any;
        return {
          id: p.id,
          programId: p.programId,
          name: p.name,
          certificateTitle: p.certificateTitle,
          issuerName: p.issuerName,
          isActive: p.isActive,
          displayOrder: a.displayOrder ?? null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }

  /** Idempotent attach: returns the existing link if already attached. */
  async replaceLevelTemplate(
    levelId: number,
    certificateTemplateId: number,
    adminId: number,
    displayOrder: number | null = null,
  ) {
    const existing = await this.levelTemplates.findByLevelIdAndTemplateId(
      levelId,
      certificateTemplateId,
    );
    if (existing) return existing;
    return this.levelTemplates.createTemplate(
      levelId,
      certificateTemplateId,
      displayOrder,
      adminId,
    );
  }

  /** Best-effort bulk attach; returns counts so the caller can surface failures. */
  async bulkAssignLevelTemplates(
    levelId: number,
    items: Array<{ certificateTemplateId: number; displayOrder?: number }>,
    adminId: number,
  ): Promise<{ assigned: number; failed: number[] }> {
    const results = await Promise.allSettled(
      items.map((item) =>
        this.replaceLevelTemplate(
          levelId,
          item.certificateTemplateId,
          adminId,
          item.displayOrder ?? null,
        ),
      ),
    );
    const failed = results
      .map((r, i) =>
        r.status === "rejected" ? items[i].certificateTemplateId : null,
      )
      .filter((x): x is number => x !== null);
    return { assigned: items.length - failed.length, failed };
  }

  async removeLevelTemplate(
    levelId: number,
    certificateTemplateId: number,
  ): Promise<void> {
    await this.levelTemplates.deleteByLevelAndTemplate(
      levelId,
      certificateTemplateId,
    );
  }
}
