import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { CertificateTemplateLevel } from "../persistence/certificate-template-level.model";

/**
 * Attachment of certificate templates to levels (many-to-many). Mirrors
 * `InventoryLevelTemplateRepository` (materials → level): idempotent attach,
 * detach by pair, and cascade-detach when a template is deleted.
 */
@Injectable()
export class CertificateTemplateLevelRepository extends BaseRepository<
  CertificateTemplateLevel,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CertificateTemplateLevel, s);
  }

  async findByLevelId(levelId: number): Promise<CertificateTemplateLevel[]> {
    return this.findAll({
      where: { levelId } as any,
      order: [
        ["displayOrder", "ASC"],
        ["certificateTemplateId", "ASC"],
      ],
    } as any);
  }

  async findByLevelIds(
    levelIds: number[],
  ): Promise<CertificateTemplateLevel[]> {
    if (!levelIds.length) return [];
    return this.findAll({
      where: { levelId: { [Op.in]: levelIds } } as any,
    } as any);
  }

  async findByLevelIdAndTemplateId(
    levelId: number,
    certificateTemplateId: number,
  ): Promise<CertificateTemplateLevel | null> {
    return this.findOne({ levelId, certificateTemplateId } as any);
  }

  async createTemplate(
    levelId: number,
    certificateTemplateId: number,
    displayOrder: number | null,
    createdBy: number | null,
  ): Promise<CertificateTemplateLevel> {
    return this.create({
      levelId,
      certificateTemplateId,
      displayOrder,
      createdBy,
    } as any);
  }

  async deleteByLevelAndTemplate(
    levelId: number,
    certificateTemplateId: number,
  ): Promise<void> {
    await this.destroy({ levelId, certificateTemplateId } as any);
  }

  /** Detach a template from every level (called before deleting the template). */
  async deleteByTemplateId(certificateTemplateId: number): Promise<void> {
    await this.destroy({ certificateTemplateId } as any);
  }
}
