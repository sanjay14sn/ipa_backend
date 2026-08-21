import {
  ConflictException,
  Injectable,
  Inject,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { UniqueConstraintError } from "@sequelize/core";
import { InventoryCategory } from "@shared/enums/inventory-category.enum";
import { isRestrictViolation } from "@shared/errors/restrict-violation";
import { TransactionService } from "@infra/database/transaction.service";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { ProgramRepository } from "@academic-catalog/infrastructure/repositories/program.repository";
import { CITrainingLevelService } from "@academic-catalog/application/services/ci-training-level.service";
import { CONTRACTING_READER, type ContractingReader } from "@contracting/index-contracts";
import { FranchiseRepository } from "@franchise-network/infrastructure/repositories/franchise.repository";
import { InventoryItemHistoryReferencedError } from "../../inventory-management.errors";
import { InventoryItemRepository } from "../../infrastructure/repositories/inventory-item.repository";
import { InventoryBalanceRepository } from "../../infrastructure/repositories/inventory-balance.repository";
import { InventoryLevelTemplateRepository } from "../../infrastructure/repositories/inventory-level-template.repository";
import { InventoryCITrainingLevelTemplateRepository } from "../../infrastructure/repositories/inventory-ci-training-level-template.repository";
import { ProgramKitRepository } from "../../infrastructure/repositories/program-kit.repository";
import { FranchiseProgramKitRepository } from "../../infrastructure/repositories/franchise-program-kit.repository";
import { AssignProgramKitDto } from "../dto/assign-program-kit.dto";
import { UpdateProgramKitDto } from "../dto/update-program-kit.dto";
import { SetFranchiseProgramKitSelectionDto } from "../dto/set-franchise-program-kit-selection.dto";

type InventoryListParams = {
  page?: number;
  limit?: number;
  search?: string;
  programId?: number;
  levelId?: number;
  status?: string;
  category?: string;
  lowStock?: boolean;
  sortBy?: string;
  sortOrder?: string;
};

@Injectable()
export class InventoryQueryService {
  constructor(
    private readonly transactionService: TransactionService,
    private readonly programRepo: ProgramRepository,
    private readonly levelRepo: LevelRepository,
    private readonly ciTrainingLevels: CITrainingLevelService,
    private readonly franchiseRepo: FranchiseRepository,    @Inject(CONTRACTING_READER)    private readonly contracting: ContractingReader,
    private readonly inventoryItems: InventoryItemRepository,
    private readonly inventoryBalances: InventoryBalanceRepository,
    private readonly levelTemplates: InventoryLevelTemplateRepository,
    private readonly ciLevelTemplates: InventoryCITrainingLevelTemplateRepository,
    private readonly programKits: ProgramKitRepository,
    private readonly franchiseProgramKits: FranchiseProgramKitRepository,
  ) {}

  async listAll(locationId = 1) {
    const rows = await this.inventoryItems.findAllOrdered();
    return this.toSummaryList(rows, locationId);
  }

  async listByCategoryName(
    name: string,
  ): Promise<
    Array<{ id: number; sku: string; name: string; unitPrice: number }>
  > {
    const rows = await this.inventoryItems.findActiveByCategoryName(name);
    return rows.map((row) => ({
      id: row.id,
      sku: row.sku,
      name: row.name,
      unitPrice: Number(row.unitPrice),
    }));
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

    const rows = await this.inventoryItems.findByIds(uniqueIds);
    const summaries = await this.toSummaryList(rows);
    return summaries.map((row) => ({
      id: row.id,
      name: row.name,
      sku: row.sku,
      isActive: row.isActive,
    }));
  }

  async getReplenishmentInputs(inventoryItemId: number) {
    const item = await this.inventoryItems.findById(inventoryItemId);
    if (!item) return null;

    const [summary] = await this.toSummaryList([item]);
    if (!summary) return null;

    const suggestedOrderQty = Math.max(
      summary.reorderPoint +
        summary.safetyStock -
        summary.availableQty -
        summary.onOrderQty,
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

  async listPaginated(params: InventoryListParams, locationId = 1) {
    const page = Math.max(1, Number(params.page ?? 1));
    const limit = Math.max(1, Number(params.limit ?? 10));
    const all = await this.listFiltered(params, locationId);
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
    const templates = await this.levelTemplates.findByLevelId(levelId);
    const items = await this.inventoryItems.findByIds(
      templates.map((t) => t.inventoryItemId),
    );
    const summaries = await this.toSummaryList(items);
    const byItemId = new Map(templates.map((t) => [t.inventoryItemId, t]));

    return summaries.map((item) => ({
      ...item,
      defaultQuantity: byItemId.get(item.id)?.defaultQuantity ?? null,
    }));
  }

  async listForTrainingLevel(trainingLevelId: number) {
    await this.requireTrainingLevel(trainingLevelId);
    const templates =
      await this.ciLevelTemplates.findByTrainingLevelId(trainingLevelId);
    const items = await this.inventoryItems.findByIds(
      templates.map((t) => t.inventoryItemId),
    );
    const summaries = await this.toSummaryList(items);
    const byItemId = new Map(templates.map((t) => [t.inventoryItemId, t]));

    return summaries.map((item) => ({
      ...item,
      defaultQuantity: byItemId.get(item.id)?.defaultQuantity ?? null,
    }));
  }

  async listKitItems() {
    const rows = await this.inventoryItems.findActiveItems();
    return this.toSummaryList(rows);
  }

  async listProgramKitItems(programId: number) {
    await this.requireProgram(programId);
    const rows = await this.programKits.findByProgramId(programId);
    return this.toProgramKitResponse(rows);
  }

  async assignProgramKitItem(programId: number, dto: AssignProgramKitDto) {
    await this.requireProgram(programId);
    await this.requireActiveInventoryItem(dto.inventoryId);

    const existing = await this.programKits.findByProgramIdAndItemId(
      programId,
      dto.inventoryId,
    );
    if (existing) {
      throw new ConflictException(
        "This item is already assigned to this program",
      );
    }

    try {
      const row = await this.programKits.create({
        programId,
        inventoryItemId: dto.inventoryId,
        defaultQuantity: dto.defaultQuantity ?? 1,
        isActive: true,
      } as any);
      return (await this.toProgramKitResponse([row]))[0];
    } catch (e) {
      if (e instanceof UniqueConstraintError) {
        throw new ConflictException(
          "This item is already assigned to this program",
        );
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
      .map((r, i) => (r.status === "rejected" ? items[i].inventoryId : null))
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
        await this.programKits.updateProgramKit(current.id, patch, t);
        if (dto.isActive === false) {
          await this.franchiseProgramKits.deleteByProgramKitId(programKitId, t);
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
      await this.franchiseProgramKits.deleteByProgramKitId(programKitId, t);
      await this.programKits.deleteByIds([programKitId], t);
    });
  }

  async listFranchiseProgramKitItems(franchiseId: string, programId: number) {
    await this.requireFranchiseForProgram(franchiseId, programId);

    const programKitRows =
      await this.programKits.findActiveProgramKits(programId);
    const programKitIds = programKitRows.map((pk) => pk.id);
    const selections = await this.franchiseProgramKits.findFranchiseSelections(
      franchiseId,
      programKitIds,
      null,
    );

    const selectedIds = new Set(selections.map((row) => row.programKitId));
    const quantityByProgramKitId = new Map(
      selections.map((row) => [row.programKitId, row.quantity]),
    );

    return this.toProgramKitResponse(
      programKitRows,
      selectedIds,
      quantityByProgramKitId,
    );
  }

  async listAgreementKitItems(agreementId: number) {
    const ctx = await this.resolveAgreementKitContext(agreementId);
    const programKitRows = await this.programKits.findActiveProgramKits(
      ctx.programId,
    );
    const selections =
      await this.franchiseProgramKits.findByFranchiseAndAgreement(
        ctx.franchiseId,
        agreementId,
      );

    const selectedIds = new Set(selections.map((row) => row.programKitId));
    const quantityByProgramKitId = new Map(
      selections.map((row) => [row.programKitId, row.quantity]),
    );

    return this.toProgramKitResponse(
      programKitRows,
      selectedIds,
      quantityByProgramKitId,
    );
  }

  /**
   * T-shirt options for a franchisee's order screen: only the program-kit
   * items configured for the franchise's agreement (or the seeded default set
   * when the agreement was never configured) that fall in the T-Shirts
   * category. Mirrors the `{ id, sku, name, unitPrice }` shape of
   * `listByCategoryName` so the frontend type is unchanged.
   */
  async listFranchiseAgreementTshirts(franchiseId: string, programId: number) {
    await this.requireFranchiseForProgram(franchiseId, programId);

    const signed = await this.contracting.getLatestSignedForFranchiseProgram(
      franchiseId,
      programId,
    );
    const agreementId = signed?.id ?? null;

    const programKitRows =
      await this.programKits.findActiveProgramKits(programId);
    if (programKitRows.length === 0) return [];

    const selections = await this.franchiseProgramKits.findEffectiveSelections(
      franchiseId,
      programKitRows.map((pk) => pk.id),
      agreementId,
    );
    const selectedProgramKitIds = new Set(
      selections.map((row) => row.programKitId),
    );
    const selectedItemIds = programKitRows
      .filter((pk) => selectedProgramKitIds.has(pk.id))
      .map((pk) => pk.inventoryItemId);
    if (selectedItemIds.length === 0) return [];

    const items = await this.inventoryItems.findByIds(selectedItemIds);
    return items
      .filter(
        (item) => item.isActive && item.category === InventoryCategory.TShirts,
      )
      .map((item) => ({
        id: item.id,
        sku: item.sku,
        name: item.name,
        unitPrice: Number(item.unitPrice ?? 0),
      }));
  }

  async listAllFranchiseKitItems(franchiseId: string) {
    const franchiseKits =
      await this.franchiseProgramKits.findByFranchiseId(franchiseId);
    if (franchiseKits.length === 0) return [];

    const programKitIds = franchiseKits.map((fk) => fk.programKitId);
    const programKits = await this.programKits.findByIds(programKitIds);

    const programIds = [...new Set(programKits.map((pk) => pk.programId))];
    const inventoryItemIds = [
      ...new Set(programKits.map((pk) => pk.inventoryItemId)),
    ];

    const [programs, inventoryItems] = await Promise.all([
      this.programRepo.findByIds(programIds),
      this.inventoryItems.findByIds(inventoryItemIds),
    ]);

    const programById = new Map(programs.map((p) => [p.id, p]));
    const inventoryById = new Map(inventoryItems.map((i) => [i.id, i]));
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
      .sort(
        (a, b) =>
          (a.programName ?? "").localeCompare(b.programName ?? "") ||
          a.itemName.localeCompare(b.itemName),
      );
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
      throw new UnprocessableEntityException(
        "Duplicate programKitId entries are not allowed",
      );
    }

    const selectedProgramKits =
      programKitIds.length === 0
        ? []
        : await this.programKits.findByIdsAndProgramActive(
            programKitIds,
            programId,
          );

    if (selectedProgramKits.length !== programKitIds.length) {
      throw new UnprocessableEntityException(
        "Each selected program kit must belong to this program and be active",
      );
    }

    const quantityByProgramKitId = new Map(
      dto.items.map((item) => [item.programKitId, item.quantity]),
    );

    await this.transactionService.run(async (t) => {
      const allProgramKitIds =
        await this.programKits.findIdsByProgramId(programId);
      const existing = await this.franchiseProgramKits.findFranchiseSelections(
        franchiseId,
        allProgramKitIds,
        null,
        t,
      );
      if (existing.length > 0) {
        await this.franchiseProgramKits.deleteByIds(
          existing.map((row) => row.id),
          t,
        );
      }

      if (programKitIds.length > 0) {
        await this.franchiseProgramKits.bulkCreateSelections(
          programKitIds.map((programKitId) => ({
            franchiseId,
            agreementId: null,
            programKitId,
            quantity: quantityByProgramKitId.get(programKitId) ?? 1,
            assignedAt: new Date(),
            status: "Assigned",
            dispatchedAt: null,
          })),
          t,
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
        "Duplicate programKitId entries are not allowed",
      );
    }

    const selectedProgramKits =
      programKitIds.length === 0
        ? []
        : await this.programKits.findByIdsAndProgramActive(
            programKitIds,
            ctx.programId,
          );

    if (selectedProgramKits.length !== programKitIds.length) {
      throw new UnprocessableEntityException(
        "Each selected program kit must belong to this program and be active",
      );
    }

    const quantityByProgramKitId = new Map(
      dto.items.map((item) => [item.programKitId, item.quantity]),
    );

    await this.transactionService.run(async (t) => {
      const existing =
        await this.franchiseProgramKits.findByFranchiseAndAgreement(
          ctx.franchiseId,
          agreementId,
          t,
        );
      if (existing.length > 0) {
        await this.franchiseProgramKits.deleteByIds(
          existing.map((row) => row.id),
          t,
        );
      }

      if (programKitIds.length > 0) {
        await this.franchiseProgramKits.bulkCreateSelections(
          programKitIds.map((programKitId) => ({
            franchiseId: ctx.franchiseId,
            agreementId,
            programKitId,
            quantity: quantityByProgramKitId.get(programKitId) ?? 1,
            assignedAt: new Date(),
            status: "Assigned",
            dispatchedAt: null,
          })),
          t,
        );
      }
    });

    return this.listAgreementKitItems(agreementId);
  }

  async seedFranchiseProgramKitItems(franchiseId: string, programId: number) {
    await this.requireFranchiseForProgram(franchiseId, programId);

    const kits = await this.programKits.findActiveProgramKits(programId);
    if (kits.length === 0) return;

    await this.transactionService.run(async (t) => {
      const allProgramKitIds = kits.map((k) => k.id);
      const existing = await this.franchiseProgramKits.findFranchiseSelections(
        franchiseId,
        allProgramKitIds,
        null,
        t,
      );
      if (existing.length > 0) return;

      await this.franchiseProgramKits.bulkCreateSelections(
        kits.map((kit) => ({
          franchiseId,
          agreementId: null,
          programKitId: kit.id,
          quantity: kit.defaultQuantity ?? 1,
          assignedAt: new Date(),
          status: "Assigned",
          dispatchedAt: null,
        })),
        t,
      );
    });
  }

  async replaceLevelTemplate(
    levelId: number,
    inventoryItemId: number,
    defaultQuantity = 1,
  ) {
    const existing = await this.levelTemplates.findByLevelIdAndItemId(
      levelId,
      inventoryItemId,
    );
    if (existing) return existing;
    return this.levelTemplates.createTemplate(
      levelId,
      inventoryItemId,
      Math.max(1, defaultQuantity),
    );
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
      .map((r, i) => (r.status === "rejected" ? items[i].inventoryId : null))
      .filter((x): x is number => x !== null);
    return { assigned: items.length - failed.length, failed };
  }

  async removeLevelTemplate(levelId: number, inventoryItemId: number) {
    await this.levelTemplates.deleteByLevelAndItem(levelId, inventoryItemId);
  }

  async replaceTrainingLevelTemplate(
    trainingLevelId: number,
    inventoryItemId: number,
    defaultQuantity = 1,
  ) {
    await this.requireTrainingLevel(trainingLevelId);
    const existing = await this.ciLevelTemplates.findByTrainingLevelIdAndItemId(
      trainingLevelId,
      inventoryItemId,
    );
    if (existing) return existing;
    return this.ciLevelTemplates.createTemplate(
      trainingLevelId,
      inventoryItemId,
      Math.max(1, defaultQuantity),
    );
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
      .map((r, i) => (r.status === "rejected" ? items[i].inventoryId : null))
      .filter((x): x is number => x !== null);
    return { assigned: items.length - failed.length, failed };
  }

  async removeTrainingLevelTemplate(
    trainingLevelId: number,
    inventoryItemId: number,
  ) {
    await this.ciLevelTemplates.deleteByTrainingLevelAndItem(
      trainingLevelId,
      inventoryItemId,
    );
  }

  /**
   * Remove a catalog item. Config references (program-kit rows, franchise kit
   * selections, level/training-level template assignments, balances) are
   * cleared in the same transaction as the destroy, so a blocked delete rolls
   * everything back instead of leaving a half-stripped item. Transactional
   * history (order lines, stock movements/adjustments, procurement lines) is
   * RESTRICT-protected in the DB — a blocked destroy surfaces a friendly 409.
   */
  async deleteItem(id: number) {
    try {
      await this.transactionService.run(async (t) => {
        const programKitIds = await this.programKits.findIdsByItemId(id);
        if (programKitIds.length > 0) {
          await this.franchiseProgramKits.deleteByProgramKitIds(
            programKitIds,
            { transaction: t },
          );
          await this.programKits.deleteByItemId(id, { transaction: t });
        }
        await this.levelTemplates.deleteByItemId(id, { transaction: t });
        await this.ciLevelTemplates.deleteByItemId(id, { transaction: t });
        await this.inventoryBalances.deleteByItemId(id, { transaction: t });
        await this.inventoryItems.destroy({ id } as any, { transaction: t });
      });
    } catch (err) {
      if (isRestrictViolation(err)) {
        throw new InventoryItemHistoryReferencedError();
      }
      throw err;
    }
    return { message: "Inventory item deleted" };
  }

  async getMonitoringSummary(locationId = 1) {
    const rows = await this.toSummaryList(
      await this.inventoryItems.findAllOrdered(),
      locationId,
    );

    const lowStock = rows.filter((row) => row.availableQty <= row.reorderPoint);
    const staleStock = rows.filter(
      (row) =>
        row.onHandQty > 0 && row.reservedQty === 0 && row.onOrderQty === 0,
    );

    return { lowStock, staleStock };
  }

  /** Full filtered list (no pagination) — feeds listPaginated and the movement-summary CSV export. */
  async listFiltered(params: InventoryListParams, locationId = 1) {
    let rows = await this.toSummaryList(
      await this.inventoryItems.findAllOrdered(),
      locationId,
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
        status === "active"
          ? row.isActive
          : status === "inactive"
            ? !row.isActive
            : true,
      );
    }

    if (params.category?.trim()) {
      const target = params.category.trim().toLowerCase();
      rows = rows.filter((row) => {
        const value =
          typeof row.category === "string"
            ? row.category
            : (row.category as { name?: string } | null)?.name;
        return value?.toLowerCase() === target;
      });
    }

    if (params.lowStock) {
      rows = rows.filter((row) => row.availableQty <= row.reorderPoint);
    }

    if (params.levelId) {
      const levelTemplateRows = await this.levelTemplates.findByLevelId(
        params.levelId,
      );
      const ids = new Set(levelTemplateRows.map((t) => t.inventoryItemId));
      rows = rows.filter((row) => ids.has(row.id));
    } else if (params.programId) {
      const levelIds = await this.levelRepo.findIdsByProgramId(
        params.programId,
      );
      if (levelIds.length === 0) return [];
      const levelTemplateRows =
        await this.levelTemplates.findByLevelIds(levelIds);
      const ids = new Set(levelTemplateRows.map((t) => t.inventoryItemId));
      rows = rows.filter((row) => ids.has(row.id));
    }

    const sortBy = params.sortBy?.trim();
    if (sortBy) {
      const dir = params.sortOrder?.toUpperCase() === "DESC" ? -1 : 1;
      const numericKeys = new Set([
        "availableQty",
        "onHandQty",
        "reservedQty",
        "onOrderQty",
        "reorderPoint",
        "safetyStock",
        "weightedAverageCost",
      ]);
      rows = [...rows].sort((a, b) => {
        const av = (a as any)[sortBy];
        const bv = (b as any)[sortBy];
        if (numericKeys.has(sortBy)) {
          return ((Number(av) || 0) - (Number(bv) || 0)) * dir;
        }
        return String(av ?? "").localeCompare(String(bv ?? "")) * dir;
      });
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

  private async requireActiveInventoryItem(inventoryItemId: number) {
    const item = await this.inventoryItems.findById(inventoryItemId);
    if (!item) {
      throw new NotFoundException(
        `Inventory item with ID ${inventoryItemId} not found`,
      );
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
    await this.requireFranchise(franchiseId);
    const signed = await this.contracting.getLatestSignedForFranchiseProgram(
      franchiseId,
      programId,
    );
    if (!signed) {
      throw new UnprocessableEntityException(
        `Franchise ${franchiseId} is not authorized for program ${programId}`,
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
    const agreement = await this.contracting.getAgreementById(agreementId);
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

  private async requireProgramKit(programId: number, programKitId: number) {
    const row = await this.programKits.findByIdAndProgram(
      programKitId,
      programId,
    );
    if (!row) {
      throw new NotFoundException(
        `Program kit item with ID ${programKitId} was not found for this program`,
      );
    }
    return row;
  }

  private async toProgramKitResponse(
    rows: any[],
    selectedProgramKitIds = new Set<number>(),
    quantityByProgramKitId = new Map<number, number>(),
  ) {
    if (rows.length === 0) return [];

    const itemIds = [...new Set(rows.map((row) => row.inventoryItemId))];
    const items = await this.inventoryItems.findByIds(itemIds);
    const summaries = await this.toSummaryList(items);
    const summaryById = new Map(
      summaries.map((summary) => [summary.id, summary]),
    );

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
          quantity: selected
            ? (quantityByProgramKitId.get(row.id) ?? row.defaultQuantity)
            : row.defaultQuantity,
          inventoryIsActive: summary.isActive,
          isActive: row.isActive,
          selected,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row != null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async toSummaryList(rows: any[], locationId = 1) {
    if (rows.length === 0) return [];

    const itemIds = rows.map((row) => row.id);
    const balances = await this.inventoryBalances.findByItemIds(
      itemIds,
      locationId,
    );

    const balanceByItemId = new Map(
      balances.map((balance) => [balance.inventoryItemId, balance]),
    );

    return rows.map((row) => {
      const balance = balanceByItemId.get(row.id);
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
        category: row.category ?? null,
        inventoryType: row.inventoryType,
        lifecycleStatus: row.lifecycleStatus,
        unitOfMeasurement: row.unitOfMeasurement ?? null,
        reorderPoint: row.reorderPoint ?? 0,
        safetyStock: row.safetyStock ?? 0,
        reorderCycleDays: row.reorderCycleDays ?? 30,
        isActive: row.isActive,
        unitPrice: Number(row.unitPrice ?? 0),
        onHandQty,
        reservedQty,
        availableQty: Math.max(0, onHandQty),
        onOrderQty,
        weightedAverageCost,
      };
    });
  }
}
