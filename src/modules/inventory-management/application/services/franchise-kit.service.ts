import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { UniqueConstraintError } from "@sequelize/core";
import { TransactionService } from "@infra/database/transaction.service";
import { FranchiseRepository } from "@franchise-network/infrastructure/repositories/franchise.repository";
import { InventoryItemRepository } from "../../infrastructure/repositories/inventory-item.repository";
import { FranchiseKitItemRepository } from "../../infrastructure/repositories/franchise-kit-item.repository";
import { FranchiseKitSelectionRepository } from "../../infrastructure/repositories/franchise-kit-selection.repository";
import { AssignFranchiseKitItemDto } from "../dto/assign-franchise-kit-item.dto";
import { UpdateFranchiseKitItemDto } from "../dto/update-franchise-kit-item.dto";
import { SetFranchiseKitSelectionDto } from "../dto/set-franchise-kit-selection.dto";

export type FranchiseKitLine = {
  franchiseKitItemId: number;
  inventoryItemId: number;
  quantity: number;
  effectiveUnitPrice: number;
};

@Injectable()
export class FranchiseKitService {
  constructor(
    private readonly transactionService: TransactionService,
    private readonly franchiseRepo: FranchiseRepository,
    private readonly inventoryItems: InventoryItemRepository,
    private readonly kitItems: FranchiseKitItemRepository,
    private readonly kitSelections: FranchiseKitSelectionRepository,
  ) {}

  async listTemplateItems(programId: number) {
    const rows = await this.kitItems.findAllOrdered(programId);
    return this.toTemplateResponse(rows);
  }

  async assignTemplateItem(programId: number, dto: AssignFranchiseKitItemDto) {
    await this.requireActiveInventoryItem(dto.inventoryId);

    const existing = await this.kitItems.findByInventoryItemId(
      programId,
      dto.inventoryId,
    );
    if (existing) {
      throw new ConflictException(
        "This item is already in the franchise kit template for this program",
      );
    }

    try {
      const row = await this.kitItems.create({
        programId,
        inventoryItemId: dto.inventoryId,
        defaultQuantity: dto.defaultQuantity ?? 1,
        isActive: true,
      } as any);
      return (await this.toTemplateResponse([row]))[0];
    } catch (e) {
      if (e instanceof UniqueConstraintError) {
        throw new ConflictException(
          "This item is already in the franchise kit template for this program",
        );
      }
      throw e;
    }
  }

