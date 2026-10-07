import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Student } from "@students/infrastructure/persistence/student.model";
import { Level } from "@academic-catalog/infrastructure/persistence/level.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import { LearningBatchRepository } from "../../infrastructure/repositories/learning-batch.repository";
import {
  CreateLearningBatchDto,
  UpdateLearningBatchDto,
} from "../dtos/create-learning-batch.dto";
import { LearningAssignmentRepository } from "../../infrastructure/repositories/learning-assignment.repository";

@Injectable()
export class StudentBatchService {
  constructor(
    private readonly batches: LearningBatchRepository,
    private readonly assignments: LearningAssignmentRepository,
  ) {}

  async list(franchiseId: string, activeOnly = false) {
    const rows = await this.batches.findByFranchise(franchiseId, activeOnly);
    return Promise.all(rows.map((row) => this.toBatchResponse(row)));
  }

  async listForInstructor(
    franchiseId: string,
    instructorId: number,
    activeOnly = true,
  ) {
    const rows = await this.batches.findByFranchise(franchiseId, activeOnly);
    const mine = rows.filter(
      (row) => Number(row.coordinatorInstructorId) === Number(instructorId),
    );
    return Promise.all(mine.map((row) => this.toBatchResponse(row)));
  }

  async getById(franchiseId: string, id: number) {
    const row = await this.batches.findByIdForFranchise(id, franchiseId);
    if (!row) throw new NotFoundException("Batch not found");
    return this.toBatchResponse(row);
  }

  async create(
    franchiseId: string,
    dto: CreateLearningBatchDto,
    actorId: number,
  ) {
    await this.assertStudentsInFranchise(franchiseId, dto.studentIds);
    const batch = await this.batches.create({
      franchiseId,
      name: dto.name.trim(),
      levelId: dto.levelId ?? null,
      coordinatorInstructorId: dto.coordinatorInstructorId ?? null,
      isActive: true,
      createdBy: actorId,
      updatedBy: actorId,
    } as any);
    await this.batches.replaceMembers(batch.id, dto.studentIds);
    return this.getById(franchiseId, batch.id);
  }

  async update(
    franchiseId: string,
    id: number,
    dto: UpdateLearningBatchDto,
    actorId: number,
  ) {
    const existing = await this.batches.findByIdForFranchise(id, franchiseId);
    if (!existing) throw new NotFoundException("Batch not found");
    await this.assertStudentsInFranchise(franchiseId, dto.studentIds);
    await this.batches.update(
      { id, franchiseId },
      {
        name: dto.name.trim(),
        levelId: dto.levelId ?? null,
        coordinatorInstructorId: dto.coordinatorInstructorId ?? null,
        updatedBy: actorId,
      } as any,
    );
    await this.batches.replaceMembers(id, dto.studentIds);
    return this.getById(franchiseId, id);
  }

  async deactivate(franchiseId: string, id: number, actorId: number) {
    const existing = await this.batches.findByIdForFranchise(id, franchiseId);
    if (!existing) throw new NotFoundException("Batch not found");
    await this.batches.update(
      { id, franchiseId },
      { isActive: false, updatedBy: actorId } as any,
    );
    return { id, isActive: false };
  }

  async remove(franchiseId: string, id: number) {
    const existing = await this.batches.findByIdForFranchise(id, franchiseId);
    if (!existing) throw new NotFoundException("Batch not found");
    const usage = await this.assignments.countActiveForBatch(id);
    if (usage > 0) {
      throw new BadRequestException(
        "Batch has assignments and cannot be deleted. Deactivate it instead.",
      );
    }
    await this.batches.destroy({ id, franchiseId });
    return { id, deleted: true };
  }

  private async assertStudentsInFranchise(
    franchiseId: string,
    studentIds: number[],
  ) {
    if (studentIds.length === 0) return;
    const rows = await Student.findAll({
      where: { id: studentIds, franchiseId },
      attributes: ["id"],
    });
    if (rows.length !== studentIds.length) {
      throw new BadRequestException(
        "One or more students do not belong to this franchise",
      );
    }
  }

  private async toBatchResponse(row: any) {
    const studentIds = (row.members ?? []).map((m: any) => m.studentId);
    const [students, level, instructor] = await Promise.all([
      studentIds.length
        ? Student.findAll({
            where: { id: studentIds },
            attributes: ["id", "name", "rollNo", "levelId"],
          })
        : Promise.resolve([]),
      row.levelId
        ? Level.findByPk(row.levelId, { attributes: ["id", "name", "code"] })
        : Promise.resolve(null),
      row.coordinatorInstructorId
        ? CourseInstructor.findByPk(row.coordinatorInstructorId, {
            attributes: ["id", "name", "phone", "instructorCode"],
          })
        : Promise.resolve(null),
    ]);
    return {
      id: row.id,
      franchiseId: row.franchiseId,
      name: row.name,
      levelId: row.levelId,
      levelName: level?.name ?? null,
      coordinatorInstructorId: row.coordinatorInstructorId,
      coordinatorInstructorName: instructor?.name ?? null,
      coordinatorInstructorPhone: instructor?.phone ?? null,
      coordinatorInstructorCode: instructor?.instructorCode ?? null,
      isActive: row.isActive,
      studentIds,
      students: students.map((student) => ({
        id: student.id,
        name: student.name,
        rollNo: student.rollNo,
        levelId: student.levelId,
      })),
      studentCount: studentIds.length,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
