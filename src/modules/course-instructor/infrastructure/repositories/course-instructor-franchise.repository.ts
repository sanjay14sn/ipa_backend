import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { CourseInstructorFranchise } from "../persistence/course-instructor-franchise.model";

export interface CiFranchiseMembership {
  id: number;
  instructorId: number;
  franchiseId: string;
  status: "ACTIVE" | "REMOVED";
  attachedAt: Date;
  franchiseName: string | null;
  franchiseCode: string | null;
}

/**
 * Membership ledger for multi-franchise CIs (course_instructor_franchises).
 * Handler identity is NOT here — it lives in course_instructor."franchiseId";
 * this table only answers "which franchises is this CI attached to".
 */
@Injectable()
export class CourseInstructorFranchiseRepository extends BaseRepository<
  CourseInstructorFranchise,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CourseInstructorFranchise, s);
  }

  findActive(
    instructorId: number,
    franchiseId: string,
    transaction?: Transaction,
  ): Promise<CourseInstructorFranchise | null> {
    return this.findOne(
      { instructorId, franchiseId, status: "ACTIVE" } as any,
      this.getTransactionOptions(transaction),
    );
  }

  async isAttached(instructorId: number, franchiseId: string): Promise<boolean> {
    return (await this.findActive(instructorId, franchiseId)) != null;
  }

  async listActiveByInstructor(
    instructorId: number,
  ): Promise<CiFranchiseMembership[]> {
    const rows = await this.findAll({
      where: { instructorId, status: "ACTIVE" } as any,
      include: [
        {
          association: "franchise",
          attributes: ["id", "name", "code"],
          required: false,
        } as any,
      ],
      order: [["attachedAt", "ASC"]],
      // Domain-bounded: a CI is attached to a handful of franchises.
      limit: 100,
    } as any);
    return rows.map((r: any) => ({
      id: r.id,
      instructorId: r.instructorId,
      franchiseId: r.franchiseId,
      status: r.status,
      attachedAt: r.attachedAt,
      franchiseName: r.franchise?.name ?? null,
      franchiseCode: r.franchise?.code ?? null,
    }));
  }

  async listActiveFranchiseIds(instructorId: number): Promise<string[]> {
    const rows = await this.findAll({
      where: { instructorId, status: "ACTIVE" } as any,
      attributes: ["franchiseId"],
      // Domain-bounded: a CI is attached to a handful of franchises.
      limit: 100,
    } as any);
    return rows.map((r) => r.franchiseId);
  }

  listActiveInstructorIdsByFranchise(franchiseId: string): Promise<number[]> {
    return this.listActiveInstructorIdsByFranchises([franchiseId]);
  }

  /**
   * Insert an ACTIVE membership, reviving a REMOVED row for the same pair if
   * one exists (the partial unique index only guards ACTIVE rows). Idempotent:
   * an already-ACTIVE pair is returned as-is.
   */
  async attach(
    input: { instructorId: number; franchiseId: string; attachedBy: number | null },
    options?: { transaction?: Transaction },
  ): Promise<CourseInstructorFranchise> {
    const transaction = options?.transaction;
    const existing = await this.findOne(
      { instructorId: input.instructorId, franchiseId: input.franchiseId } as any,
      {
        ...this.getTransactionOptions(transaction),
        order: [["id", "DESC"]],
      } as any,
    );
    if (existing?.status === "ACTIVE") return existing;
    if (existing) {
      await this.update(
        { id: existing.id } as any,
        {
          status: "ACTIVE",
          attachedAt: new Date(),
          attachedBy: input.attachedBy,
          removedAt: null,
          removedBy: null,
        } as any,
        this.getTransactionOptions(transaction),
      );
      return (await this.findById(existing.id, {
        ...this.getTransactionOptions(transaction),
      } as any))!;
    }
    return this.create(
      {
        instructorId: input.instructorId,
        franchiseId: input.franchiseId,
        status: "ACTIVE",
        attachedAt: new Date(),
        attachedBy: input.attachedBy,
      } as any,
      this.getTransactionOptions(transaction) as any,
    );
  }

  /** Flip the ACTIVE row for the pair to REMOVED. Returns whether a row changed. */
  async remove(
    input: { instructorId: number; franchiseId: string; removedBy: number | null },
    options?: { transaction?: Transaction },
  ): Promise<boolean> {
    const [n] = await this.update(
      {
        instructorId: input.instructorId,
        franchiseId: input.franchiseId,
        status: "ACTIVE",
      } as any,
      {
        status: "REMOVED",
        removedAt: new Date(),
        removedBy: input.removedBy,
      } as any,
      this.getTransactionOptions(options?.transaction),
    );
    return n > 0;
  }

  /** Bulk read for admin list filters: distinct ACTIVE instructor ids. */
  async listActiveInstructorIdsByFranchises(
    franchiseIds: string[],
  ): Promise<number[]> {
    if (!franchiseIds.length) return [];
    const rows = await this.findAll({
      where: { franchiseId: { [Op.in]: franchiseIds }, status: "ACTIVE" } as any,
      attributes: ["instructorId"],
    } as any);
    return [...new Set(rows.map((r) => r.instructorId))];
  }

  /** ALL rows for the franchise — ACTIVE and REMOVED tenure history. */
  async countAllForFranchise(franchiseId: string): Promise<number> {
    const n = await (this.model as typeof CourseInstructorFranchise).count({
      where: { franchiseId } as any,
    } as any);
    return Number(n);
  }

  /**
   * CI hard delete only: drop every membership row (ACTIVE and REMOVED) for
   * the instructor so the RESTRICT FK cannot block the row delete that
   * follows in the same transaction.
   */
  async deleteAllForInstructor(
    instructorId: number,
    transaction?: Transaction,
  ): Promise<number> {
    return this.destroy(
      { instructorId } as any,
      this.getTransactionOptions(transaction),
    );
  }
}