  async bulkAssignTemplateItems(
    programId: number,
    items: Array<{ inventoryId: number; defaultQuantity?: number }>,
  ): Promise<{ assigned: number; failed: number[] }> {
    const results = await Promise.allSettled(
      items.map((item) =>
        this.assignTemplateItem(programId, {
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

  async updateTemplateItem(
    franchiseKitItemId: number,
    dto: UpdateFranchiseKitItemDto,
  ) {
    const current = await this.requireTemplateItem(franchiseKitItemId);

    const patch: Record<string, unknown> = {};
    if (dto.defaultQuantity !== undefined) {
      patch.defaultQuantity = dto.defaultQuantity;
    }
    if (dto.isActive !== undefined) {
      patch.isActive = dto.isActive;
    }

    if (Object.keys(patch).length > 0) {
      await this.transactionService.run(async (t) => {
        await this.kitItems.updateKitItem(current.id, patch, t);
        if (dto.isActive === false) {
          await this.kitSelections.deleteByFranchiseKitItemId(
            franchiseKitItemId,
            t,
          );
        }
      });
    }

    const updated = await this.requireTemplateItem(franchiseKitItemId);
    return (await this.toTemplateResponse([updated]))[0];
  }

  async removeTemplateItem(franchiseKitItemId: number) {
    await this.requireTemplateItem(franchiseKitItemId);

    await this.transactionService.run(async (t) => {
      await this.kitSelections.deleteByFranchiseKitItemId(
        franchiseKitItemId,
        t,
      );
      await this.kitItems.deleteByIds([franchiseKitItemId], t);
    });
  }

  async listFranchiseKit(franchiseId: string, programId: number) {
    await this.requireFranchise(franchiseId);
    await this.seedFranchiseKit(franchiseId, programId);

    const [templateRows, allSelections] = await Promise.all([
      this.kitItems.findActiveItems(programId),
      this.kitSelections.findByFranchiseId(franchiseId),
    ]);

    const programKitItemIds = new Set(templateRows.map((r) => r.id));
    const selections = allSelections.filter((s) =>
      programKitItemIds.has(s.franchiseKitItemId),
    );
    const selectionByKitItemId = new Map(
      selections.map((row) => [row.franchiseKitItemId, row]),
    );

    return this.toFranchiseKitResponse(templateRows, selectionByKitItemId);
  }

  async setFranchiseKit(
    franchiseId: string,
    programId: number,
    dto: SetFranchiseKitSelectionDto,
  ) {
    await this.requireFranchise(franchiseId);

    const kitItemIds = dto.items.map((item) => item.franchiseKitItemId);
    if (new Set(kitItemIds).size !== kitItemIds.length) {
      throw new UnprocessableEntityException(
        "Duplicate franchiseKitItemId entries are not allowed",
      );
    }

    // Validate all submitted items belong to this program and are active.
    const allProgramRows = await this.kitItems.findAllOrdered(programId);
    const allProgramKitItemIds = new Set(allProgramRows.map((r) => r.id));
    const activeIds = new Set(
      allProgramRows.filter((r) => r.isActive).map((r) => r.id),
    );

    if (kitItemIds.some((id) => !allProgramKitItemIds.has(id))) {
      throw new UnprocessableEntityException(
        "Each selected item must belong to the franchise kit for this program",
      );
    }
    if (kitItemIds.some((id) => !activeIds.has(id))) {
      throw new UnprocessableEntityException(
        "Each selected item must be an active franchise kit template item",
      );
    }

    const dtoByKitItemId = new Map(
      dto.items.map((item) => [item.franchiseKitItemId, item]),
    );

    await this.transactionService.run(async (t) => {
      const existing = await this.kitSelections.findByFranchiseId(
        franchiseId,
        t,
      );
      // Only delete selections that belong to this program's kit items.
      const toDelete = existing.filter((row) =>
        allProgramKitItemIds.has(row.franchiseKitItemId),
      );
      if (toDelete.length > 0) {
        await this.kitSelections.deleteByIds(
          toDelete.map((row) => row.id),
          t,
        );
      }

      if (kitItemIds.length > 0) {
        await this.kitSelections.bulkCreateSelections(
          kitItemIds.map((franchiseKitItemId) => ({
            franchiseId,
            franchiseKitItemId,
            quantity: dtoByKitItemId.get(franchiseKitItemId)?.quantity ?? 1,
            unitPriceOverride:
              dtoByKitItemId.get(franchiseKitItemId)?.unitPriceOverride ?? null,
          })),
          t,
        );
      }
    });

    return this.listFranchiseKit(franchiseId, programId);
  }

  async seedFranchiseKit(franchiseId: string, programId: number) {
    const templateRows = await this.kitItems.findActiveItems(programId);
    if (templateRows.length === 0) return;

    const programKitItemIds = new Set(templateRows.map((r) => r.id));

    await this.transactionService.run(async (t) => {
      const existing = await this.kitSelections.findByFranchiseId(
        franchiseId,
        t,
      );
      // If there is already at least one selection for this program, skip.
      const alreadySeeded = existing.some((s) =>
        programKitItemIds.has(s.franchiseKitItemId),
      );
      if (alreadySeeded) return;

      await this.kitSelections.bulkCreateSelections(
        templateRows.map((row) => ({
          franchiseId,
          franchiseKitItemId: row.id,
          quantity: row.defaultQuantity ?? 1,
          unitPriceOverride: null,
        })),
        t,
      );
    });
  }

  /**
   * Resolved kit lines for order creation: only items selected for the
   * franchise whose template entry is still active, priced at the
   * per-franchise override or the inventory catalog price.
   */
  async getFranchiseKitLines(
    franchiseId: string,
    programId: number,
  ): Promise<FranchiseKitLine[]> {
    await this.seedFranchiseKit(franchiseId, programId);

    const [templateRows, allSelections] = await Promise.all([
      this.kitItems.findActiveItems(programId),
      this.kitSelections.findByFranchiseId(franchiseId),
    ]);
    const templateById = new Map(templateRows.map((row) => [row.id, row]));

    const live = allSelections.filter((row) =>
      templateById.has(row.franchiseKitItemId),
    );
    if (live.length === 0) return [];

    const inventoryIds = [
      ...new Set(
        live.map(
          (row) => templateById.get(row.franchiseKitItemId)!.inventoryItemId,
        ),
      ),
    ];
    const items = await this.inventoryItems.findByIds(inventoryIds);
    const itemById = new Map(items.map((item) => [item.id, item]));

    return live
      .map((row) => {
        const template = templateById.get(row.franchiseKitItemId)!;
        const item = itemById.get(template.inventoryItemId);
        if (!item || !item.isActive) return null;
        return {
          franchiseKitItemId: row.franchiseKitItemId,
          inventoryItemId: template.inventoryItemId,
          quantity: row.quantity ?? 1,
          effectiveUnitPrice:
            row.unitPriceOverride != null
              ? Number(row.unitPriceOverride)
              : Number(item.unitPrice ?? 0),
        };
      })
      .filter((row): row is FranchiseKitLine => row != null);
  }

  private async requireFranchise(franchiseId: string) {
    const franchise = await this.franchiseRepo.findById(franchiseId);
    if (!franchise) {
      throw new NotFoundException(`Franchise with ID ${franchiseId} not found`);
    }
    return franchise;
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

  private async requireTemplateItem(franchiseKitItemId: number) {
    const row = await this.kitItems.findById(franchiseKitItemId);
    if (!row) {
      throw new NotFoundException(
        `Franchise kit item with ID ${franchiseKitItemId} not found`,
      );
    }
    return row;
  }

  private async toTemplateResponse(rows: any[]) {
    if (rows.length === 0) return [];

    const itemIds = [...new Set(rows.map((row) => row.inventoryItemId))];
    const items = await this.inventoryItems.findByIds(itemIds);
    const itemById = new Map(items.map((item) => [item.id, item]));

    return rows
      .map((row) => {
        const item = itemById.get(row.inventoryItemId) as any;
        if (!item) return null;
        return {
          franchiseKitItemId: row.id,
          programId: row.programId,
          inventoryId: row.inventoryItemId,
          name: item.name,
          sku: item.sku ?? null,
          category: item.category ?? null,
          unitPrice: Number(item.unitPrice ?? 0),
          inventoryIsActive: item.isActive,
          defaultQuantity: row.defaultQuantity,
          isActive: row.isActive,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row != null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async toFranchiseKitResponse(
    templateRows: any[],
    selectionByKitItemId: Map<number, any>,
  ) {
    const base = await this.toTemplateResponse(templateRows);
    return base.map((row) => {
      const selection = selectionByKitItemId.get(row.franchiseKitItemId);
      const unitPriceOverride =
        selection?.unitPriceOverride != null
          ? Number(selection.unitPriceOverride)
          : null;
      return {
        ...row,
        selected: selection != null,
        quantity: selection?.quantity ?? row.defaultQuantity,
        unitPriceOverride,
        effectiveUnitPrice: unitPriceOverride ?? row.unitPrice,
      };
    });
  }
}
