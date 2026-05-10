import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Op, UniqueConstraintError } from '@sequelize/core';
import { TransactionService } from '@infra/database/transaction.service';
import { Level } from '@academic-catalog/infrastructure/persistence/level.model';
import { Program } from '@academic-catalog/infrastructure/persistence/program.model';
import { ProgramRepository } from '@academic-catalog/infrastructure/repositories/program.repository';
import { CITrainingLevelService } from '@academic-catalog/application/services/ci-training-level.service';
import { AgreementsService } from '@contracting/application/services/agreements.service';
import { FranchiseRepository } from '@franchise-network/infrastructure/repositories/franchise.repository';
import { InventoryItem } from '../../infrastructure/persistence/inventory-item.model';
import { InventoryBalance } from '../../infrastructure/persistence/inventory-balance.model';
import { InventoryCategoryRecord } from '../../infrastructure/persistence/inventory-category.model';
import { InventoryLevelTemplate } from '../../infrastructure/persistence/inventory-level-template.model';
import { InventoryCITrainingLevelTemplate } from '../../infrastructure/persistence/inventory-ci-training-level-template.model';
import { ProgramKit } from '../../infrastructure/persistence/program-kit.model';
import { FranchiseProgramKit } from '../../infrastructure/persistence/franchise-program-kit.model';
import { AssignProgramKitDto } from '../dto/assign-program-kit.dto';
import { UpdateProgramKitDto } from '../dto/update-program-kit.dto';
import { SetFranchiseProgramKitSelectionDto } from '../dto/set-franchise-program-kit-selection.dto';

type InventoryListParams = {
  page?: number;
  limit?: number;
  search?: string;
  programId?: number;
  levelId?: number;
  status?: string;
};

@Injectable()
export class InventoryQueryService {
  constructor(
    private readonly transactionService: TransactionService,
    private readonly programRepo: ProgramRepository,
    private readonly ciTrainingLevels: CITrainingLevelService,
    private readonly franchiseRepo: FranchiseRepository,
    private readonly agreements: AgreementsService,
  ) {}

  async listAll() {
    const rows = await InventoryItem.findAll({
      order: [['name', 'ASC']],
    } as any);
    return this.toSummaryList(rows);
  }

  async getInventoryItemSummary(inventoryItemId: number) {
    const [summary] = await this.getInventoryItemSummaries([inventoryItemId]);
    return summary ?? null;
  }

  async getInventoryItemSummaries(inventoryItemIds: number[]) {
    const uniqueIds = [...new Set(inventoryItemIds.filter(Boolean))];
    if (uniqueIds.length === 0) {
      return [];
    }

    const rows = await InventoryItem.findAll({
      where: { id: { [Op.in]: uniqueIds } } as any,
      order: [['name', 'ASC']],
    } as any);
    const summaries = await this.toSummaryList(rows);
    return summaries.map((row) => ({
      id: row.id,
      name: row.name,
      sku: row.sku,
      isActive: row.isActive,
    }));
  }

  async getReplenishmentInputs(inventoryItemId: number) {
    const [summary] = await this.toSummaryList(
      await InventoryItem.findAll({
        where: { id: inventoryItemId } as any,
        order: [['name', 'ASC']],
      } as any),
    );
    if (!summary) {
      return null;
    }

    const suggestedOrderQty = Math.max(
      summary.reorderPoint + summary.safetyStock - summary.availableQty - summary.onOrderQty,
      1,
    );

    return {
      inventoryItemId: summary.id,
      itemName: summary.name,
      sku: summary.sku,
      reorderPoint: summary.reorderPoint,
      safetyStock: summary.safetyStock,
      availableQty: summary.availableQty,
      onOrderQty: summary.onOrderQty,
      suggestedOrderQty,
    };
  }

