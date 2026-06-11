import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { StudentStreamCertification } from "../persistence/student-stream-certification.model";
import { ListQueryDto } from "../../../../shared-kernel/pagination/pagination.dto";

@Injectable()
export class StudentStreamCertificationRepository extends BaseRepository<
  StudentStreamCertification,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(StudentStreamCertification, s);
  }

  findByStudentAndStream(
    studentId: number,
    streamId: number,
  ): Promise<StudentStreamCertification | null> {
    return this.findOne({ studentId, streamId } as any);
  }

  async setIssued(
    id: number,
    pdfRelPath: string,
    actorId: number,
  ): Promise<void> {
    await this.update(
      { id } as any,
      {
        certificateStatus: "ISSUED",
        certificateIssuedAt: new Date(),
        certificatePdfPath: pdfRelPath,
        updatedBy: actorId,
      } as any,
    );
  }

  /** Admin list with student + stream names. Filters: status, franchiseId, studentId. */
  async listForAdmin(query: ListQueryDto & Record<string, unknown>) {
    const page = Math.max(1, Number((query as any).page) || 1);
    const limit = Math.min(100, Math.max(1, Number((query as any).limit) || 10));
    const where: Record<string, unknown> = {};
    if ((query as any).status) where.certificateStatus = (query as any).status;
    if ((query as any).franchiseId) where.franchiseId = (query as any).franchiseId;
    if ((query as any).studentId) where.studentId = Number((query as any).studentId);

    const { rows, count } = await StudentStreamCertification.findAndCountAll({
      where: where as any,
      include: [
        { association: "student", attributes: ["id", "name", "rollNo"], required: false },
        { association: "stream", attributes: ["id", "name"], required: false },
      ],
      order: [["id", "DESC"]],
      limit,
      offset: (page - 1) * limit,
    } as any);
    return { rows, total: count, page, limit };
  }

  /** All stream certificates for a franchise (Certificate History view). */
  listForFranchise(franchiseId: string): Promise<StudentStreamCertification[]> {
    return StudentStreamCertification.findAll({
      where: { franchiseId } as any,
      include: [
        { association: "student", attributes: ["id", "name", "rollNo"], required: false },
        { association: "stream", attributes: ["id", "name"], required: false },
      ],
      order: [["id", "DESC"]],
    } as any);
  }

  /** Franchisee-scoped list of a student's stream certificates. */
  listForStudent(
    studentId: number,
    franchiseId?: string,
  ): Promise<StudentStreamCertification[]> {
    const where: Record<string, unknown> = { studentId };
    if (franchiseId) where.franchiseId = franchiseId;
    return StudentStreamCertification.findAll({
      where: where as any,
      include: [
        { association: "stream", attributes: ["id", "name"], required: false },
      ],
      order: [["id", "DESC"]],
    } as any);
  }

  /** ISSUED + NOT_DISPATCHED rows among the given ids. */
  findDispatchEligibleByIds(
    ids: number[],
  ): Promise<StudentStreamCertification[]> {
    if (!ids.length) return Promise.resolve([]);
    return StudentStreamCertification.findAll({
      where: {
        id: { [Op.in]: ids },
        certificateStatus: "ISSUED",
        certificateDispatchStatus: "NOT_DISPATCHED",
      } as any,
    } as any);
  }

  /**
   * ISSUED + NOT_DISPATCHED rows for the given students — used by the
   * dispatch flow to auto-bundle stream certificates with the level
   * certificates being dispatched (stream completion is coupled to the
   * last level's certificate, so they always ship together).
   */
  findDispatchEligibleByStudentIds(
    studentIds: number[],
  ): Promise<StudentStreamCertification[]> {
    if (!studentIds.length) return Promise.resolve([]);
    return StudentStreamCertification.findAll({
      where: {
        studentId: { [Op.in]: studentIds },
        certificateStatus: "ISSUED",
        certificateDispatchStatus: "NOT_DISPATCHED",
      } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  /** Paginated dispatch-eligible list for the admin picker. */
  async listDispatchEligible(query: ListQueryDto & Record<string, unknown>) {
    const page = Math.max(1, Number((query as any).page) || 1);
    const limit = Math.min(100, Math.max(1, Number((query as any).limit) || 10));
    const where: Record<string, unknown> = {
      certificateStatus: "ISSUED",
      certificateDispatchStatus: "NOT_DISPATCHED",
    };
    if ((query as any).franchiseId) where.franchiseId = (query as any).franchiseId;
    const { rows, count } = await StudentStreamCertification.findAndCountAll({
      where: where as any,
      include: [
        { association: "student", attributes: ["id", "name", "rollNo"], required: false },
        { association: "stream", attributes: ["id", "name"], required: false },
      ],
      order: [["id", "DESC"]],
      limit,
      offset: (page - 1) * limit,
    } as any);
    return { rows, total: count, page, limit };
  }

  /** Atomically flip eligible rows to DISPATCHED. Returns affected count. */
  async markManyDispatched(
    ids: number[],
    orderId: number,
    when: Date,
    adminId: number,
    txn?: Transaction,
  ): Promise<number> {
    if (!ids.length) return 0;
    const [affected] = (await StudentStreamCertification.update(
      {
        certificateDispatchStatus: "DISPATCHED",
        certificateDispatchedAt: when,
        dispatchOrderId: orderId,
        updatedBy: adminId,
      } as any,
      {
        where: {
          id: { [Op.in]: ids },
          certificateStatus: "ISSUED",
          certificateDispatchStatus: "NOT_DISPATCHED",
        } as any,
        ...(txn ? { transaction: txn } : {}),
      } as any,
    )) as unknown as [number];
    return affected;
  }

  findByDispatchOrderId(
    orderId: number,
  ): Promise<StudentStreamCertification[]> {
    return StudentStreamCertification.findAll({
      where: {
        dispatchOrderId: orderId,
        certificateDispatchStatus: "DISPATCHED",
      } as any,
    } as any);
  }

  /** Revert dispatch state after order cancellation. Idempotent. */
  async revertDispatchByOrderId(orderId: number): Promise<number> {
    const [affected] = (await StudentStreamCertification.update(
      {
        certificateDispatchStatus: "NOT_DISPATCHED",
        certificateDispatchedAt: null,
        dispatchOrderId: null,
      } as any,
      {
        where: {
          dispatchOrderId: orderId,
          certificateDispatchStatus: "DISPATCHED",
        } as any,
      } as any,
    )) as unknown as [number];
    return affected;
  }
}
