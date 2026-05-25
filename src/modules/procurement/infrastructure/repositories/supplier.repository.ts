import { Injectable } from "@nestjs/common";
import { Op, Transaction } from "@sequelize/core";
import { SupplierAggregate } from "../../domain/entities/supplier.aggregate";
import { SupplierItemTermProps } from "../../domain/entities/supplier-item-term.entity";
import { ISupplierRepository } from "../../domain/interfaces/i-supplier.repository";
import { RepositoryCommandOptions } from "../../domain/interfaces/repository-options";
import { SupplierMapper } from "../mappers/supplier.mapper";
import { SupplierItemTerm } from "../persistence/supplier-item-term.model";
import { ProcurementSupplier } from "../persistence/supplier.model";

@Injectable()
export class SupplierRepository implements ISupplierRepository {
  constructor() {}

  async create(
    supplier: SupplierAggregate,
    options?: RepositoryCommandOptions,
  ) {
    const transaction = options?.transaction as Transaction | undefined;
    const row = (await ProcurementSupplier.create(
      SupplierMapper.toPersistence(supplier) as any,
      transaction ? ({ transaction } as any) : undefined,
    )) as ProcurementSupplier;
    await this.syncTerms(row.id, supplier.toProps().sourcingTerms, transaction);
    return (await this.findById(row.id, options))!;
  }

  async update(
    supplier: SupplierAggregate,
    options?: RepositoryCommandOptions,
  ) {
    const transaction = options?.transaction as Transaction | undefined;
    const props = supplier.toProps();
    const row = (await ProcurementSupplier.findByPk(
      props.id!,
      transaction ? ({ transaction } as any) : undefined,
    )) as ProcurementSupplier | null;
    if (!row) {
      return null;
    }

    await row.update(
      SupplierMapper.toPersistence(supplier) as any,
      transaction ? ({ transaction } as any) : undefined,
    );
    await this.syncTerms(props.id!, props.sourcingTerms, transaction);
    return (await this.findById(props.id!, options))!;
  }

  async findById(
    id: number,
    options?: RepositoryCommandOptions,
  ): Promise<SupplierAggregate | null> {
    const transaction = options?.transaction as Transaction | undefined;
    const row = (await ProcurementSupplier.findByPk(
      id,
      transaction ? ({ transaction } as any) : undefined,
    )) as ProcurementSupplier | null;
    if (!row) {
      return null;
    }

    const terms = await this.loadTerms(id, transaction);
    return SupplierMapper.toDomain(row, terms);
  }

  async findByCode(
    code: string,
    options?: RepositoryCommandOptions,
  ): Promise<SupplierAggregate | null> {
    const transaction = options?.transaction as Transaction | undefined;
    const row = (await ProcurementSupplier.findOne({
      where: { code } as any,
      ...(transaction ? { transaction } : {}),
    } as any)) as ProcurementSupplier | null;
    if (!row) {
      return null;
    }

    const terms = await this.loadTerms(row.id, transaction);
    return SupplierMapper.toDomain(row, terms);
  }

  private async loadTerms(
    supplierId: number,
    transaction?: Transaction,
  ): Promise<SupplierItemTermProps[]> {
    const rows = (await SupplierItemTerm.findAll({
      where: { supplierId } as any,
      order: [
        ["isPreferred", "DESC"],
        ["updatedAt", "DESC"],
        ["id", "ASC"],
      ],
      ...(transaction ? { transaction } : {}),
    } as any)) as SupplierItemTerm[];

    return rows.map((row) => ({
      id: row.id,
      inventoryItemId: row.inventoryItemId,
      supplierSku: row.supplierSku ?? null,
      isPreferred: row.isPreferred,
      currentUnitCost: Number(row.currentUnitCost ?? 0),
      leadTimeDays: row.leadTimeDays ?? 0,
      moq: row.moq ?? 0,
      casePack: row.casePack ?? 0,
      lastReceivedAt: row.lastReceivedAt ?? null,
    }));
  }

  private async syncTerms(
    supplierId: number,
    terms: SupplierItemTermProps[],
    transaction?: Transaction,
  ) {
    if (!terms.length) {
      return;
    }

    const idMatches = terms.map((term) => term.id).filter(Boolean);
    const whereOr: Record<string, unknown>[] = [
      {
        inventoryItemId: {
          [Op.in]: terms.map((term) => term.inventoryItemId),
        },
      },
    ];
    if (idMatches.length) {
      whereOr.push({ id: { [Op.in]: idMatches } });
    }

    const existingRows = (await SupplierItemTerm.findAll({
      where: {
        supplierId,
        [Op.or]: whereOr,
      } as any,
      ...(transaction ? { transaction } : {}),
    } as any)) as SupplierItemTerm[];

    const rows = terms.map((term) => {
      const existing = existingRows.find(
        (row) =>
          (term.id != null && row.id === term.id) ||
          row.inventoryItemId === term.inventoryItemId,
      );
      return {
        ...(existing ? { id: existing.id } : {}),
        supplierId,
        inventoryItemId: term.inventoryItemId,
        supplierSku: term.supplierSku ?? null,
        isPreferred: term.isPreferred,
        currentUnitCost: term.currentUnitCost ?? 0,
        leadTimeDays: term.leadTimeDays ?? 0,
        moq: term.moq ?? 0,
        casePack: term.casePack ?? 0,
        lastReceivedAt: term.lastReceivedAt ?? null,
      };
    });
    await SupplierItemTerm.bulkCreate(
      rows as any,
      {
        updateOnDuplicate: [
          "supplierSku",
          "isPreferred",
          "currentUnitCost",
          "leadTimeDays",
          "moq",
          "casePack",
          "lastReceivedAt",
        ],
        ...(transaction ? { transaction } : {}),
      } as any,
    );
  }
}