  async listPaginated(params: InventoryListParams) {
    const page = Math.max(1, Number(params.page ?? 1));
    const limit = Math.max(1, Number(params.limit ?? 10));
    const all = await this.listFiltered(params);
    const start = (page - 1) * limit;
    const rows = all.slice(start, start + limit);

    return {
      data: rows,
      meta: {
        total: all.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(all.length / limit)),
      },
    };
  }

  async listForLevel(levelId: number) {
    const templates = await InventoryLevelTemplate.findAll({
      where: { levelId } as any,
      order: [['inventoryItemId', 'ASC']],
    } as any);
    const items = await InventoryItem.findAll({
      where: {
        id: { [Op.in]: templates.map((template) => template.inventoryItemId) },
      } as any,
      order: [['name', 'ASC']],
    } as any);
    const summaries = await this.toSummaryList(items);
    const byItemId = new Map(
      templates.map((template) => [template.inventoryItemId, template]),
    );

    return summaries.map((item) => ({
      ...item,
      defaultQuantity: byItemId.get(item.id)?.defaultQuantity ?? null,
    }));
  }

  async listForTrainingLevel(trainingLevelId: number) {
    await this.requireTrainingLevel(trainingLevelId);
    const templates = await InventoryCITrainingLevelTemplate.findAll({
      where: { ciTrainingLevelId: trainingLevelId } as any,
      order: [['inventoryItemId', 'ASC']],
    } as any);
    const items = await InventoryItem.findAll({
      where: {
        id: { [Op.in]: templates.map((template) => template.inventoryItemId) },
      } as any,
      order: [['name', 'ASC']],
    } as any);
    const summaries = await this.toSummaryList(items);
    const byItemId = new Map(
      templates.map((template) => [template.inventoryItemId, template]),
    );

    return summaries.map((item) => ({
      ...item,
      defaultQuantity: byItemId.get(item.id)?.defaultQuantity ?? null,
    }));
  }

  async listKitItems() {
    const rows = await InventoryItem.findAll({
      where: { isActive: true } as any,
      order: [['name', 'ASC']],
    } as any);
    return this.toSummaryList(rows);
  }

  async listProgramKitItems(programId: number) {
    await this.requireProgram(programId);
    const rows = (await ProgramKit.findAll({
      where: { programId } as any,
      order: [['id', 'ASC']],
    } as any)) as ProgramKit[];
    return this.toProgramKitResponse(rows);
  }

  async assignProgramKitItem(programId: number, dto: AssignProgramKitDto) {
    await this.requireProgram(programId);
    await this.requireActiveInventoryItem(dto.inventoryId);

    const existing = await ProgramKit.findOne({
      where: {
        programId,
        inventoryItemId: dto.inventoryId,
      } as any,
    } as any);
    if (existing) {
      throw new ConflictException('This item is already assigned to this program');
    }

    try {
      const row = await ProgramKit.create({
        programId,
        inventoryItemId: dto.inventoryId,
        defaultQuantity: dto.defaultQuantity ?? 1,
        isActive: true,
      } as any);
      return (await this.toProgramKitResponse([row]))[0];
    } catch (e) {
      if (e instanceof UniqueConstraintError) {
        throw new ConflictException('This item is already assigned to this program');
      }
      throw e;
    }
  }

  async bulkAssignProgramKitItems(
    programId: number,
    items: Array<{ inventoryId: number; defaultQuantity?: number }>,
  ): Promise<{ assigned: number; failed: number[] }> {
    const results = await Promise.allSettled(
      items.map((item) =>
        this.assignProgramKitItem(programId, {
          inventoryId: item.inventoryId,
          defaultQuantity: item.defaultQuantity,
        }),
      ),
    );
    const failed = results
      .map((r, i) => (r.status === 'rejected' ? items[i].inventoryId : null))
      .filter((x): x is number => x !== null);
    return { assigned: items.length - failed.length, failed };
  }

  async updateProgramKitItem(
    programId: number,
    programKitId: number,
    dto: UpdateProgramKitDto,
  ) {
    await this.requireProgram(programId);
    const current = await this.requireProgramKit(programId, programKitId);

    const patch: Record<string, unknown> = {};
    if (dto.defaultQuantity !== undefined) {
      patch.defaultQuantity = dto.defaultQuantity;
    }
    if (dto.isActive !== undefined) {
      patch.isActive = dto.isActive;
    }

    if (Object.keys(patch).length > 0) {
      await this.transactionService.run(async (t) => {
        await ProgramKit.update(patch as any, {
          where: { id: current.id } as any,
          transaction: t,
        } as any);
        if (dto.isActive === false) {
          await FranchiseProgramKit.destroy({
            where: { programKitId } as any,
            transaction: t,
          } as any);
        }
      });
    }

    const updated = await this.requireProgramKit(programId, programKitId);
    return (await this.toProgramKitResponse([updated]))[0];
  }

  async removeProgramKitItem(programId: number, programKitId: number) {
    await this.requireProgram(programId);
    await this.requireProgramKit(programId, programKitId);

    await this.transactionService.run(async (t) => {
      await FranchiseProgramKit.destroy({
        where: { programKitId } as any,
        transaction: t,
      } as any);
      await ProgramKit.destroy({
        where: { id: programKitId, programId } as any,
        transaction: t,
      } as any);
    });
  }

  async listFranchiseProgramKitItems(franchiseId: string, programId: number) {
    await this.requireFranchiseForProgram(franchiseId, programId);

    const [programKits, selections] = await Promise.all([
      ProgramKit.findAll({
        where: { programId, isActive: true } as any,
        order: [['id', 'ASC']],
      } as any) as Promise<ProgramKit[]>,
      this.findFranchiseSelections(franchiseId, programId),
    ]);

    const selectedIds = new Set(selections.map((row) => row.programKitId));
    const quantityByProgramKitId = new Map(selections.map((row) => [row.programKitId, row.quantity]));

    return this.toProgramKitResponse(programKits, selectedIds, quantityByProgramKitId);
  }

  async listAgreementKitItems(agreementId: number) {
    const ctx = await this.resolveAgreementKitContext(agreementId);
    const [programKits, selections] = await Promise.all([
      ProgramKit.findAll({
        where: { programId: ctx.programId, isActive: true } as any,
        order: [['id', 'ASC']],
      } as any) as Promise<ProgramKit[]>,
      this.findAgreementSelections(ctx.franchiseId, agreementId),
    ]);

    const selectedIds = new Set(selections.map((row) => row.programKitId));
    const quantityByProgramKitId = new Map(
      selections.map((row) => [row.programKitId, row.quantity]),
    );

    return this.toProgramKitResponse(
      programKits,
      selectedIds,
      quantityByProgramKitId,
    );
  }

  async listAllFranchiseKitItems(franchiseId: string) {
    const franchiseKits = await FranchiseProgramKit.findAll({
      where: { franchiseId } as any,
    } as any) as FranchiseProgramKit[];

    if (franchiseKits.length === 0) return [];

    const programKitIds = franchiseKits.map((fk) => fk.programKitId);
    const programKits = await ProgramKit.findAll({
      where: { id: { [Op.in]: programKitIds } } as any,
    } as any) as ProgramKit[];

    const programIds = [...new Set(programKits.map((pk) => pk.programId))];
    const inventoryItemIds = [...new Set(programKits.map((pk) => pk.inventoryItemId))];

    const [programs, inventoryItems] = await Promise.all([
      programIds.length > 0
        ? Program.findAll({ where: { id: { [Op.in]: programIds } } as any } as any)
        : Promise.resolve([]),
      inventoryItemIds.length > 0
        ? InventoryItem.findAll({ where: { id: { [Op.in]: inventoryItemIds } } as any } as any)
        : Promise.resolve([]),
    ]);

    const programById = new Map((programs as any[]).map((p: any) => [p.id, p]));
    const inventoryById = new Map((inventoryItems as any[]).map((i: any) => [i.id, i]));
    const programKitById = new Map(programKits.map((pk) => [pk.id, pk]));

    return franchiseKits
      .map((fk) => {
        const programKit = programKitById.get(fk.programKitId);
        if (!programKit) return null;
        const program = programById.get(programKit.programId) as any;
        const item = inventoryById.get(programKit.inventoryItemId) as any;
        if (!item) return null;
        return {
          id: fk.id,
          agreementId: fk.agreementId ?? null,
          programId: programKit.programId,
          programName: program?.name ?? null,
          inventoryId: programKit.inventoryItemId,
          itemName: item.name,
          sku: item.sku ?? null,
          quantity: fk.quantity ?? programKit.defaultQuantity ?? 1,
          status: fk.status,
          assignedAt: fk.assignedAt,
          dispatchedAt: fk.dispatchedAt,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row != null)
      .sort((a, b) => (a.programName ?? '').localeCompare(b.programName ?? '') || a.itemName.localeCompare(b.itemName));
  }

  async setFranchiseProgramKitItems(
    franchiseId: string,
    programId: number,
    dto: SetFranchiseProgramKitSelectionDto,
  ) {
    await this.requireFranchiseForProgram(franchiseId, programId);

    const programKitIds = dto.items.map((item) => item.programKitId);
    const uniqueProgramKitIds = new Set(programKitIds);
    if (uniqueProgramKitIds.size !== programKitIds.length) {
      throw new UnprocessableEntityException('Duplicate programKitId entries are not allowed');
    }

    const selectedProgramKits =
      programKitIds.length === 0
        ? []
        : await ProgramKit.findAll({
            where: {
              id: { [Op.in]: programKitIds },
              programId,
              isActive: true,
            } as any,
          } as any);

    if (selectedProgramKits.length !== programKitIds.length) {
      throw new UnprocessableEntityException(
        'Each selected program kit must belong to this program and be active',
      );
    }

    const quantityByProgramKitId = new Map(dto.items.map((item) => [item.programKitId, item.quantity]));

    await this.transactionService.run(async (t) => {
      const existing = await this.findFranchiseSelections(franchiseId, programId, t);
      if (existing.length > 0) {
        await FranchiseProgramKit.destroy({
          where: { id: { [Op.in]: existing.map((row) => row.id) } } as any,
          transaction: t,
        } as any);
      }

      if (programKitIds.length > 0) {
        await FranchiseProgramKit.bulkCreate(
          programKitIds.map((programKitId) => ({
            franchiseId,
            agreementId: null,
            programKitId,
            quantity: quantityByProgramKitId.get(programKitId) ?? 1,
            assignedAt: new Date(),
            status: 'Assigned',
            dispatchedAt: null,
          })) as any,
          { transaction: t },
        );
      }
    });

    return this.listFranchiseProgramKitItems(franchiseId, programId);
  }

  async setAgreementKitItems(
    agreementId: number,
    dto: SetFranchiseProgramKitSelectionDto,
  ) {
    const ctx = await this.resolveAgreementKitContext(agreementId);
    const programKitIds = dto.items.map((item) => item.programKitId);
    const uniqueProgramKitIds = new Set(programKitIds);
    if (uniqueProgramKitIds.size !== programKitIds.length) {
      throw new UnprocessableEntityException(
        'Duplicate programKitId entries are not allowed',
      );
    }

    const selectedProgramKits =
      programKitIds.length === 0
        ? []
        : await ProgramKit.findAll({
            where: {
              id: { [Op.in]: programKitIds },
              programId: ctx.programId,
              isActive: true,
            } as any,
          } as any);

    if (selectedProgramKits.length !== programKitIds.length) {
      throw new UnprocessableEntityException(
        'Each selected program kit must belong to this program and be active',
      );
    }

    const quantityByProgramKitId = new Map(
      dto.items.map((item) => [item.programKitId, item.quantity]),
    );

    await this.transactionService.run(async (t) => {
      const existing = await this.findAgreementSelections(
        ctx.franchiseId,
        agreementId,
        t,
      );
      if (existing.length > 0) {
        await FranchiseProgramKit.destroy({
          where: { id: { [Op.in]: existing.map((row) => row.id) } } as any,
          transaction: t,
        } as any);
      }

      if (programKitIds.length > 0) {
        await FranchiseProgramKit.bulkCreate(
          programKitIds.map((programKitId) => ({
            franchiseId: ctx.franchiseId,
            agreementId,
            programKitId,
            quantity: quantityByProgramKitId.get(programKitId) ?? 1,
            assignedAt: new Date(),
            status: 'Assigned',
            dispatchedAt: null,
          })) as any,
          { transaction: t },
        );
      }
    });

    return this.listAgreementKitItems(agreementId);
  }

  async seedFranchiseProgramKitItems(franchiseId: string, programId: number) {
    await this.requireFranchiseForProgram(franchiseId, programId);

    const kits = await ProgramKit.findAll({
      where: { programId, isActive: true } as any,
      order: [['id', 'ASC']],
    } as any);
    if (kits.length === 0) return;

    await this.transactionService.run(async (t) => {
      const existing = await this.findFranchiseSelections(franchiseId, programId, t);
      if (existing.length > 0) return;

      await FranchiseProgramKit.bulkCreate(
        kits.map((kit) => ({
          franchiseId,
          agreementId: null,
          programKitId: kit.id,
          quantity: kit.defaultQuantity ?? 1,
          assignedAt: new Date(),
          status: 'Assigned',
          dispatchedAt: null,
        })) as any,
        { transaction: t },
      );
    });
  }

  async replaceLevelTemplate(levelId: number, inventoryItemId: number, defaultQuantity = 1) {
    const existing = await InventoryLevelTemplate.findOne({
      where: { levelId, inventoryItemId } as any,
    } as any);
    if (existing) return existing;
    return InventoryLevelTemplate.create({
      levelId,
      inventoryItemId,
      defaultQuantity: Math.max(1, defaultQuantity),
    } as any);
  }

  async bulkAssignLevelItems(
    levelId: number,
    items: Array<{ inventoryId: number; defaultQuantity?: number }>,
  ): Promise<{ assigned: number; failed: number[] }> {
    const results = await Promise.allSettled(
      items.map((item) =>
        this.replaceLevelTemplate(
          levelId,
          item.inventoryId,
          item.defaultQuantity ?? 1,
        ),
      ),
    );
    const failed = results
      .map((r, i) => (r.status === 'rejected' ? items[i].inventoryId : null))
      .filter((x): x is number => x !== null);
    return { assigned: items.length - failed.length, failed };
  }

  async removeLevelTemplate(levelId: number, inventoryItemId: number) {
    await InventoryLevelTemplate.destroy({
      where: { levelId, inventoryItemId } as any,
    } as any);
  }

  async replaceTrainingLevelTemplate(
    trainingLevelId: number,
    inventoryItemId: number,
    defaultQuantity = 1,
  ) {
    await this.requireTrainingLevel(trainingLevelId);
    const existing = await InventoryCITrainingLevelTemplate.findOne({
      where: { ciTrainingLevelId: trainingLevelId, inventoryItemId } as any,
    } as any);
    if (existing) return existing;
    return InventoryCITrainingLevelTemplate.create({
      ciTrainingLevelId: trainingLevelId,
      inventoryItemId,
      defaultQuantity: Math.max(1, defaultQuantity),
    } as any);
  }

  async bulkAssignTrainingLevelItems(
    trainingLevelId: number,
    items: Array<{ inventoryId: number; defaultQuantity?: number }>,
  ): Promise<{ assigned: number; failed: number[] }> {
    const results = await Promise.allSettled(
      items.map((item) =>
        this.replaceTrainingLevelTemplate(
          trainingLevelId,
          item.inventoryId,
          item.defaultQuantity ?? 1,
        ),
      ),
    );
    const failed = results
      .map((r, i) => (r.status === 'rejected' ? items[i].inventoryId : null))
      .filter((x): x is number => x !== null);
    return { assigned: items.length - failed.length, failed };
  }

  async removeTrainingLevelTemplate(
    trainingLevelId: number,
    inventoryItemId: number,
  ) {
    await InventoryCITrainingLevelTemplate.destroy({
      where: { ciTrainingLevelId: trainingLevelId, inventoryItemId } as any,
    } as any);
  }

  async deleteItem(id: number) {
    const programKitRows = await ProgramKit.findAll({
      where: { inventoryItemId: id } as any,
      attributes: ['id'],
    } as any);
    const programKitIds = programKitRows.map((row) => row.id);
    if (programKitIds.length > 0) {
      await FranchiseProgramKit.destroy({
        where: { programKitId: { [Op.in]: programKitIds } } as any,
      } as any);
      await ProgramKit.destroy({
        where: { id: { [Op.in]: programKitIds } } as any,
      } as any);
    }
    await InventoryLevelTemplate.destroy({ where: { inventoryItemId: id } as any } as any);
    await InventoryCITrainingLevelTemplate.destroy({
      where: { inventoryItemId: id } as any,
    } as any);
    await InventoryBalance.destroy({ where: { inventoryItemId: id } as any } as any);
    await InventoryItem.destroy({ where: { id } as any } as any);
    return { message: 'Inventory item deleted' };
  }

  async getMonitoringSummary() {
    const rows = await this.toSummaryList(
      await InventoryItem.findAll({ order: [['name', 'ASC']] } as any),
    );

    const lowStock = rows.filter((row) => row.availableQty <= row.reorderPoint);
    const staleStock = rows.filter(
      (row) => row.onHandQty > 0 && row.reservedQty === 0 && row.onOrderQty === 0,
    );

    return {
      lowStock,
      staleStock,
    };
  }

  private async listFiltered(params: InventoryListParams) {
    let rows = await this.toSummaryList(
      await InventoryItem.findAll({ order: [['name', 'ASC']] } as any),
    );

    if (params.search?.trim()) {
      const needle = params.search.trim().toLowerCase();
      rows = rows.filter((row) =>
        [row.name, row.sku, row.itemCode, row.isoCode, row.category?.name]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle)),
      );
    }

    if (params.status?.trim()) {
      const status = params.status.trim().toLowerCase();
      rows = rows.filter((row) =>
        status === 'active' ? row.isActive : status === 'inactive' ? !row.isActive : true,
      );
    }

    if (params.levelId) {
      const levelTemplates = await InventoryLevelTemplate.findAll({
        where: { levelId: params.levelId } as any,
      } as any);
      const ids = new Set(levelTemplates.map((template) => template.inventoryItemId));
      rows = rows.filter((row) => ids.has(row.id));
    } else if (params.programId) {
      const levels = await Level.findAll({
        where: { programId: params.programId } as any,
        attributes: ['id'],
      } as any);
      const levelIds = levels.map((level) => level.id);
      if (levelIds.length === 0) return [];
      const levelTemplates = await InventoryLevelTemplate.findAll({
        where: { levelId: { [Op.in]: levelIds } } as any,
      } as any);
      const ids = new Set(levelTemplates.map((template) => template.inventoryItemId));
      rows = rows.filter((row) => ids.has(row.id));
    }

    return rows;
  }

  private async requireProgram(programId: number): Promise<void> {
    if (!(await this.programRepo.exists(programId))) {
      throw new NotFoundException(`Program with ID ${programId} not found`);
    }
  }

  private async requireTrainingLevel(trainingLevelId: number): Promise<void> {
    if (!(await this.ciTrainingLevels.findById(trainingLevelId))) {
      throw new NotFoundException(
        `CI training level with ID ${trainingLevelId} not found`,
      );
    }
  }

  private async requireActiveInventoryItem(inventoryItemId: number): Promise<InventoryItem> {
    const item = await InventoryItem.findByPk(inventoryItemId);
    if (!item) {
      throw new NotFoundException(`Inventory item with ID ${inventoryItemId} not found`);
    }
    if (!item.isActive) {
      throw new UnprocessableEntityException(
        `Inventory item with ID ${inventoryItemId} is inactive`,
      );
    }
    return item;
  }

  private async requireFranchiseForProgram(
    franchiseId: string,
    programId: number,
  ): Promise<void> {
    const franchise = await this.requireFranchise(franchiseId);
    if (franchise.programId !== programId) {
      throw new UnprocessableEntityException(
        `Franchise ${franchiseId} is not assigned to program ${programId}`,
      );
    }
  }

  private async requireFranchise(franchiseId: string) {
    const franchise = await this.franchiseRepo.findById(franchiseId);
    if (!franchise) {
      throw new NotFoundException(`Franchise with ID ${franchiseId} not found`);
    }
    return franchise;
  }

  private async resolveAgreementKitContext(agreementId: number) {
    const agreement = await this.agreements.getAgreementForAdmin(agreementId);
    if (!agreement) {
      throw new NotFoundException(`Agreement with ID ${agreementId} not found`);
    }
    if (!agreement.franchiseId) {
      throw new UnprocessableEntityException(
        `Agreement ${agreementId} is missing franchiseId`,
      );
    }
    if (agreement.programId == null) {
      throw new UnprocessableEntityException(
        `Agreement ${agreementId} is missing programId`,
      );
    }
    await this.requireFranchise(agreement.franchiseId);
    return {
      franchiseId: agreement.franchiseId,
      programId: agreement.programId,
    };
  }

  private async requireProgramKit(
    programId: number,
    programKitId: number,
  ): Promise<ProgramKit> {
    const row = (await ProgramKit.findOne({
      where: { id: programKitId, programId } as any,
    } as any)) as ProgramKit | null;
    if (!row) {
      throw new NotFoundException(
        `Program kit item with ID ${programKitId} was not found for this program`,
      );
    }
    return row;
  }

  private async findFranchiseSelections(
    franchiseId: string,
    programId: number,
    transaction?: any,
    agreementId: number | null = null,
  ): Promise<FranchiseProgramKit[]> {
    const programKitRows = await ProgramKit.findAll({
      where: { programId } as any,
      attributes: ['id'],
      ...(transaction ? { transaction } : {}),
    } as any);
    const programKitIds = programKitRows.map((row) => row.id);
    if (programKitIds.length === 0) return [];

    return FranchiseProgramKit.findAll({
      where: {
        franchiseId,
        agreementId,
        programKitId: { [Op.in]: programKitIds },
      } as any,
      ...(transaction ? { transaction } : {}),
    } as any);
  }

  private async findAgreementSelections(
    franchiseId: string,
    agreementId: number,
    transaction?: any,
  ): Promise<FranchiseProgramKit[]> {
    return FranchiseProgramKit.findAll({
      where: { franchiseId, agreementId } as any,
      ...(transaction ? { transaction } : {}),
    } as any);
  }

  private async toProgramKitResponse(
    rows: ProgramKit[],
    selectedProgramKitIds = new Set<number>(),
    quantityByProgramKitId = new Map<number, number>(),
  ) {
    if (rows.length === 0) return [];

    const itemIds = [...new Set(rows.map((row) => row.inventoryItemId))];
    const items = await InventoryItem.findAll({
      where: { id: { [Op.in]: itemIds } } as any,
      order: [['name', 'ASC']],
    } as any);
    const summaries = await this.toSummaryList(items);
    const summaryById = new Map(summaries.map((summary) => [summary.id, summary]));

    return rows
      .map((row) => {
        const summary = summaryById.get(row.inventoryItemId);
        if (!summary) return null;
        const selected = selectedProgramKitIds.has(row.id);
        return {
          ...summary,
          programKitId: row.id,
          programId: row.programId,
          inventoryId: row.inventoryItemId,
          defaultQuantity: row.defaultQuantity,
          quantity: selected ? (quantityByProgramKitId.get(row.id) ?? row.defaultQuantity) : row.defaultQuantity,
          inventoryIsActive: summary.isActive,
          isActive: row.isActive,
          selected,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row != null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async toSummaryList(rows: any[]) {
    if (rows.length === 0) return [];

    const itemIds = rows.map((row) => row.id);
    const [balances, categories] = await Promise.all([
      InventoryBalance.findAll({
        where: { inventoryItemId: { [Op.in]: itemIds }, locationId: 1 } as any,
      } as any),
      InventoryCategoryRecord.findAll({
        where: {
          id: {
            [Op.in]: rows
              .map((row) => row.categoryId)
              .filter((id): id is number => !!id),
          },
        } as any,
      } as any),
    ]);

    const balanceByItemId = new Map(
      balances.map((balance) => [balance.inventoryItemId, balance]),
    );
    const categoryById = new Map(
      categories.map((category) => [category.id, category]),
    );

    return rows.map((row) => {
      const balance = balanceByItemId.get(row.id);
      const category = row.categoryId ? categoryById.get(row.categoryId) : null;
      const onHandQty = balance?.onHandQty ?? 0;
      const reservedQty = balance?.reservedQty ?? 0;
      const onOrderQty = balance?.onOrderQty ?? 0;
      const weightedAverageCost = Number(balance?.weightedAverageCost ?? 0);

      return {
        id: row.id,
        sku: row.sku,
        itemCode: row.itemCode ?? null,
        isoCode: row.isoCode ?? null,
        name: row.name,
        description: row.description ?? null,
        categoryId: row.categoryId ?? null,
        category: category
          ? {
              id: category.id,
              name: category.name,
              description: category.description ?? '',
              isActive: category.isActive,
            }
          : null,
        inventoryType: row.inventoryType,
        lifecycleStatus: row.lifecycleStatus,
        unitOfMeasurement: row.unitOfMeasurement ?? null,
        reorderPoint: row.reorderPoint ?? 0,
        safetyStock: row.safetyStock ?? 0,
        reorderCycleDays: row.reorderCycleDays ?? 30,
        isActive: row.isActive,
        onHandQty,
        reservedQty,
        availableQty: onHandQty - reservedQty,
        onOrderQty,
        weightedAverageCost,
      };
    });
  }
}
