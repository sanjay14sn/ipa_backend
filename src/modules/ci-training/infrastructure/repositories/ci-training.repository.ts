import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITraining } from "../persistence/ci-training.model";

@Injectable()
export class CITrainingRepository extends BaseRepository<CITraining, number> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITraining, s);
  }

  async bulkCreateRows(
    rows: Parameters<typeof CITraining.bulkCreate>[0],
    t?: Transaction,
  ): Promise<CITraining[]> {
    return CITraining.bulkCreate(rows as any, { transaction: t });
  }

  async findActiveByInstructorIds(
    instructorIds: number[],
  ): Promise<CITraining[]> {
    if (!instructorIds.length) return [];
    return this.findAll({
      where: {
        instructorId: { [Op.in]: instructorIds },
        isActive: true,
        isCompleted: false,
      } as any,
      order: [["instructorId", "ASC"]],
    } as any);
  }

  async markMaterialsOrdered(trainingIds: number[]): Promise<void> {
    if (!trainingIds.length) return;
    await CITraining.update({ materialsOrdered: true } as any, {
      where: { id: { [Op.in]: trainingIds } } as any,
    });
  }

  async clearMaterialsOrderedForInstructors(
    instructorIds: number[],
  ): Promise<void> {
    if (!instructorIds.length) return;
    await CITraining.update({ materialsOrdered: false } as any, {
      where: {
        instructorId: instructorIds,
        isActive: true,
        isCompleted: false,
      } as any,
    });
  }

  async setActiveTrainingForInstructor(
    instructorId: number,
    activeTrainingId: number | null,
    t?: Transaction,
  ): Promise<void> {
    await CITraining.update({ isActive: false } as any, {
      where: { instructorId } as any,
      transaction: t,
    });
    if (activeTrainingId != null) {
      await CITraining.update({ isActive: true } as any, {
        where: { id: activeTrainingId } as any,
        transaction: t,
      });
    }
  }

  async bulkUpdateCompletionState(
    updates: Array<{
      id: number;
      paid?: boolean;
      isCompleted?: boolean;
      marks?: number | null;
      additionalDetails?: string | null;
    }>,
    t?: Transaction,
  ): Promise<void> {
    if (!updates.length) return;

    // Group rows by identical payload so we can issue one UPDATE per group
    // (typically 1-3 groups: paid+completed+marks, paid+not-completed, neither).
    const groups = new Map<
      string,
      { ids: number[]; payload: Record<string, unknown> }
    >();
    for (const update of updates) {
      const payload: Record<string, unknown> = {};
      if (update.paid !== undefined) payload.paid = update.paid;
      if (update.isCompleted !== undefined)
        payload.isCompleted = update.isCompleted;
      if (update.marks !== undefined) payload.marks = update.marks;
      if (update.additionalDetails !== undefined)
        payload.additionalDetails = update.additionalDetails;
      const key = JSON.stringify(payload);
      const entry = groups.get(key);
      if (entry) entry.ids.push(update.id);
      else groups.set(key, { ids: [update.id], payload });
    }

    for (const { ids, payload } of groups.values()) {
      await CITraining.update(payload as any, {
        where: { id: { [Op.in]: ids } } as any,
        transaction: t,
      });
    }
  }
}
